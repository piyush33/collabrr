// src/homefeed/card-interactions.controller.ts
//
//   GET /orgs/:orgId/homefeed/items/stats?ids=1,2,3   counts + your state, cards you can see
//   GET /orgs/:orgId/homefeed/item/:id/people/like    who liked (or /repost)
import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  Req,
} from '@nestjs/common';
import { CardInteractionsService } from './card-interactions.service';

@Controller('orgs/:orgId/homefeed')
export class CardInteractionsController {
  constructor(private readonly interactions: CardInteractionsService) {}

  @Get('items/stats')
  stats(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Query('ids') ids: string,
    @Req() req: any,
  ) {
    const list = String(ids ?? '')
      .split(',')
      .map((s) => Number(s))
      .filter((n) => Number.isInteger(n) && n > 0)
      .slice(0, 200);
    return this.interactions.stats(orgId, req.user.username, list);
  }

  @Get('item/:id/people/:kind')
  people(
    @Param('id', ParseIntPipe) id: number,
    @Param('kind') kind: string,
    @Req() req: any,
  ) {
    if (kind !== 'like' && kind !== 'repost')
      throw new BadRequestException('kind must be like or repost');
    return this.interactions.people(kind, id, req.user.username);
  }
}
