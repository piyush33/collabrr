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
const REF = `(?:^|[^A-Za-z0-9_/])@([0-9]{1,9})(?![0-9A-Za-z_])`;
let ContributionService = class ContributionService {
    constructor(db) {
        this.db = db;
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
        const cards = await this.db.query(`SELECT h.id, h.title, h."roleTypes"::text[] AS roles, h.phase::text AS phase,
              h."layerId", COALESCE(l.topic, l.title) AS space
       FROM homefeed h LEFT JOIN linked_card_layer l ON l.id = h."layerId"
       WHERE h."organizationId" = $1 AND h."createdById" = $2 AND ${(0, visibility_sql_1.cardVisibleTo)('h', '$3::int')}`, [orgId, them.id, me.id]);
        const [edges, decisions, weeks] = await Promise.all([
            cards.length ? this.citations(orgId, me.id) : Promise.resolve([]),
            this.decisions([...new Set(cards.map((c) => c.layerId).filter((x) => x != null))]),
            this.activity(orgId, them, me.id),
        ]);
        return {
            persona: (0, contribution_1.persona)(cards),
            velocity: (0, contribution_1.velocity)(weeks),
            ripples: (0, contribution_1.ripples)(cards, them.id, edges, decisions),
        };
    }
    async citations(orgId, viewerId) {
        const rows = await this.db.query(`SELECT DISTINCT c.id AS "fromId", c."createdById" AS "fromUser",
              c."roleTypes"::text[] AS "fromRoles", c.phase::text AS "fromPhase",
              (m[1])::int AS "toId"
       FROM homefeed c
       CROSS JOIN LATERAL regexp_matches(
         concat_ws(' ', c.title, c.description, c.text, c.blocks::text), $3, 'g') AS m
       WHERE c."organizationId" = $1 AND ${(0, visibility_sql_1.cardVisibleTo)('c', '$2::int')}`, [orgId, viewerId, REF]);
        return rows.map((r) => ({ ...r, fromId: Number(r.fromId), fromUser: Number(r.fromUser), toId: Number(r.toId) }));
    }
    async decisions(layerIds) {
        if (!layerIds.length)
            return [];
        return this.db.query(`SELECT d."layerId", d."pointId", d.position, r.points
       FROM converge_decision d JOIN converge_reading r ON r."layerId" = d."layerId"
       WHERE d."layerId" = ANY($1::int[])`, [layerIds]);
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
    __metadata("design:paramtypes", [typeorm_1.DataSource])
], ContributionService);
//# sourceMappingURL=contribution.service.js.map