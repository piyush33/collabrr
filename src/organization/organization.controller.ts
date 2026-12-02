// src/organization/organization.controller.ts
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
  Patch,
  Delete,
  ParseIntPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { OrganizationService } from './organization.service';
import { CreateOrgDto } from './dto/create-org.dto';
import { ActsAs, SkipOrgCheck } from '../common/auth/access.decorators';
import { OrgMembersService } from './org-members.service';

@Controller()
export class OrganizationController {
  constructor(
    private readonly orgService: OrganizationService,
    private readonly members: OrgMembersService,
  ) {}

  @Get('orgs/slug/:slug')
  async getBySlug(@Param('slug') slug: string) {
    return this.orgService.getBySlug(slug);
  }

  @ActsAs('username')
  @Get('organizations/memberships/:username')
  async getMemberships(@Param('username') username: string) {
    return this.orgService.getMembershipsForUsername(username);
  }

  // Create org; requester becomes OWNER
  @UseGuards(JwtAuthGuard)
  @Post('orgs')
  async createOrg(@Body() dto: CreateOrgDto, @Req() req: any) {
    const profileUserId: number | undefined = req.user?.profileUserId;
    const username: string | undefined = req.user?.username;
    return this.orgService.createOrgAsOwner(dto, { profileUserId, username });
  }

  // NEW: Discover orgs by email (domain)
  @UseGuards(JwtAuthGuard)
  @Get('orgs/discover')
  async discoverByEmail(@Req() req: any) {
    // Your own login email (a ?email= in the URL is ignored).
    return this.orgService.discoverByEmail(
      req.user?.email ?? '',
      req.user?.userId,
    );
  }

  // NEW: Join org (respects joinPolicy)
  @SkipOrgCheck() // you're not a member yet
  @Post('orgs/:orgId/join')
  async joinOrg(@Param('orgId') orgId: number, @Req() req: any) {
    return this.orgService.joinOrgByPolicy(+orgId, req.user);
  }

  // ---- Members (AccessGuard: you must be a member of :orgId) ----

  /** Members with their roles (?q= filters by name or username). */
  @Get('orgs/:orgId/members')
  listMembers(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Query('q') q: string,
    @Req() req: any,
  ) {
    return this.members.list(orgId, req.user.username, q ?? '');
  }

  @Patch('orgs/:orgId/members/:username')
  setRole(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
    @Body('role') role: string,
    @Req() req: any,
  ) {
    return this.members.setRole(orgId, req.user.username, username, role);
  }

  @Delete('orgs/:orgId/members/:username')
  removeMember(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
    @Req() req: any,
  ) {
    return this.members.remove(orgId, req.user.username, username);
  }

  @Post('orgs/:orgId/leave')
  leave(@Param('orgId', ParseIntPipe) orgId: number, @Req() req: any) {
    return this.members.leave(orgId, req.user.username);
  }

  @Get('orgs/:orgId/settings')
  settings(@Param('orgId', ParseIntPipe) orgId: number) {
    return this.members.settings(orgId);
  }

  @Patch('orgs/:orgId/settings')
  updateSettings(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Body() body: Record<string, unknown>,
    @Req() req: any,
  ) {
    return this.members.updateSettings(orgId, req.user.username, body ?? {});
  }
}
