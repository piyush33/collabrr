// message.controller.ts
import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  ParseIntPipe,
} from '@nestjs/common';
import { MessageService } from './message.service';
import { Message } from './message.entity';
import { Conversation } from './conversation.entity';
import { ActsAs } from '../common/auth/access.decorators';

// (Optionally) add @UseGuards(OrgGuard) on org routes and @UseGuards(LayerGuard) on layer routes.
@Controller()
export class MessageController {
  constructor(private readonly messageService: MessageService) {}

  // -------- ORG DMs --------
  @ActsAs('sender')
  @Post('orgs/:orgId/messages/:sender/:recipient')
  sendOrgMessage(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('sender') senderUsername: string,
    @Param('recipient') recipientUsername: string,
    @Body('content') content: string,
  ): Promise<Message> {
    return this.messageService.sendOrgMessage(
      orgId,
      senderUsername,
      recipientUsername,
      content,
    );
  }

  @ActsAs(['user1', 'user2'], { any: true })
  @Get('orgs/:orgId/messages/conversation/:user1/:user2')
  getOrgConversationHistory(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('user1') user1Username: string,
    @Param('user2') user2Username: string,
  ): Promise<Message[]> {
    return this.messageService.getOrgConversationHistory(
      orgId,
      user1Username,
      user2Username,
    );
  }

  @ActsAs('username')
  @Get('orgs/:orgId/messages/recent/:username')
  getOrgRecentConversations(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
  ): Promise<Conversation[]> {
    return this.messageService.getOrgRecentConversations(orgId, username);
  }
}
