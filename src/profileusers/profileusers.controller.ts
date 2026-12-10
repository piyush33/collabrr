// src/profileusers/profileusers.controller.ts
import {
  Controller,
  Get,
  Param,
  Put,
  Post,
  Body,
  Delete,
  Patch,
  ParseIntPipe,
  Query,
  Req,
  ForbiddenException,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ProfileusersService } from './profileusers.service';
import { ProfileUser } from './profileuser.entity';
import { FollowerDto, FollowingDto } from 'src/dto/profileuser.dto';
import { FollowService } from './follow.service';
import { ActsAs } from '../common/auth/access.decorators';
import { ContributionService } from './contribution.service';

@Controller('orgs/:orgId/profileusers')
export class ProfileusersController {
  constructor(
    private readonly usersService: ProfileusersService,
    private readonly follows: FollowService,
    private readonly contribution: ContributionService,
  ) {}

  /**
   * Personas and thinking shapes for several members at once (?u=a,b,c), for
   * the author line on cards. Declared before :username so it isn't one.
   */
  @Get('personas')
  personas(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Query('u') u: string | string[] | undefined,
    @Req() req: any,
  ) {
    const list = (Array.isArray(u) ? u.join(',') : (u ?? '')).split(',');
    return this.contribution.personas(orgId, req.user.username, list);
  }

  /** A member's public profile, with follow counts and how they relate to you. */
  @Get(':username')
  async findOne(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
    @Req() req: any,
  ) {
    const p = await this.usersService.findOne(orgId, username);
    const [rel, activity] = await Promise.all([
      this.follows.relationship(orgId, req.user.username, username),
      this.follows.activity(orgId, req.user.username, username),
    ]);
    return {
      id: p.id,
      username: p.username,
      name: p.name,
      tagline: p.tagline,
      image: p.image,
      bio: p.bio ?? null,
      location: p.location ?? null,
      website: p.website ?? null,
      ...rel,
      ...activity,
    };
  }

  /**
   * How this person contributes to the org's thinking: their persona,
   * velocity and ripples, counted only from cards the viewer can see.
   */
  @Get(':username/contribution')
  contributionOf(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
    @Req() req: any,
  ) {
    return this.contribution.forProfile(orgId, req.user.username, username);
  }

  /** Edit your own profile (only profile fields). */
  @ActsAs('username')
  @Put(':username')
  update(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
    @Body() body: Record<string, unknown>,
  ): Promise<ProfileUser> {
    return this.usersService.updateProfile(orgId, username, body ?? {});
  }

  // ----- Following (the follower is always you) -----

  /** Follow :username. */
  @Post(':username/follow')
  follow(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
    @Req() req: any,
  ) {
    return this.follows.follow(orgId, req.user.username, username);
  }

  /** Unfollow :username. */
  @Delete(':username/follow')
  unfollow(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
    @Req() req: any,
  ) {
    return this.follows.unfollow(orgId, req.user.username, username);
  }

  /** Remove :follower from your followers. */
  @ActsAs('username')
  @Delete(':username/followers/:follower')
  removeFollower(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
    @Param('follower') follower: string,
  ) {
    return this.follows.removeFollower(orgId, username, follower);
  }

  /** Who follows :username (active members), each relative to you. */
  @Get(':username/followers')
  followers(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
    @Req() req: any,
  ) {
    return this.follows.list(orgId, req.user.username, username, 'followers');
  }

  /** Who :username follows (active members), each relative to you. */
  @Get(':username/following')
  following(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
    @Req() req: any,
  ) {
    return this.follows.list(orgId, req.user.username, username, 'following');
  }
}
