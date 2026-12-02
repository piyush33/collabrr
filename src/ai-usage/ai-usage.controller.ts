// src/ai-usage/ai-usage.controller.ts
//
//   GET /orgs/:orgId/ai-usage?month=YYYY-MM      → the org's usage (owners, admins)
//   GET /admin/ai-usage?month=YYYY-MM            → all orgs (platform admins)
//   PUT /admin/orgs/:orgId/ai-plan               → set markup / allowance / cap
import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Put,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AiUsageService, type Plan } from './ai-usage.service';

@UseGuards(JwtAuthGuard)
@Controller()
export class AiUsageController {
  constructor(private readonly usage: AiUsageService) {}

  private username(req: any): string {
    const u = req?.user?.username;
    if (!u) throw new UnauthorizedException();
    return u;
  }

  @Get('orgs/:orgId/ai-usage')
  org(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Query('month') month: string,
    @Req() req: any,
  ) {
    return this.usage.orgReport(orgId, this.username(req), month);
  }

  @Get('admin/ai-usage')
  platform(@Query('month') month: string, @Req() req: any) {
    return this.usage.platformReport(this.username(req), month);
  }

  @Put('admin/orgs/:orgId/ai-plan')
  setPlan(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Body() body: Partial<Plan>,
    @Req() req: any,
  ) {
    return this.usage.setPlan(this.username(req), orgId, body ?? {});
  }
}
