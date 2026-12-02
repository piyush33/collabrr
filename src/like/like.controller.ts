// src/like/like.controller.ts
//
// Likes act as the signed-in user only (@ActsAs), on cards they can see.
// One row per person per card (CardInteractionsService); repeats are fine.
import {
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { CardInteractionsService } from '../homefeed/card-interactions.service';
import { ActsAs } from '../common/auth/access.decorators';

@Controller('likes')
export class LikeController {
  constructor(private readonly interactions: CardInteractionsService) {}

  @ActsAs('username')
  @Post('homefeed/:username/:homefeedItemId')
  async add(
    @Param('username') username: string,
    @Param('homefeedItemId', ParseIntPipe) cardId: number,
  ) {
    const stats = await this.interactions.set('like', cardId, username, true);
    return { hasLiked: true, stats };
  }

  @ActsAs('username')
  @Get('homefeed/:username/:homefeedItemId')
  async state(
    @Param('username') username: string,
    @Param('homefeedItemId', ParseIntPipe) cardId: number,
  ) {
    return { hasLiked: await this.interactions.has('like', cardId, username) };
  }

  @ActsAs('username')
  @Delete('homefeed/:username/:homefeedItemId')
  async remove(
    @Param('username') username: string,
    @Param('homefeedItemId', ParseIntPipe) cardId: number,
  ) {
    const stats = await this.interactions.set('like', cardId, username, false);
    return { hasLiked: false, stats };
  }
}
