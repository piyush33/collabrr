// Workspace categories.
//
//   GET    /orgs/:orgId/categories?archived=1         the list, with what you can see in each
//   POST   /orgs/:orgId/categories                    {name, description?, icon?, color?, phaseModel?}
//   PATCH  /orgs/:orgId/categories/:slug              {name?, description?, icon?, color?, phaseModel?, archived?}
//   DELETE /orgs/:orgId/categories/:slug              only when nothing uses it
//   PUT    /orgs/:orgId/categories/order              {slugs: [...]}
//   POST   /orgs/:orgId/categories/:slug/merge        {into}
//   GET    /orgs/:orgId/homefeed/layers/:layerId/category
//   PUT    /orgs/:orgId/homefeed/layers/:layerId/category {category}
// AccessGuard checks workspace membership (and space access for :layerId).
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { FeedService } from '../feed.service';
import { CategoriesService } from './categories.service';

@Controller('orgs/:orgId')
export class CategoriesController {
  constructor(
    private readonly categories: CategoriesService,
    private readonly feed: FeedService,
  ) {}

  @Get('categories')
  async list(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Query('archived') archived: string | undefined,
    @Req() req: any,
  ) {
    const [list, stats] = await Promise.all([
      this.categories.list(orgId, {
        includeArchived: archived === '1' || archived === 'true',
      }),
      this.feed.categoryStats(orgId, req.user.username),
    ]);
    return {
      role: req.orgRole ?? null,
      categories: list.map((c) => ({
        ...c,
        cards: stats.get(c.id)?.cards ?? 0,
        spaces: stats.get(c.id)?.spaces ?? 0,
      })),
      uncategorized: stats.get('uncategorized') ?? { cards: 0, spaces: 0 },
    };
  }

  @Post('categories')
  create(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Body() body: Record<string, unknown>,
    @Req() req: any,
  ) {
    return this.categories.create(orgId, req.user.username, body ?? {});
  }

  // Before ':slug' so "order" isn't read as a slug.
  @Put('categories/order')
  reorder(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Body() body: { slugs?: unknown },
    @Req() req: any,
  ) {
    return this.categories.reorder(orgId, req.user.username, body?.slugs);
  }

  @Patch('categories/:slug')
  update(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('slug') slug: string,
    @Body() body: Record<string, unknown>,
    @Req() req: any,
  ) {
    return this.categories.update(orgId, req.user.username, slug, body ?? {});
  }

  @Delete('categories/:slug')
  remove(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('slug') slug: string,
    @Req() req: any,
  ) {
    return this.categories.remove(orgId, req.user.username, slug);
  }

  @Post('categories/:slug/merge')
  merge(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('slug') slug: string,
    @Body() body: { into?: string },
    @Req() req: any,
  ) {
    return this.categories.merge(
      orgId,
      req.user.username,
      slug,
      String(body?.into ?? ''),
    );
  }

  @Get('homefeed/layers/:layerId/category')
  ofSpace(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('layerId', ParseIntPipe) layerId: number,
  ) {
    return this.categories
      .ofSpace(orgId, layerId)
      .then((category) => ({ category }));
  }

  @Put('homefeed/layers/:layerId/category')
  moveSpace(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('layerId', ParseIntPipe) layerId: number,
    @Body() body: { category?: string },
    @Req() req: any,
  ) {
    return this.categories.moveSpace(
      orgId,
      req.user.username,
      layerId,
      String(body?.category ?? ''),
    );
  }
}
