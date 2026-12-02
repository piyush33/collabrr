"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiUsageService = exports.DEFAULT_PLAN = void 0;
exports.monthRange = monthRange;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const gemini_1 = require("../homefeed/ai/gemini");
const ai_context_1 = require("./ai-context");
const ai_pricing_1 = require("./ai-pricing");
const ai_usage_entities_1 = require("./ai-usage.entities");
const envNum = (v) => v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
const DEFAULT_PLAN = () => ({
    markup: envNum(process.env.AI_DEFAULT_MARKUP) ?? 1,
    monthlyAllowanceUsd: envNum(process.env.AI_DEFAULT_ALLOWANCE_USD),
    hardCap: process.env.AI_DEFAULT_HARD_CAP === 'true',
});
exports.DEFAULT_PLAN = DEFAULT_PLAN;
const usd = (micros) => Math.round(micros) / 1e6;
const r6 = (n) => Math.round(n * 1e6) / 1e6;
const BUDGET_TTL_MS = 60_000;
function monthRange(month) {
    const m = /^(\d{4})-(\d{2})$/.exec(month ?? '');
    const now = new Date();
    const y = m ? Number(m[1]) : now.getUTCFullYear();
    const mo = m ? Number(m[2]) - 1 : now.getUTCMonth();
    const from = new Date(Date.UTC(y, mo, 1));
    const to = new Date(Date.UTC(y, mo + 1, 1));
    return { month: from.toISOString().slice(0, 7), from, to };
}
let AiUsageService = class AiUsageService {
    constructor(events, plans, db) {
        this.events = events;
        this.plans = plans;
        this.db = db;
        this.log = new common_1.Logger('AiUsage');
        this.spent = new Map();
    }
    onModuleInit() {
        (0, ai_context_1.setUsageHooks)({
            record: (ctx, r) => void this.record(ctx, r),
            guard: (ctx) => this.guard(ctx),
        });
    }
    async record(ctx, r) {
        const { micros, known } = (0, ai_pricing_1.costMicros)(r);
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
        }
        catch (e) {
            this.log.error(`could not record AI usage: ${e.message}`);
        }
    }
    async plan(orgId) {
        const row = await this.plans.findOne({ where: { orgId } });
        if (!row)
            return (0, exports.DEFAULT_PLAN)();
        return {
            markup: Number(row.markup),
            monthlyAllowanceUsd: row.monthlyAllowanceUsd == null
                ? null
                : Number(row.monthlyAllowanceUsd),
            hardCap: row.hardCap,
        };
    }
    async spentThisMonth(orgId) {
        const { month, from, to } = monthRange();
        const c = this.spent.get(orgId);
        if (c && c.month === month && Date.now() - c.at < BUDGET_TTL_MS)
            return c.micros;
        const [row] = await this.db.query(`SELECT COALESCE(SUM("costMicros"), 0)::bigint AS m FROM ai_usage_event
       WHERE "orgId" = $1 AND billable AND "createdAt" >= $2 AND "createdAt" < $3`, [orgId, from, to]);
        const micros = Number(row?.m ?? 0);
        this.spent.set(orgId, { month, micros, at: Date.now() });
        return micros;
    }
    async guard(ctx) {
        if (!ctx?.orgId)
            return;
        const p = await this.plan(ctx.orgId);
        if (!p.hardCap || p.monthlyAllowanceUsd == null)
            return;
        const billed = usd((await this.spentThisMonth(ctx.orgId)) * p.markup);
        if (billed >= p.monthlyAllowanceUsd)
            throw new gemini_1.AiError("Your workspace has used this month's AI allowance. An owner or admin can raise it.");
    }
    async role(orgId, username) {
        const [row] = await this.db.query(`SELECT m.role FROM organization_member m
       JOIN profile_user u ON u.id = m."userId"
       WHERE m."organizationId" = $1 AND u.username = $2 AND m."isActive"`, [orgId, username]);
        return row?.role ?? null;
    }
    isPlatformAdmin(username) {
        return (process.env.PLATFORM_ADMINS ?? '')
            .split(',')
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean)
            .includes(username.toLowerCase());
    }
    async orgReport(orgId, username, monthIn) {
        const role = await this.role(orgId, username);
        if (role !== 'owner' && role !== 'admin' && !this.isPlatformAdmin(username))
            throw new common_1.ForbiddenException('Only owners and admins can see AI usage');
        const { month, from, to } = monthRange(monthIn);
        const p = await this.plan(orgId);
        const where = `"orgId" = $1 AND billable AND "createdAt" >= $2 AND "createdAt" < $3`;
        const args = [orgId, from, to];
        const sum = `COUNT(*)::int AS calls, COALESCE(SUM("inputTokens" + "outputTokens" + "imageTokens"), 0)::bigint AS tokens,
      COALESCE(SUM(images), 0)::int AS images, COALESCE(SUM("costMicros"), 0)::bigint AS micros`;
        const [totals] = await this.db.query(`SELECT ${sum} FROM ai_usage_event WHERE ${where}`, args);
        const byFeature = await this.db.query(`SELECT feature, ${sum} FROM ai_usage_event WHERE ${where} GROUP BY feature ORDER BY micros DESC`, args);
        const byMember = await this.db.query(`SELECT COALESCE(username, '') AS username, ${sum} FROM ai_usage_event WHERE ${where}
       GROUP BY username ORDER BY micros DESC LIMIT 50`, args);
        const byDay = await this.db.query(`SELECT to_char(date_trunc('day', "createdAt" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day, ${sum}
       FROM ai_usage_event WHERE ${where} GROUP BY 1 ORDER BY 1`, args);
        const billed = (r) => usd(Number(r.micros) * p.markup);
        const shape = (r) => ({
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
            allowance: p.monthlyAllowanceUsd == null
                ? null
                : {
                    usedUsd: used,
                    remainingUsd: r6(Math.max(0, p.monthlyAllowanceUsd - used)),
                    pct: p.monthlyAllowanceUsd > 0
                        ? Math.min(100, (used / p.monthlyAllowanceUsd) * 100)
                        : 100,
                    overageUsd: r6(Math.max(0, used - p.monthlyAllowanceUsd)),
                },
            byFeature: byFeature.map((r) => ({
                feature: r.feature,
                ...shape(r),
            })),
            byMember: byMember.map((r) => ({
                username: r.username || null,
                ...shape(r),
            })),
            byDay: byDay.map((r) => ({ day: r.day, ...shape(r) })),
        };
    }
    async platformReport(username, monthIn) {
        if (!this.isPlatformAdmin(username))
            throw new common_1.ForbiddenException();
        const { month, from, to } = monthRange(monthIn);
        const rows = await this.db.query(`SELECT e."orgId", o.name, p.markup, p."monthlyAllowanceUsd", p."hardCap",
         COUNT(*)::int AS calls,
         COALESCE(SUM(e."costMicros"), 0)::bigint AS cost,
         COALESCE(SUM(e."costMicros") FILTER (WHERE e.billable), 0)::bigint AS billable_cost,
         COUNT(*) FILTER (WHERE NOT e."priceKnown")::int AS unpriced
       FROM ai_usage_event e
       LEFT JOIN organization o ON o.id = e."orgId"
       LEFT JOIN ai_org_plan p ON p."orgId" = e."orgId"
       WHERE e."createdAt" >= $1 AND e."createdAt" < $2
       GROUP BY e."orgId", o.name, p.markup, p."monthlyAllowanceUsd", p."hardCap"
       ORDER BY cost DESC`, [from, to]);
        const d = (0, exports.DEFAULT_PLAN)();
        const orgs = rows.map((r) => {
            const markup = r.markup == null ? d.markup : Number(r.markup);
            const cost = usd(Number(r.cost));
            const billed = usd(Number(r.billable_cost) * markup);
            return {
                orgId: r.orgId,
                name: r.orgId == null ? '(unattributed)' : r.name,
                plan: {
                    markup,
                    monthlyAllowanceUsd: r.markup == null && r.monthlyAllowanceUsd == null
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
        const total = (k) => Math.round(orgs.reduce((s, o) => s + o[k], 0) * 1e6) / 1e6;
        return {
            month,
            currency: 'USD',
            costUsd: total('costUsd'),
            billedUsd: total('billedUsd'),
            orgs,
        };
    }
    async setPlan(username, orgId, body) {
        if (!this.isPlatformAdmin(username))
            throw new common_1.ForbiddenException();
        const cur = await this.plan(orgId);
        const next = {
            markup: body.markup != null && Number(body.markup) > 0
                ? Number(body.markup)
                : cur.markup,
            monthlyAllowanceUsd: body.monthlyAllowanceUsd === null
                ? null
                : body.monthlyAllowanceUsd != null &&
                    Number(body.monthlyAllowanceUsd) >= 0
                    ? Number(body.monthlyAllowanceUsd)
                    : cur.monthlyAllowanceUsd,
            hardCap: typeof body.hardCap === 'boolean' ? body.hardCap : cur.hardCap,
        };
        await this.plans.upsert({
            orgId,
            markup: String(next.markup),
            monthlyAllowanceUsd: next.monthlyAllowanceUsd == null
                ? null
                : String(next.monthlyAllowanceUsd),
            hardCap: next.hardCap,
        }, ['orgId']);
        this.spent.delete(orgId);
        return { orgId, ...next };
    }
};
exports.AiUsageService = AiUsageService;
exports.AiUsageService = AiUsageService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(ai_usage_entities_1.AiUsageEvent)),
    __param(1, (0, typeorm_1.InjectRepository)(ai_usage_entities_1.AiOrgPlan)),
    __param(2, (0, typeorm_1.InjectDataSource)()),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.DataSource])
], AiUsageService);
//# sourceMappingURL=ai-usage.service.js.map