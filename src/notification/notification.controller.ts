// src/notification/notification.controller.ts
import { Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { NotificationService } from './notification.service';
import { ActsAs } from '../common/auth/access.decorators';

@Controller()
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  /**
   * Org-scoped notifications for a user (org members only).
   * GET /orgs/:orgId/notifications/user/:username
   */
  @ActsAs('username')
  @Get('orgs/:orgId/notifications/user/:username')
  async getOrgUserNotifications(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
    @Query('before') before?: string,
  ) {
    const b = Number(before);
    return this.notificationService.list(orgId, username, Number.isInteger(b) && b > 0 ? b : undefined);
  }

  @ActsAs('username')
  @Get('orgs/:orgId/notifications/user/:username/unread-count')
  unreadCount(
    @Param('orgId') orgId: string,
    @Param('username') username: string,
  ) {
    return this.notificationService
      .getUnreadCount(+orgId, username)
      .then((n) => ({ count: n }));
  }

  @ActsAs('username')
  @Post('orgs/:orgId/notifications/user/:username/mark-all-read')
  markAllRead(
    @Param('orgId') orgId: string,
    @Param('username') username: string,
  ) {
    return this.notificationService
      .markAllRead(+orgId, username)
      .then(() => ({ ok: true }));
  }

  @ActsAs('username')
  @Post('orgs/:orgId/notifications/:id/mark-read/:username')
  markOneRead(
    @Param('orgId') orgId: string,
    @Param('id') id: string,
    @Param('username') username: string,
  ) {
    return this.notificationService
      .markOneRead(+orgId, username, +id)
      .then(() => ({ ok: true }));
  }
}
