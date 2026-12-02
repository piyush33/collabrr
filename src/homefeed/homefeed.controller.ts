// src/homefeed/homefeed.controller.ts
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Put,
  ParseIntPipe,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { HomefeedService } from './homefeed.service';
import { Homefeed } from './homefeed.entity';
import { LayerGuard } from './layer.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ActsAs } from '../common/auth/access.decorators';

type CreateBody = Partial<Homefeed> & {
  allowedMemberIds?: number[]; // only used when visibility === 'team'
};

@UseGuards(JwtAuthGuard)
@Controller('orgs/:orgId/homefeed')
export class HomefeedController {
  constructor(private readonly homefeedService: HomefeedService) {}

  /**
   * Main feed for a user inside an org (visibility-aware).
   * GET /orgs/:orgId/homefeed/user/:username?limit=50
   */
  @ActsAs('username')
  @Get('user/:username')
  getHomeFeed(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
    @Query('limit') limit?: string,
  ) {
    const lim = Number(limit ?? 50) || 50;
    return this.homefeedService.getHomeFeed(orgId, username, lim);
  }

  /**
   * Fetch a single card, enforcing org + visibility.
   * GET /orgs/:orgId/homefeed/item/:id/user/:username
   * (If you use JWT, drop username and read from req.user)
   */
  @ActsAs('username')
  @Get('item/:id/user/:username')
  findOne(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('id', ParseIntPipe) id: number,
    @Param('username') username: string,
  ) {
    return this.homefeedService.findOne(orgId, id, username);
  }

  /**
   * Create a card (supports TEAM/LAYER visibility and team ACL).
   * POST /orgs/:orgId/homefeed/user/:username
   * Body: { ...homefeedFields, allowedMemberIds?: number[] }
   */
  @ActsAs('username')
  @Post('user/:username')
  create(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
    @Body() body: CreateBody,
  ) {
    const { allowedMemberIds, ...card } = body;
    return this.homefeedService.create(orgId, username, card, {
      allowedMemberIds,
    });
  }

  // Editing a card: PATCH /orgs/:orgId/homefeed/item/:id (artifact-share.controller).

  /**
   * Delete a card (author-only in the sample service).
   * DELETE /orgs/:orgId/homefeed/item/:id/user/:username
   */
  @ActsAs('username')
  @Delete('item/:id/user/:username')
  remove(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('id', ParseIntPipe) id: number,
    @Param('username') username: string,
  ) {
    return this.homefeedService.remove(orgId, id, username);
  }

  // Space access is checked by AccessGuard (:layerId); the viewer is the
  // signed-in user (a ?username= in the URL is ignored).
  @Get('/layers/:layerId/cards')
  getLayerCards(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('layerId', ParseIntPipe) layerId: number,
    @Req() req: any,
    @Query('limit') limit?: string,
  ) {
    const username: string = req.user.username;
    // A space shows all of its cards; `limit` is only applied when asked for.
    const lim = Number(limit) > 0 ? Number(limit) : undefined;
    return this.homefeedService.getLayerFeed(orgId, username, layerId, lim);
  }
}
