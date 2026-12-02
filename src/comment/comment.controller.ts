// src/comment/comment.controller.ts
//
//   GET    /comments/:homefeedId              comments on a card you can see
//   POST   /comments/:homefeedId   {comment}   comment as yourself
//   POST   /comments/:commentId/replies {reply}
//   DELETE /comments/:commentId               yours, or any on your card
//   DELETE /comments/replies/:replyId
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Req,
} from '@nestjs/common';
import { CommentService } from './comment.service';
import { HomefeedService } from '../homefeed/homefeed.service';

@Controller('comments')
export class CommentController {
  constructor(
    private readonly comments: CommentService,
    private readonly cards: HomefeedService,
  ) {}

  @Post(':homefeedId')
  async addComment(
    @Param('homefeedId', ParseIntPipe) cardId: number,
    @Body() body: { comment?: string },
    @Req() req: any,
  ) {
    const card = await this.cards.assertCanSeeCard(cardId, req.user.username);
    return this.comments.addComment(card, req.user.username, body?.comment);
  }

  @Post(':commentId/replies')
  async addReply(
    @Param('commentId', ParseIntPipe) commentId: number,
    @Body() body: { reply?: string },
    @Req() req: any,
  ) {
    const cardId = await this.comments.cardOfComment(commentId);
    await this.cards.assertCanSeeCard(cardId, req.user.username);
    return this.comments.addReply(commentId, req.user.username, body?.reply);
  }

  @Get(':homefeedId')
  async getComments(
    @Param('homefeedId', ParseIntPipe) cardId: number,
    @Req() req: any,
  ) {
    await this.cards.assertCanSeeCard(cardId, req.user.username);
    return this.comments.getComments(cardId);
  }

  @Delete('replies/:replyId')
  deleteReply(
    @Param('replyId', ParseIntPipe) replyId: number,
    @Req() req: any,
  ) {
    return this.comments.deleteReply(replyId, req.user.username);
  }

  @Delete(':commentId')
  async deleteComment(
    @Param('commentId', ParseIntPipe) commentId: number,
    @Req() req: any,
  ) {
    const cardId = await this.comments.cardOfComment(commentId);
    await this.cards.assertCanSeeCard(cardId, req.user.username);
    return this.comments.deleteComment(commentId, req.user.username);
  }
}
