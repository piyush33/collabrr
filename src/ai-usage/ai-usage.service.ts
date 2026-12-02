// src/ai-usage/ai-usage.service.ts
//
// Meters every Gemini call against an org and feature, prices it, and
// reports usage: to org owners and admins (what they're billed), and to
// platform admins (cost, billed and margin across orgs). An org's plan sets
// its markup, monthly allowance and whether AI stops once that's used.
import {
  ForbiddenException,
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AiError } from '../homefeed/ai/gemini';
import { setUsageHooks, type AiCtx, type UsageReport } from './ai-context';
import { costMicros } from './ai-pricing';
import { AiOrgPlan, AiUsageEvent } from './ai-usage.entities';

export type Plan = {
  markup: number;
  monthlyAllowanceUsd: number | null;
  hardCap: boolean;
};

const envNum = (v: string | undefined) =>
  v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;

/** Plan for orgs without their own row. */
export const DEFAULT_PLAN = (): Plan => ({
  markup: envNum(process.env.AI_DEFAULT_MARKUP) ?? 1,
  monthlyAllowanceUsd: envNum(process.env.AI_DEFAULT_ALLOWANCE_USD),
  hardCap: process.env.AI_DEFAULT_HARD_CAP === 'true',
});

const usd = (micros: number) => Math.round(micros) / 1e6;
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const BUDGET_TTL_MS = 60_000;

/** "2026-12" → [2026-12-01, 2027-01-01) in UTC; anything else → this month. */
export function monthRange(month?: string) {
  const m = /^(\d{4})-(\d{2})$/.exec(month ?? '');
  const now = new Date();
  const y = m ? Number(m[1]) : now.getUTCFullYear();
  const mo = m ? Number(m[2]) - 1 : now.getUTCMonth();
  const from = new Date(Date.UTC(y, mo, 1));
  const to = new Date(Date.UTC(y, mo + 1, 1));
  return { month: from.toISOString().slice(0, 7), from, to };
}

@Injectable()
export class AiUsageService implements OnModuleInit {
  private readonly log = new Logger('AiUsage');
  /** orgId → billable cost this month (micros) and when it was read. */
  private spent = new Map<
    number,
    { month: string; micros: number; at: number }
  >();

  constructor(
    @InjectRepository(AiUsageEvent)
    private readonly events: Repository<AiUsageEvent>,
    @InjectRepository(AiOrgPlan)
    private readonly plans: Repository<AiOrgPlan>,
    @InjectDataSource() private readonly db: DataSource,
  ) {}

  onModuleInit() {
    setUsageHooks({
      record: (ctx, r) => void this.record(ctx, r),
      guard: (ctx) => this.guard(ctx),
    });
  }

  // ---------- metering ----------

  private async record(ctx: AiCtx | undefined, r: UsageReport) {
    const { micros, known } = costMicros(r);
    if (!ctx?.orgId)
      this.log.warn(`unattributed AI call: ${r.tag} (${r.model})`);
    try {
      await this.events.insert({
        orgId: ctx?.orgId ?? null,
        username: ctx?.username ?? null,
        feature: (ctx?.feature ?? r.tag).slice(0, 40),
        layerId: ctx?.layerId ?? null,
        model: r.model.slice(0, 80),
        inputTokens: r.inputTokens,
        outputTokens: r.outputTokens,
        thinkingTokens: r.thinkingTokens,
        imageTokens: r.imageTokens,
        images: r.images,
        groundedSearches: r.groundedSearches,
        costMicros: String(micros),
        priceKnown: known,
        billable: ctx?.billable ?? false,
        ok: r.ok,
      });
      const c = ctx?.orgId != null ? this.spent.get(ctx.orgId) : undefined;
      if (c && ctx?.billable && c.month === monthRange().month)
        c.micros += micros;
    } catch (e) {
      this.log.error(`could not record AI usage: ${(e as Error).message}`);
    }
  }

  async plan(orgId: number): Promise<Plan> {
    const row = await this.plans.findOne({ where: { orgId } });
    if (!row) return DEFAULT_PLAN();
    return {
      markup: Number(row.markup),
      monthlyAllowanceUsd:
        row.monthlyAllowanceUsd == null
          ? null
          : Number(row.monthlyAllowanceUsd),
      hardCap: row.hardCap,
    };
  }

