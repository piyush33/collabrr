// src/message/message.controller.ts
//
// Direct messages, always as the signed-in person (from the login, never
// the URL). The workspace in the URL is checked by the global AccessGuard.
import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, Req } from '@nestjs/common';
import { MessageService } from './message.service';

@Controller('orgs/:orgId/messages')
export class MessageController {
  constructor(private readonly messages: MessageService) {}

  @Get()
  inbox(@Param('orgId', ParseIntPipe) orgId: number, @Req() req: any) {
    return this.messages.inbox(orgId, req.user.username);
  }

  @Get('unread')
  unread(@Param('orgId', ParseIntPipe) orgId: number, @Req() req: any) {
    return this.messages.unread(orgId, req.user.username);
  }

  @Get('with/:username')
  thread(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
    @Query('before') before: string | undefined,
    @Req() req: any,
  ) {
    const b = Number(before);
    return this.messages.thread(orgId, req.user.username, username, Number.isInteger(b) && b > 0 ? b : undefined);
  }

  @Post('with/:username')
  send(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
    @Body('content') content: unknown,
    @Req() req: any,
  ) {
    return this.messages.send(orgId, req.user.username, username, content);
  }
}
