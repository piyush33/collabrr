// src/auth/auth.service.ts
import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { MailService } from '../common/mail/mail.service';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import { User } from '../users/user.entity';
import * as bcrypt from 'bcryptjs';
import { ProfileusersService } from 'src/profileusers/profileusers.service';
import { Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { ProfileUser } from 'src/profileusers/profileuser.entity';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly profileusersService: ProfileusersService,
    @InjectRepository(ProfileUser)
    private readonly profileRepo: Repository<ProfileUser>,
    @InjectDataSource() private readonly db: DataSource,
    private readonly mail: MailService,
  ) {}

  // ----- helpers -----
  private async ensureProfileUser(
    name: string | undefined,
    username: string,
    email?: string,
  ) {
    let profile = await this.profileRepo.findOne({ where: { username } });
    if (!profile) {
      profile = await this.profileusersService.create({
        name: name ?? username,
        username,
        // (optional) add email to ProfileUser if your entity has it; shown only if field exists
        // email,
      });
    }
    return profile;
  }

  private async uniqueUsername(base: string) {
    let candidate = base.toLowerCase();
    let i = 0;
    while (await this.usersService.findOneByUsername(candidate)) {
      i += 1;
      candidate = `${base.toLowerCase()}${i}`;
    }
    return candidate;
  }

  // ----- local auth -----
  async validateUser(usernameOrEmail: string, pass: string): Promise<any> {
    const user =
      await this.usersService.findOneByUsernameOrEmail(usernameOrEmail);
    if (user && user.password && (await bcrypt.compare(pass, user.password))) {
      const { password, ...result } = user;
      return result;
    }
    return null;
  }

  // For Google OAuth
  async validateOAuthUser(profile: {
    email: string;
    firstName?: string;
    lastName?: string;
  }): Promise<User> {
    let user = await this.usersService.findOneByEmail(profile.email);
    if (!user) {
      const base = profile.email.split('@')[0];
      const username = await this.uniqueUsername(base);
      const newUser = new User();
      newUser.email = profile.email;
      newUser.name =
        [profile.firstName, profile.lastName].filter(Boolean).join(' ') ||
        username;
      newUser.username = username;
      // password stays null/undefined for OAuth accounts
      user = await this.usersService.create(newUser);
    }

    // Google has verified this address. If the account was made with a
    // password by someone who never proved they own the address, end that
    // access (clear the password) and mark the email verified.
    if (!user.emailVerifiedAt) {
      await this.db.query(
        `UPDATE "user" SET "emailVerifiedAt" = now(), password = CASE WHEN "emailVerifiedAt" IS NULL THEN NULL ELSE password END,
           "verifyTokenHash" = NULL, "verifyTokenExpires" = NULL WHERE id = $1`,
        [user.id],
      );
      user.emailVerifiedAt = new Date();
    }

    // Ensure profile user exists (idempotent)
    await this.ensureProfileUser(user.name, user.username, user.email);
    return user;
  }

  // Return richer payload & response (includes profileUserId)
  async login(user: User) {
    const profile = await this.profileRepo.findOne({
      where: { username: user.username },
    });
    const payload = {
      sub: user.id,
      username: user.username,
      email: user.email,
      profileUserId: profile?.id, // <— key for org-aware routes
    };

    return {
      access_token: this.jwtService.sign(payload),
      user,
      profileUser: profile ?? null,
    };
  }

  // Register with email/password
  // Returns created user (keep behavior compatible with your current FE flow)
  async register(userDto: Partial<User>): Promise<User> {
    // enforce unique username & email
    if (await this.usersService.findOneByEmail(userDto.email)) {
      throw new ConflictException('Email already in use');
    }
    if (await this.usersService.findOneByUsername(userDto.username)) {
      throw new ConflictException('Username already in use');
    }

    const user = new User();
    user.name = userDto.name;
    user.username = userDto.username;
    user.email = userDto.email;
    user.password = await bcrypt.hash(userDto.password, 10);

    const created = await this.usersService.create(user);

    // Ensure ProfileUser exists
    await this.ensureProfileUser(created.name, created.username, created.email);

    await this.sendVerification(created.id).catch(() => undefined);

    // Never send the password hash back.
    const { password: _hash, ...safe } = created;
    void _hash;
    return safe as User;
  }

  // ---------- email verification ----------

  private hash = (t: string) => createHash('sha256').update(t).digest('hex');

  /** Email a link that proves the person owns their address (48 hours). */
  async sendVerification(userId: number) {
    const [u] = await this.db.query(
      `SELECT id, email, name, "emailVerifiedAt" FROM "user" WHERE id = $1`,
      [userId],
    );
    if (!u) throw new BadRequestException('Account not found');
    if (u.emailVerifiedAt) return { verified: true };
    const token = randomBytes(24).toString('hex');
    await this.db.query(
      `UPDATE "user" SET "verifyTokenHash" = $2, "verifyTokenExpires" = now() + interval '48 hours' WHERE id = $1`,
      [u.id, this.hash(token)],
    );
    await this.mail.send(
      u.email,
      'Confirm your email for Collabrr',
      `Hi ${u.name || 'there'}, confirm this is your email address. Some workspaces only let in people with a confirmed company email.`,
      {
        label: 'Confirm email',
        url: `${this.mail.appOrigin()}/verify-email?token=${token}`,
      },
    );
    return { sent: true };
  }

  /** Confirm an email with the token from the link. */
  async verifyEmail(token: string) {
    if (!token || typeof token !== 'string')
      throw new BadRequestException('Missing token');
    const rows = await this.db.query(
      `UPDATE "user" SET "emailVerifiedAt" = now(), "verifyTokenHash" = NULL, "verifyTokenExpires" = NULL
       WHERE "verifyTokenHash" = $1 AND "verifyTokenExpires" > now() RETURNING id, email`,
      [this.hash(token)],
    );
    const row = Array.isArray(rows[0]) ? rows[0][0] : rows[0];
    if (!row)
      throw new BadRequestException(
        'This link is invalid or has expired. Send a new one.',
      );
    return { verified: true, email: row.email };
  }

  async accountStatus(userId: number) {
    const [u] = await this.db.query(
      `SELECT email, "emailVerifiedAt" FROM "user" WHERE id = $1`,
      [userId],
    );
    return { email: u?.email ?? null, emailVerified: !!u?.emailVerifiedAt };
  }
}