  /** Billable cost this month, in micros (cached for a minute). */
  private async spentThisMonth(orgId: number) {
    const { month, from, to } = monthRange();
    const c = this.spent.get(orgId);
    if (c && c.month === month && Date.now() - c.at < BUDGET_TTL_MS)
      return c.micros;
    const [row] = await this.db.query(
      `SELECT COALESCE(SUM("costMicros"), 0)::bigint AS m FROM ai_usage_event
       WHERE "orgId" = $1 AND billable AND "createdAt" >= $2 AND "createdAt" < $3`,
      [orgId, from, to],
    );
    const micros = Number(row?.m ?? 0);
    this.spent.set(orgId, { month, micros, at: Date.now() });
    return micros;
  }

  /** Stops AI for an org whose hard-capped allowance is used up. */
  private async guard(ctx: AiCtx | undefined) {
    if (!ctx?.orgId) return;
    const p = await this.plan(ctx.orgId);
    if (!p.hardCap || p.monthlyAllowanceUsd == null) return;
    const billed = usd((await this.spentThisMonth(ctx.orgId)) * p.markup);
    if (billed >= p.monthlyAllowanceUsd)
      throw new AiError(
        "Your workspace has used this month's AI allowance. An owner or admin can raise it.",
      );
  }

  // ---------- reports ----------

  private async role(orgId: number, username: string): Promise<string | null> {
    const [row] = await this.db.query(
      `SELECT m.role FROM organization_member m
       JOIN profile_user u ON u.id = m."userId"
       WHERE m."organizationId" = $1 AND u.username = $2 AND m."isActive"`,
      [orgId, username],
    );
    return row?.role ?? null;
  }

