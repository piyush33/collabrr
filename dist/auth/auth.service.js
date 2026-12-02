"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = void 0;
const common_1 = require("@nestjs/common");
const crypto_1 = require("crypto");
const typeorm_1 = require("typeorm");
const typeorm_2 = require("@nestjs/typeorm");
const mail_service_1 = require("../common/mail/mail.service");
const jwt_1 = require("@nestjs/jwt");
const users_service_1 = require("../users/users.service");
const user_entity_1 = require("../users/user.entity");
const bcrypt = __importStar(require("bcryptjs"));
const profileusers_service_1 = require("../profileusers/profileusers.service");
const typeorm_3 = require("typeorm");
const typeorm_4 = require("@nestjs/typeorm");
const profileuser_entity_1 = require("../profileusers/profileuser.entity");
let AuthService = class AuthService {
    constructor(usersService, jwtService, profileusersService, profileRepo, db, mail) {
        this.usersService = usersService;
        this.jwtService = jwtService;
        this.profileusersService = profileusersService;
        this.profileRepo = profileRepo;
        this.db = db;
        this.mail = mail;
        this.hash = (t) => (0, crypto_1.createHash)('sha256').update(t).digest('hex');
    }
    async ensureProfileUser(name, username, email) {
        let profile = await this.profileRepo.findOne({ where: { username } });
        if (!profile) {
            profile = await this.profileusersService.create({
                name: name ?? username,
                username,
            });
        }
        return profile;
    }
    async uniqueUsername(base) {
        let candidate = base.toLowerCase();
        let i = 0;
        while (await this.usersService.findOneByUsername(candidate)) {
            i += 1;
            candidate = `${base.toLowerCase()}${i}`;
        }
        return candidate;
    }
    async validateUser(usernameOrEmail, pass) {
        const user = await this.usersService.findOneByUsernameOrEmail(usernameOrEmail);
        if (user && user.password && (await bcrypt.compare(pass, user.password))) {
            const { password, ...result } = user;
            return result;
        }
        return null;
    }
    async validateOAuthUser(profile) {
        let user = await this.usersService.findOneByEmail(profile.email);
        if (!user) {
            const base = profile.email.split('@')[0];
            const username = await this.uniqueUsername(base);
            const newUser = new user_entity_1.User();
            newUser.email = profile.email;
            newUser.name =
                [profile.firstName, profile.lastName].filter(Boolean).join(' ') ||
                    username;
            newUser.username = username;
            user = await this.usersService.create(newUser);
        }
        if (!user.emailVerifiedAt) {
            await this.db.query(`UPDATE "user" SET "emailVerifiedAt" = now(), password = CASE WHEN "emailVerifiedAt" IS NULL THEN NULL ELSE password END,
           "verifyTokenHash" = NULL, "verifyTokenExpires" = NULL WHERE id = $1`, [user.id]);
            user.emailVerifiedAt = new Date();
        }
        await this.ensureProfileUser(user.name, user.username, user.email);
        return user;
    }
    async login(user) {
        const profile = await this.profileRepo.findOne({
            where: { username: user.username },
        });
        const payload = {
            sub: user.id,
            username: user.username,
            email: user.email,
            profileUserId: profile?.id,
        };
        return {
            access_token: this.jwtService.sign(payload),
            user,
            profileUser: profile ?? null,
        };
    }
    async register(userDto) {
        if (await this.usersService.findOneByEmail(userDto.email)) {
            throw new common_1.ConflictException('Email already in use');
        }
        if (await this.usersService.findOneByUsername(userDto.username)) {
            throw new common_1.ConflictException('Username already in use');
        }
        const user = new user_entity_1.User();
        user.name = userDto.name;
        user.username = userDto.username;
        user.email = userDto.email;
        user.password = await bcrypt.hash(userDto.password, 10);
        const created = await this.usersService.create(user);
        await this.ensureProfileUser(created.name, created.username, created.email);
        await this.sendVerification(created.id).catch(() => undefined);
        const { password: _hash, ...safe } = created;
        void _hash;
        return safe;
    }
    async sendVerification(userId) {
        const [u] = await this.db.query(`SELECT id, email, name, "emailVerifiedAt" FROM "user" WHERE id = $1`, [userId]);
        if (!u)
            throw new common_1.BadRequestException('Account not found');
        if (u.emailVerifiedAt)
            return { verified: true };
        const token = (0, crypto_1.randomBytes)(24).toString('hex');
        await this.db.query(`UPDATE "user" SET "verifyTokenHash" = $2, "verifyTokenExpires" = now() + interval '48 hours' WHERE id = $1`, [u.id, this.hash(token)]);
        await this.mail.send(u.email, 'Confirm your email for Collabrr', `Hi ${u.name || 'there'}, confirm this is your email address. Some workspaces only let in people with a confirmed company email.`, {
            label: 'Confirm email',
            url: `${this.mail.appOrigin()}/verify-email?token=${token}`,
        });
        return { sent: true };
    }
    async verifyEmail(token) {
        if (!token || typeof token !== 'string')
            throw new common_1.BadRequestException('Missing token');
        const rows = await this.db.query(`UPDATE "user" SET "emailVerifiedAt" = now(), "verifyTokenHash" = NULL, "verifyTokenExpires" = NULL
       WHERE "verifyTokenHash" = $1 AND "verifyTokenExpires" > now() RETURNING id, email`, [this.hash(token)]);
        const row = Array.isArray(rows[0]) ? rows[0][0] : rows[0];
        if (!row)
            throw new common_1.BadRequestException('This link is invalid or has expired. Send a new one.');
        return { verified: true, email: row.email };
    }
    async accountStatus(userId) {
        const [u] = await this.db.query(`SELECT email, "emailVerifiedAt" FROM "user" WHERE id = $1`, [userId]);
        return { email: u?.email ?? null, emailVerified: !!u?.emailVerifiedAt };
    }
};
exports.AuthService = AuthService;
exports.AuthService = AuthService = __decorate([
    (0, common_1.Injectable)(),
    __param(3, (0, typeorm_4.InjectRepository)(profileuser_entity_1.ProfileUser)),
    __param(4, (0, typeorm_2.InjectDataSource)()),
    __metadata("design:paramtypes", [users_service_1.UsersService,
        jwt_1.JwtService,
        profileusers_service_1.ProfileusersService,
        typeorm_3.Repository,
        typeorm_1.DataSource,
        mail_service_1.MailService])
], AuthService);
//# sourceMappingURL=auth.service.js.map