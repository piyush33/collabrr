// src/auth/auth.controller.ts
import {
  UnauthorizedException,
  Controller,
  Post,
  Body,
  UseGuards,
  Request,
  Get,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { LocalAuthGuard } from './local-auth.guard';
import { User } from '../users/user.entity';
import { OAuth2Client } from 'google-auth-library';
import { Public, ActsAs, SkipOrgCheck } from '../common/auth/access.decorators';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // Local login -> returns { access_token, user, profileUser }
  @Public()
  @UseGuards(LocalAuthGuard)
  @Post('login')
  async login(@Request() req) {
    return this.authService.login(req.user);
  }

  // Sign up -> creates User (+ProfileUser if missing) and returns the created user
  // (If you prefer auto-login after signup, swap to `return this.authService.login(createdUser)`.)
  @Public()
  @Post('signup')
  async signup(@Body() createUserDto: Partial<User>) {
    return this.authService.register(createUserDto);
  }

  @UseGuards(JwtAuthGuard)
  @Post('profile')
  getProfile(@Request() req) {
    return req.user; // now includes profileUserId and email
  }

  // Google OAuth -> upsert user & profileuser, then return { access_token, user, profileUser }
  /** Your email and whether it's confirmed. */
  @Get('me')
  me(@Request() req) {
    return this.authService.accountStatus(req.user.userId);
  }

  /** Send (again) the link that confirms your email. */
  @Post('verify/send')
  sendVerification(@Request() req) {
    return this.authService.sendVerification(req.user.userId);
  }

  /** Confirm an email with the token from the link. */
  @Public()
  @Post('verify')
  verify(@Body('token') token: string) {
    return this.authService.verifyEmail(token);
  }

  @Public()
  @Post('google')
  async googleAuth(@Body('token') token: string) {
    const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
    const ticket = await client.verifyIdToken({
      idToken: token,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (!payload?.email || !payload.email_verified)
      throw new UnauthorizedException('Your Google email is not verified');

    const user = await this.authService.validateOAuthUser({
      email: payload.email,
      firstName: payload.given_name,
      lastName: payload.family_name,
    });

    return this.authService.login(user);
  }
}
