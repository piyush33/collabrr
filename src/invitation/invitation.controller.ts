// src/invitation/invitation.controller.ts
import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { InvitationService } from './invitation.service';
import {
  CreateLayerInviteDto,
  CreateOrgInviteDto,
  AcceptInviteDto,
} from './invitation.dtos';
import { Public, ActsAs, SkipOrgCheck } from '../common/auth/access.decorators';
// Login required (global AccessGuard); who acts is always the signed-in user.
@Controller()
export class InvitationController {
  constructor(private readonly service: InvitationService) {}

  // ---- ORG invites ----
  @Post('orgs/:orgId/invites')
  createOrgInvite(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Body() dto: CreateOrgInviteDto,
    @Req() req: any,
  ) {
    return this.service.createOrgInvite(orgId, req.user.profileUserId, dto);
  }

  @Get('orgs/:orgId/invites')
  listOrgInvites(@Param('orgId', ParseIntPipe) orgId: number, @Req() req: any) {
    return this.service.listOrgInvites(orgId, req.user.profileUserId);
  }

  // ---- LAYER invites ----
  @Post('layers/:layerId/invites')
  createLayerInvite(
    @Param('layerId', ParseIntPipe) layerId: number,
    @Body() dto: CreateLayerInviteDto,
    @Req() req: any,
  ) {
    return this.service.createLayerInvite(layerId, req.user.profileUserId, dto);
  }

  @Get('layers/:layerId/invites')
  listLayerInvites(
    @Param('layerId', ParseIntPipe) layerId: number,
    @Req() req: any,
  ) {
    return this.service.listLayerInvites(layerId, req.user.profileUserId);
  }

  // ---- Revoke / Resend ----
  @Post('invites/:id/revoke')
  revoke(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    return this.service.revoke(id, req.user.profileUserId);
  }

  @Post('invites/:id/resend')
  resend(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: any,
    @Query('hours') hours?: string,
  ) {
    const h = Number(hours || 168) || 168;
    return this.service.resend(id, req.user.profileUserId, h);
  }

  // ---- Accept flow ----
  @Public()
  @Get('invites/preview')
  preview(@Query('token') token: string) {
    return this.service.previewByToken(token);
  }

  @Post('invites/accept')
  accept(@Body() body: AcceptInviteDto, @Req() req: any) {
    return this.service.accept(
      body.token,
      req.user.profileUserId,
      req.user.email ?? null,
    );
  }
}
