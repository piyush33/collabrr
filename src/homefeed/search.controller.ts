// src/homefeed/search.controller.ts
import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SearchService } from './search.service';

/** GET /orgs/:orgId/homefeed/search?q=…&limit=30 (identity from the JWT). */
@UseGuards(JwtAuthGuard)
@Controller('orgs/:orgId/homefeed/search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get()
  find(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Query('q') q: string,
    @Query('limit') limit: string,
    @Req() req: any,
  ) {
    const username = req?.user?.username;
    if (!username) throw new UnauthorizedException();
    return this.search.search(orgId, username, q ?? '', limit);
  }
}
