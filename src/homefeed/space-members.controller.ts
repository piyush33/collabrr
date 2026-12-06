// src/homefeed/space-members.controller.ts
//
//   GET    /orgs/:orgId/homefeed/layers/:layerId/access          your rights here
//   GET    /orgs/:orgId/homefeed/layers/:layerId/members
//   POST   /orgs/:orgId/homefeed/layers/:layerId/members {username}
//   DELETE /orgs/:orgId/homefeed/layers/:layerId/members/:username (yourself: leave)
//   PATCH  /orgs/:orgId/homefeed/layers/:layerId/lock {locked}
//   PATCH  /orgs/:orgId/homefeed/layers/:layerId/members/:username/decider {canDecide}
// AccessGuard has already checked access to :layerId.
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { SpaceMembersService } from './space-members.service';

@Controller('orgs/:orgId/homefeed/layers/:layerId')
export class SpaceMembersController {
  constructor(private readonly spaces: SpaceMembersService) {}

  @Get('access')
  access(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('layerId', ParseIntPipe) layerId: number,
    @Req() req: any,
  ) {
    return this.spaces.access(orgId, layerId, req.user.username);
  }

  @Get('members')
  list(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('layerId', ParseIntPipe) layerId: number,
    @Req() req: any,
  ) {
    return this.spaces.list(orgId, layerId, req.user.username);
  }

  @Post('members')
  add(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('layerId', ParseIntPipe) layerId: number,
    @Body('username') username: string,
    @Req() req: any,
  ) {
    return this.spaces.add(
      orgId,
      layerId,
      req.user.username,
      String(username ?? ''),
    );
  }

  @Patch('members/:username/decider')
  setDecider(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('layerId', ParseIntPipe) layerId: number,
    @Param('username') username: string,
    @Body('canDecide') canDecide: unknown,
    @Req() req: any,
  ) {
    return this.spaces.setDecider(
      orgId,
      layerId,
      req.user.username,
      username,
      canDecide,
    );
  }

  @Delete('members/:username')
  remove(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('layerId', ParseIntPipe) layerId: number,
    @Param('username') username: string,
    @Req() req: any,
  ) {
    return this.spaces.remove(orgId, layerId, req.user.username, username);
  }

  @Patch('lock')
  lock(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('layerId', ParseIntPipe) layerId: number,
    @Body('locked') locked: unknown,
    @Req() req: any,
  ) {
    return this.spaces.setLocked(orgId, layerId, req.user.username, locked);
  }
}