  isPlatformAdmin(username: string) {
    return (process.env.PLATFORM_ADMINS ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .includes(username.toLowerCase());
  }

  /** An org's usage for a month, in billed USD. Owners and admins only. */
  async orgReport(orgId: number, username: string, monthIn?: string) {
    const role = await this.role(orgId, username);
    if (role !== 'owner' && role !== 'admin' && !this.isPlatformAdmin(username))
      throw new ForbiddenException('Only owners and admins can see AI usage');
    const { month, from, to } = monthRange(monthIn);
    const p = await this.plan(orgId);
    const where = `"orgId" = $1 AND billable AND "createdAt" >= $2 AND "createdAt" < $3`;
    const args = [orgId, from, to];
    const sum = `COUNT(*)::int AS calls, COALESCE(SUM("inputTokens" + "outputTokens" + "imageTokens"), 0)::bigint AS tokens,
      COALESCE(SUM(images), 0)::int AS images, COALESCE(SUM("costMicros"), 0)::bigint AS micros`;
    const [totals] = await this.db.query(
      `SELECT ${sum} FROM ai_usage_event WHERE ${where}`,
      args,
    );
    const byFeature = await this.db.query(
      `SELECT feature, ${sum} FROM ai_usage_event WHERE ${where} GROUP BY feature ORDER BY micros DESC`,
      args,
    );
    const byMember = await this.db.query(
      `SELECT COALESCE(username, '') AS username, ${sum} FROM ai_usage_event WHERE ${where}
       GROUP BY username ORDER BY micros DESC LIMIT 50`,
      args,
    );
    const byDay = await this.db.query(
      `SELECT to_char(date_trunc('day', "createdAt" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day, ${sum}
       FROM ai_usage_event WHERE ${where} GROUP BY 1 ORDER BY 1`,
      args,
    );
    const billed = (r: any) => usd(Number(r.micros) * p.markup);
    const shape = (r: any) => ({
      calls: Number(r.calls),
      tokens: Number(r.tokens),
      images: Number(r.images),
      billedUsd: billed(r),
    });
    const used = billed(totals);
    return {
      month,
      currency: 'USD',
      plan: { monthlyAllowanceUsd: p.monthlyAllowanceUsd, hardCap: p.hardCap },
      totals: shape(totals),
      allowance:
        p.monthlyAllowanceUsd == null
          ? null
          : {
              usedUsd: used,
              remainingUsd: r6(Math.max(0, p.monthlyAllowanceUsd - used)),
              pct:
                p.monthlyAllowanceUsd > 0
                  ? Math.min(100, (used / p.monthlyAllowanceUsd) * 100)
                  : 100,
              overageUsd: r6(Math.max(0, used - p.monthlyAllowanceUsd)),
            },
      byFeature: byFeature.map((r: any) => ({
        feature: r.feature,
        ...shape(r),
      })),
      byMember: byMember.map((r: any) => ({
        username: r.username || null,
        ...shape(r),
      })),
      byDay: byDay.map((r: any) => ({ day: r.day, ...shape(r) })),
    };
  }

  /** Every org's month: our cost, what we bill, margin. Platform admins only. */
  async platformReport(username: string, monthIn?: string) {
    if (!this.isPlatformAdmin(username)) throw new ForbiddenException();
    const { month, from, to } = monthRange(monthIn);
    const rows = await this.db.query(
      `SELECT e."orgId", o.name, p.markup, p."monthlyAllowanceUsd", p."hardCap",
         COUNT(*)::int AS calls,
         COALESCE(SUM(e."costMicros"), 0)::bigint AS cost,
         COALESCE(SUM(e."costMicros") FILTER (WHERE e.billable), 0)::bigint AS billable_cost,
         COUNT(*) FILTER (WHERE NOT e."priceKnown")::int AS unpriced
       FROM ai_usage_event e
       LEFT JOIN organization o ON o.id = e."orgId"
       LEFT JOIN ai_org_plan p ON p."orgId" = e."orgId"
       WHERE e."createdAt" >= $1 AND e."createdAt" < $2
       GROUP BY e."orgId", o.name, p.markup, p."monthlyAllowanceUsd", p."hardCap"
       ORDER BY cost DESC`,
      [from, to],
    );
    const d = DEFAULT_PLAN();
    const orgs = rows.map((r: any) => {
      const markup = r.markup == null ? d.markup : Number(r.markup);
      const cost = usd(Number(r.cost));
      const billed = usd(Number(r.billable_cost) * markup);
      return {
        orgId: r.orgId,
        name: r.orgId == null ? '(unattributed)' : r.name,
        plan: {
          markup,
          monthlyAllowanceUsd:
            r.markup == null && r.monthlyAllowanceUsd == null
              ? d.monthlyAllowanceUsd
              : r.monthlyAllowanceUsd == null
                ? null
                : Number(r.monthlyAllowanceUsd),
          hardCap: r.hardCap ?? d.hardCap,
        },
        calls: r.calls,
        costUsd: cost,
        billedUsd: billed,
        marginUsd: Math.round((billed - cost) * 1e6) / 1e6,
        unpricedCalls: r.unpriced,
      };
    });
    const total = (k: 'costUsd' | 'billedUsd') =>
      Math.round(orgs.reduce((s: number, o: any) => s + o[k], 0) * 1e6) / 1e6;
    return {
      month,
      currency: 'USD',
      costUsd: total('costUsd'),
      billedUsd: total('billedUsd'),
      orgs,
    };
  }

  /** Set an org's plan. Platform admins only. */
  async setPlan(username: string, orgId: number, body: Partial<Plan>) {
    if (!this.isPlatformAdmin(username)) throw new ForbiddenException();
    const cur = await this.plan(orgId);
    const next: Plan = {
      markup:
        body.markup != null && Number(body.markup) > 0
          ? Number(body.markup)
          : cur.markup,
      monthlyAllowanceUsd:
        body.monthlyAllowanceUsd === null
          ? null
          : body.monthlyAllowanceUsd != null &&
              Number(body.monthlyAllowanceUsd) >= 0
            ? Number(body.monthlyAllowanceUsd)
            : cur.monthlyAllowanceUsd,
      hardCap: typeof body.hardCap === 'boolean' ? body.hardCap : cur.hardCap,
    };
    await this.plans.upsert(
      {
        orgId,
        markup: String(next.markup),
        monthlyAllowanceUsd:
          next.monthlyAllowanceUsd == null
            ? null
            : String(next.monthlyAllowanceUsd),
        hardCap: next.hardCap,
      },
      ['orgId'],
    );
    this.spent.delete(orgId);
    return { orgId, ...next };
  }
}
