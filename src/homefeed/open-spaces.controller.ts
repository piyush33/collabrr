// src/homefeed/open-spaces.controller.ts
//
//   GET /orgs/:orgId/homefeed/open-spaces
//
// The spaces you're part of (tagged in as a member, or posted in) that
// haven't reached the Artifact stage yet, for the "your open spaces" floater
// that nudges people back into discussions still in progress.
import { Controller, Get, Param, ParseIntPipe, Req } from '@nestjs/common';
import { OpenSpacesService } from './open-spaces.service';

@Controller('orgs/:orgId/homefeed')
export class OpenSpacesController {
  constructor(private readonly spaces: OpenSpacesService) {}

  @Get('open-spaces')
  list(@Param('orgId', ParseIntPipe) orgId: number, @Req() req: any) {
    return this.spaces.forUser(orgId, req.user.username);
  }
}
