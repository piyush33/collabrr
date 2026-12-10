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
exports.OpenSpacesService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
const visibility_sql_1 = require("../common/visibility.sql");
const REACHED = ['artifact', 'documentation-narrative', 'task-execution', 'retro-learning'];
const ARC = ['backlog', 'seed-initial-discuss', 'discovery-brainstorm', 'hypothesis-options', 'decision', 'specs-solutioning'];
const QUIET_DAYS = 90;
const MAX = 20;
let OpenSpacesService = class OpenSpacesService {
    constructor(db) {
        this.db = db;
    }
    async forUser(orgId, username) {
        const [me] = await this.db.query(`SELECT id FROM profile_user WHERE username = $1`, [username]);
        if (!me)
            return [];
        const rows = await this.db.query(`WITH mine AS (
         SELECT l.id, COALESCE(l.topic, l.title) AS topic,
                (SELECT count(*) FROM homefeed h WHERE h."layerId" = l.id AND h."createdById" = $2)::int AS yours,
                EXISTS (SELECT 1 FROM layer_member lm WHERE lm."layerId" = l.id AND lm."userId" = $2 AND lm."isActive") AS member,
                l."isLocked"
         FROM linked_card_layer l
         WHERE l."organizationId" = $1
       )
       SELECT m.id AS "layerId", m.yours,
              -- A new space has no topic until the topic sweep names it
              -- (every 10 minutes): show its first card's title meanwhile.
              COALESCE(m.topic,
                (SELECT COALESCE(NULLIF(trim(h.title), ''), NULLIF(left(trim(h.description), 80), '')) FROM homefeed h
                 WHERE h."layerId" = m.id AND ${(0, visibility_sql_1.cardVisibleTo)('h', '$2::int')}
                 ORDER BY h."createdAt" ASC LIMIT 1)) AS topic,
              (SELECT h.id FROM homefeed h WHERE h."layerId" = m.id AND ${(0, visibility_sql_1.cardVisibleTo)('h', '$2::int')}
               ORDER BY h."createdAt" DESC LIMIT 1) AS "cardId",
              (SELECT count(*) FROM homefeed h WHERE h."layerId" = m.id)::int AS cards,
              (SELECT count(DISTINCT h."createdById") FROM homefeed h WHERE h."layerId" = m.id)::int AS people,
              (SELECT array_agg(DISTINCT h.phase::text) FROM homefeed h WHERE h."layerId" = m.id AND h.phase IS NOT NULL) AS phases,
              (SELECT max(h."createdAt") FROM homefeed h WHERE h."layerId" = m.id) AS "lastActivity"
       FROM mine m
       WHERE (m.member OR m.yours > 0)
         AND (m."isLocked" IS NOT TRUE OR m.member)
         AND NOT EXISTS (SELECT 1 FROM homefeed h WHERE h."layerId" = m.id AND h.phase::text = ANY($3::text[]))`, [orgId, me.id, REACHED]);
        const cutoff = Date.now() - QUIET_DAYS * 86_400_000;
        return rows
            .filter((r) => r.cardId != null && r.lastActivity && new Date(r.lastActivity).getTime() > cutoff)
            .map((r) => {
            const phases = r.phases ?? [];
            const furthest = ARC.filter((p) => phases.includes(p)).pop() ?? null;
            return {
                layerId: Number(r.layerId),
                cardId: Number(r.cardId),
                topic: r.topic ?? null,
                phase: furthest,
                cards: Number(r.cards),
                people: Number(r.people),
                yours: Number(r.yours),
                lastActivity: new Date(r.lastActivity).toISOString(),
            };
        })
            .sort((a, b) => Number(a.yours > 0) - Number(b.yours > 0) || b.lastActivity.localeCompare(a.lastActivity))
            .slice(0, MAX);
    }
};
exports.OpenSpacesService = OpenSpacesService;
exports.OpenSpacesService = OpenSpacesService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource])
], OpenSpacesService);
//# sourceMappingURL=open-spaces.service.js.map