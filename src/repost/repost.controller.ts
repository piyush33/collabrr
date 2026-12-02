// src/repost/repost.controller.ts
//
// Reposts act as the signed-in user only (@ActsAs), on cards they can see.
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

@Controller('reposts')
export class RepostController {
  constructor(private readonly interactions: CardInteractionsService) {}

  @ActsAs('username')
  @Post('homefeed/:username/:homefeedItemId')
  async add(
    @Param('username') username: string,
    @Param('homefeedItemId', ParseIntPipe) cardId: number,
  ) {
    const stats = await this.interactions.set('repost', cardId, username, true);
    return { hasReposted: true, stats };
  }

  @ActsAs('username')
  @Get('homefeed/:username/:homefeedItemId')
  async state(
    @Param('username') username: string,
    @Param('homefeedItemId', ParseIntPipe) cardId: number,
  ) {
    return {
      hasReposted: await this.interactions.has('repost', cardId, username),
    };
  }

  @ActsAs('username')
  @Delete('homefeed/:username/:homefeedItemId')
  async remove(
    @Param('username') username: string,
    @Param('homefeedItemId', ParseIntPipe) cardId: number,
  ) {
    const stats = await this.interactions.set(
      'repost',
      cardId,
      username,
      false,
    );
    return { hasReposted: false, stats };
  }
}
