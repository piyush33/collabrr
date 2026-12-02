// src/homefeed/artifact-share.controller.ts
import {
  Controller,
  Delete,
  Get,
  Body,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { HomefeedService } from './homefeed.service';
import { Public, ActsAs, SkipOrgCheck } from '../common/auth/access.decorators';

/**
 * Public links for artifacts. The author turns a link on or off (identity
 * from the JWT); anyone holding a live link can read the artifact.
 *
 *   POST   /orgs/:orgId/homefeed/item/:id/share   → { shareToken }
 *   DELETE /orgs/:orgId/homefeed/item/:id/share   → { shareToken: null }
 *   GET    /public/artifacts/:token               → read-only artifact (no login)
 *   PATCH  /orgs/:orgId/homefeed/item/:id          → edit a card (author only)
 */
@Controller()
export class ArtifactShareController {
  constructor(private readonly homefeed: HomefeedService) {}

  private username(req: any): string {
    const u = req?.user?.username;
    if (!u) throw new UnauthorizedException();
    return u;
  }

  /** The author edits their card; identity from the JWT, never the URL. */
  @UseGuards(JwtAuthGuard)
  @Patch('orgs/:orgId/homefeed/item/:id')
  edit(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
    @Req() req: any,
  ) {
    return this.homefeed.edit(orgId, id, this.username(req), body ?? {});
  }

  @UseGuards(JwtAuthGuard)
  @Post('orgs/:orgId/homefeed/item/:id/share')
  share(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('id', ParseIntPipe) id: number,
    @Req() req: any,
  ) {
    return this.homefeed.share(orgId, id, this.username(req));
  }

  @UseGuards(JwtAuthGuard)
  @Delete('orgs/:orgId/homefeed/item/:id/share')
  unshare(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('id', ParseIntPipe) id: number,
    @Req() req: any,
  ) {
    return this.homefeed.unshare(orgId, id, this.username(req));
  }

  @Public()
  @Get('public/artifacts/:token')
  shared(@Param('token') token: string) {
    return this.homefeed.findShared(token);
  }
}
