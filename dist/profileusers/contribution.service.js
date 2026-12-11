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
Object.defineProperty(exports, "__esModule", { value: true });
exports.ContributionService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
const visibility_sql_1 = require("../common/visibility.sql");
const contribution_1 = require("./contribution");
const decision_influence_service_1 = require("./decision-influence.service");
const REF = `(?:^|[^A-Za-z0-9_/])@([0-9]{1,9})(?![0-9A-Za-z_])`;
const PROFILE_TTL_MS = 5 * 60_000;
const MAX_PROFILES = 1000;
const MAX_ORGS = 200;
const MAX_PERSONAS = 60;
let ContributionService = class ContributionService {
    constructor(db, influence) {
        this.db = db;
        this.influence = influence;
        this.edgeCache = new Map();
        this.profileCache = new Map();
        this.personaCache = new Map();
        this.orgCache = new Map();
    }
    async forProfile(orgId, viewer, subject) {
        const people = await this.db.query(`SELECT u.id, u.username FROM profile_user u
       WHERE u.username = ANY($2::text[])
         AND EXISTS (SELECT 1 FROM organization_member om
                     WHERE om."organizationId" = $1 AND om."userId" = u.id AND om."isActive")`, [orgId, [viewer, subject]]);
        const me = people.find((p) => p.username === viewer);
        const them = people.find((p) => p.username === subject);
        if (!me || !them)
            throw new common_1.NotFoundException('That person is not in this workspace');
        const [cardSig, decisionSig] = await Promise.all([this.cardSignature(orgId), this.decisionSignature(orgId)]);
        const sig = `${cardSig}|${decisionSig}`;
        const key = `${orgId}:${me.id}:${them.id}`;
        const hit = this.profileCache.get(key);
        if (hit && hit.sig === sig && Date.now() - hit.at < PROFILE_TTL_MS)
            return hit.value;
        const cards = await this.db.query(`SELECT h.id, h.title, h."roleTypes"::text[] AS roles, h.phase::text AS phase,
              h."layerId", COALESCE(l.topic, l.title) AS space
       FROM homefeed h LEFT JOIN linked_card_layer l ON l.id = h."layerId"
       WHERE h."organizationId" = $1 AND h."createdById" = $2 AND ${(0, visibility_sql_1.cardVisibleTo)('h', '$3::int')}`, [orgId, them.id, me.id]);
        const layers = [...new Set(cards.map((c) => c.layerId).filter((x) => x != null))];
        const [edges, decisions, weeks] = await Promise.all([
            cards.length ? this.visibleCitations(orgId, me.id, cardSig) : Promise.resolve([]),
            this.decisions(orgId, layers, me.id),
            this.activity(orgId, them, me.id),
        ]);
        const value = {
            persona: (0, contribution_1.persona)(cards),
            velocity: (0, contribution_1.velocity)(weeks),
            ripples: (0, contribution_1.ripples)(cards, them.id, edges, decisions.rows),
        };
        value.ripples.decisions.reading += decisions.cardsReading;
        const org = await this.orgStanding(orgId, me.id, sig, cardSig);
        value.ripples.standing = (0, contribution_1.standing)(org.totals, org.contributors, them.id);
        if (!value.ripples.decisions.reading) {
            this.profileCache.delete(key);
            this.profileCache.set(key, { sig, at: Date.now(), value });
            while (this.profileCache.size > MAX_PROFILES)
                this.profileCache.delete(this.profileCache.keys().next().value);
        }
        return value;
    }
    async personas(orgId, viewer, usernames) {
        const names = [...new Set(usernames.map((u) => String(u).trim()).filter(Boolean))].slice(0, MAX_PERSONAS);
        const people = await this.db.query(`SELECT u.id, u.username FROM profile_user u
       WHERE u.username = ANY($2::text[])
         AND EXISTS (SELECT 1 FROM organization_member om
                     WHERE om."organizationId" = $1 AND om."userId" = u.id AND om."isActive")`, [orgId, [viewer, ...names]]);
        const me = people.find((p) => p.username === viewer);
        if (!me)
            throw new common_1.NotFoundException('You are not in this workspace');
        const sig = await this.cardSignature(orgId);
        const out = {};
        const todo = [];
        for (const p of people) {
            if (!names.includes(p.username))
                continue;
            const hit = this.personaCache.get(`${orgId}:${me.id}:${p.id}`);
            if (hit && hit.sig === sig && Date.now() - hit.at < PROFILE_TTL_MS)
                out[p.username] = hit.value;
            else
                todo.push(p);
        }
        if (todo.length) {
            const rows = await this.db.query(`SELECT h."createdById" AS author, h.id, h.title, h."roleTypes"::text[] AS roles, h.phase::text AS phase,
                h."layerId", NULL AS space
         FROM homefeed h
         WHERE h."organizationId" = $1 AND h."createdById" = ANY($2::int[]) AND ${(0, visibility_sql_1.cardVisibleTo)('h', '$3::int')}`, [orgId, todo.map((p) => p.id), me.id]);
            for (const p of todo) {
                const full = (0, contribution_1.persona)(rows.filter((r) => Number(r.author) === p.id));
                const value = { id: full.id, name: full.name, secondary: full.secondary, shape: full.shape };
                out[p.username] = value;
                const key = `${orgId}:${me.id}:${p.id}`;
                this.personaCache.delete(key);
                this.personaCache.set(key, { sig, at: Date.now(), value });
            }
            while (this.personaCache.size > MAX_PROFILES * 5)
                this.personaCache.delete(this.personaCache.keys().next().value);
        }
        return out;
    }
    async cardSignature(orgId) {
        const [r] = await this.db.query(`SELECT count(*)::int AS n,
              max(GREATEST(h."createdAt"::timestamptz, COALESCE(h."editedAt", 'epoch'::timestamptz))) AS m
       FROM homefeed h WHERE h."organizationId" = $1`, [orgId]);
        return `${r?.n ?? 0}:${r?.m ? new Date(r.m).getTime() : 0}`;
    }
    async decisionSignature(orgId) {
        const [r] = await this.db.query(`SELECT count(*)::int AS n, max(d."decidedAt") AS m
       FROM converge_decision d JOIN linked_card_layer l ON l.id = d."layerId"
       WHERE l."organizationId" = $1`, [orgId]);
        return `${r?.n ?? 0}:${r?.m ? new Date(r.m).getTime() : 0}`;
    }
    async orgStanding(orgId, viewerId, sig, cardSig) {
        const key = `${orgId}:${viewerId}`;
        const hit = this.orgCache.get(key);
        if (hit && hit.sig === sig && Date.now() - hit.at < PROFILE_TTL_MS)
            return hit;
        const [cards, edges, readings] = await Promise.all([
            this.db.query(`SELECT h.id, h."createdById" AS author, h."layerId", h.phase::text AS phase, NULL AS title, NULL AS roles, NULL AS space
         FROM homefeed h WHERE h."organizationId" = $1 AND h."createdById" IS NOT NULL AND ${(0, visibility_sql_1.cardVisibleTo)('h', '$2::int')}`, [orgId, viewerId]),
            this.allCitations(orgId, cardSig),
            this.db.query(`SELECT di."pointId", di.influences FROM decision_influence di
         JOIN linked_card_layer l ON l.id = di."layerId"
         WHERE l."organizationId" = $1 AND di.status = 'done'
           AND (di."pointId" = 'cards' OR EXISTS (
             SELECT 1 FROM converge_decision d WHERE d."layerId" = di."layerId" AND d."pointId" = di."pointId"))`, [orgId]),
        ]);
        const rows = cards.map((c) => ({ ...c, id: Number(c.id), author: Number(c.author), layerId: c.layerId == null ? null : Number(c.layerId) }));
        const visible = new Set(rows.map((c) => c.id));
        const decisions = [];
        for (const r of readings) {
            if (r.pointId !== 'cards') {
                decisions.push({ influences: r.influences ?? [] });
                continue;
            }
            const groups = new Map();
            for (const f of r.influences ?? []) {
                const k = [...(f.decisionIds ?? [])].sort((a, b) => a - b).join(',');
                groups.set(k, [...(groups.get(k) ?? []), f]);
            }
            for (const fs of groups.values())
                if ((fs[0].decisionIds ?? []).some((id) => visible.has(id)))
                    decisions.push({ influences: fs });
        }
        const value = {
            sig,
            at: Date.now(),
            totals: (0, contribution_1.orgRipples)(rows, edges, decisions),
            contributors: new Set(rows.map((c) => c.author)),
        };
        this.orgCache.delete(key);
        this.orgCache.set(key, value);
        while (this.orgCache.size > MAX_PROFILES)
            this.orgCache.delete(this.orgCache.keys().next().value);
        return value;
    }
    async allCitations(orgId, sig) {
        await this.visibleCitations(orgId, 0, sig, true);
        return this.edgeCache.get(orgId)?.edges ?? [];
    }
    async visibleCitations(orgId, viewerId, sig, parseOnly = false) {
        let all = this.edgeCache.get(orgId);
        if (!all || all.sig !== sig) {
            const rows = await this.db.query(`SELECT DISTINCT c.id AS "fromId", c."createdById" AS "fromUser",
                c."layerId" AS "fromLayer", c.phase::text AS "fromPhase",
                (m[1])::int AS "toId"
         FROM homefeed c
         CROSS JOIN LATERAL regexp_matches(
           concat_ws(' ', c.title, c.description, c.text, c.blocks::text), $2, 'g') AS m
         WHERE c."organizationId" = $1`, [orgId, REF]);
            all = {
                sig,
                edges: rows.map((r) => ({
                    ...r,
                    fromId: Number(r.fromId),
                    fromUser: Number(r.fromUser),
                    fromLayer: r.fromLayer == null ? null : Number(r.fromLayer),
                    toId: Number(r.toId),
                })),
            };
            this.edgeCache.delete(orgId);
            this.edgeCache.set(orgId, all);
            while (this.edgeCache.size > MAX_ORGS)
                this.edgeCache.delete(this.edgeCache.keys().next().value);
        }
        if (parseOnly || !all.edges.length)
            return [];
        const citing = [...new Set(all.edges.map((e) => e.fromId))];
        const seen = await this.db.query(`SELECT h.id FROM homefeed h
       WHERE h.id = ANY($1::int[]) AND h."organizationId" = $2 AND ${(0, visibility_sql_1.cardVisibleTo)('h', '$3::int')}`, [citing, orgId, viewerId]);
        const ok = new Set(seen.map((r) => Number(r.id)));
        return all.edges.filter((e) => ok.has(e.fromId));
    }
    async decisions(orgId, layerIds, viewerId) {
        if (!layerIds.length)
            return { rows: [], cardsReading: 0 };
        const calls = await this.db.query(`SELECT d."layerId", d."pointId", d.position, d.reason, d."decidedBy", d."decidedAt", r.points
       FROM converge_decision d JOIN converge_reading r ON r."layerId" = d."layerId"
       WHERE d."layerId" = ANY($1::int[])`, [layerIds]);
        const [readings, cardReadings] = await Promise.all([this.influence.readings(orgId, calls), this.influence.cardReadings(orgId, layerIds)]);
        const rows = calls.map((d) => ({ ...d, influence: readings.get(`${d.layerId}:${d.pointId}`) ?? null }));
        let cardsReading = 0;
        const done = [...cardReadings.values()].filter((r) => {
            if (r.status === 'pending')
                cardsReading++;
            return r.status === 'done' && r.influences.length;
        });
        const decIds = [...new Set(done.flatMap((r) => r.influences.flatMap((f) => f.decisionIds ?? [])))];
        const visible = new Set(decIds.length
            ? (await this.db.query(`SELECT h.id FROM homefeed h WHERE h.id = ANY($1::int[]) AND h."organizationId" = $2 AND ${(0, visibility_sql_1.cardVisibleTo)('h', '$3::int')}`, [decIds, orgId, viewerId])).map((r) => Number(r.id))
            : []);
        for (const r of done) {
            const groups = new Map();
            for (const f of r.influences) {
                const key = [...(f.decisionIds ?? [])].sort((a, b) => a - b).join(',');
                groups.set(key, [...(groups.get(key) ?? []), f]);
            }
            for (const [key, fs] of groups) {
                if (!(fs[0].decisionIds ?? []).some((id) => visible.has(id)))
                    continue;
                const pointId = `cards:${key}`;
                rows.push({
                    layerId: Number(r.layerId),
                    pointId,
                    position: null,
                    points: [{ id: pointId, question: fs[0].decision ?? 'A decision' }],
                    influence: { status: 'done', influences: fs },
                });
            }
        }
        return { rows, cardsReading };
    }
    async activity(orgId, them, viewerId) {
        const rows = await this.db.query(`SELECT floor(extract(epoch FROM (now() - x.at)) / 604800)::int AS wk, count(*)::int AS n
       FROM (
         SELECT h."createdAt"::timestamptz AS at FROM homefeed h
         WHERE h."organizationId" = $1 AND h."createdById" = $2
           AND h."createdAt" > now() - interval '84 days' AND ${(0, visibility_sql_1.cardVisibleTo)('h', '$4::int')}
         UNION ALL
         SELECT c."createdAt" FROM comment c JOIN homefeed h ON h.id = c."homefeedItemId"
         WHERE h."organizationId" = $1 AND c.username = $3
           AND c."createdAt" > now() - interval '84 days' AND ${(0, visibility_sql_1.cardVisibleTo)('h', '$4::int')}
       ) x GROUP BY 1`, [orgId, them.id, them.username, viewerId]);
        return rows;
    }
};
exports.ContributionService = ContributionService;
exports.ContributionService = ContributionService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource,
        decision_influence_service_1.DecisionInfluenceService])
], ContributionService);
//# sourceMappingURL=contribution.service.js.map