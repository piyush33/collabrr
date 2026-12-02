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
exports.SearchService = void 0;
exports.prefixQuery = prefixQuery;
exports.cardNumber = cardNumber;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const homefeed_service_1 = require("./homefeed.service");
const search_sql_1 = require("./search.sql");
const HL = 'StartSel=«, StopSel=», MaxWords=26, MinWords=10, ShortWord=2, MaxFragments=2, FragmentDelimiter=" … "';
const MAX_Q = 200;
function prefixQuery(q) {
    const words = q
        .toLowerCase()
        .replace(/"[^"]*"/g, ' ')
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w && !w.startsWith('-'));
    if (!words.length)
        return '';
    return words
        .map((w, i) => (i === words.length - 1 ? `${w}:*` : w))
        .join(' & ');
}
function cardNumber(q) {
    const m = q.trim().match(/^(?:#|no\.?\s*|card\s*#?\s*)?(\d{1,9})$/i);
    return m ? Number(m[1]) : null;
}
let SearchService = class SearchService {
    constructor(db, homefeed) {
        this.db = db;
        this.homefeed = homefeed;
        this.log = new common_1.Logger('Search');
        this.trgm = false;
    }
    onModuleInit() {
        this.ready = this.setup();
    }
    async setup() {
        try {
            await this.db.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
            this.trgm = true;
        }
        catch (e) {
            this.log.warn(`pg_trgm unavailable, no typo matching: ${e.message}`);
        }
        for (const sql of (0, search_sql_1.SETUP)(this.trgm)) {
            try {
                await this.db.query(sql);
            }
            catch (e) {
                this.log.error(`search setup failed: ${e.message}`);
            }
        }
    }
    async search(orgId, username, rawQ, rawLimit) {
        await this.ready;
        const q = (rawQ ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_Q);
        const limit = Math.min(Math.max(Number(rawLimit) || 30, 1), 60);
        if (!q)
            return { q, people: [], card: null, spaces: [], cards: [], total: 0 };
        const pre = prefixQuery(q);
        const tsq = pre
            ? `(websearch_to_tsquery('english', :q) || to_tsquery('english', :pre))`
            : `websearch_to_tsquery('english', :q)`;
        const doc = (0, search_sql_1.cardDoc)('h');
        const params = {
            q,
            pre,
            hl: HL,
            userLike: `${q.replace(/^@/, '').replace(/[\\%_]/g, (m) => `\\${m}`)}%`,
        };
        const num = cardNumber(q);
        const [card, cards, total, spaces, people] = await Promise.all([
            num ? this.byNumber(orgId, username, num) : Promise.resolve(null),
            this.cards(orgId, username, doc, tsq, params, limit),
            this.count(orgId, username, doc, tsq, params, num),
            this.spaces(orgId, username, tsq, params),
            num ? Promise.resolve([]) : this.people(orgId, username, q, pre),
        ]);
        return {
            q,
            people,
            card,
            spaces,
            cards: cards.filter((c) => c.id !== card?.id),
            total,
        };
    }
    matchClause(doc, tsq) {
        return (`(${doc} @@ ${tsq}` +
            (this.trgm
                ? ` OR :q <% h.title OR (layer.topic IS NOT NULL AND :q <% layer.topic)`
                : '') +
            ` OR h.username ILIKE :userLike)`);
    }
    async cards(orgId, username, doc, tsq, params, limit) {
        const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
        const sim = (col) => this.trgm ? `word_similarity(:q, COALESCE(${col}, ''))` : '0';
        const score = `ts_rank_cd(${doc}, ${tsq}, 1)` +
            ` + 0.8 * ${sim('h.title')} + 0.4 * ${sim('layer.topic')}` +
            ` + CASE WHEN lower(h.title) = lower(:q) THEN 1 ELSE 0 END` +
            ` + CASE WHEN h.username ILIKE :userLike THEN 0.3 ELSE 0 END` +
            ` + 0.1 * exp(-extract(epoch FROM (now()::timestamp - "h"."createdAt")) / (86400 * 90))`;
        const rows = await qb
            .select('h.id', 'id')
            .addSelect('h.title', 'title')
            .addSelect('h.description', 'description')
            .addSelect('h.username', 'username')
            .addSelect('h.phase', 'phase')
            .addSelect('h.category', 'category')
            .addSelect('h.image', 'image')
            .addSelect('"h"."createdAt"', 'createdAt')
            .addSelect('"h"."editedAt"', 'editedAt')
            .addSelect('layer.id', 'layerId')
            .addSelect('layer.topic', 'topic')
            .addSelect(`to_tsvector('english', COALESCE(h.title, '')) @@ ${tsq}`, 'in_title')
            .addSelect(`to_tsvector('english', COALESCE(h.description, '')) @@ ${tsq}`, 'in_desc')
            .addSelect(`to_tsvector('english', COALESCE(h.text, '') || ' ' || collabrr_doc_extra(h.blocks)) @@ ${tsq}`, 'in_body')
            .addSelect(this.trgm
            ? `word_similarity(:q, COALESCE(h.title, '')) >= 0.6`
            : 'false', 'near_title')
            .addSelect(this.trgm
            ? `layer.topic IS NOT NULL AND (:q <% layer.topic OR to_tsvector('english', layer.topic) @@ ${tsq})`
            : 'false', 'in_space')
            .addSelect('h.username ILIKE :userLike', 'in_author')
            .addSelect(`ts_headline('english', left(COALESCE(h.description, '') || E'\\n' || COALESCE(h.text, '') || ' ' || collabrr_doc_extra(h.blocks), 6000), ${tsq}, :hl)`, 'snippet')
            .addSelect(score, 'score')
            .andWhere(this.matchClause(doc, tsq))
            .setParameters(params)
            .orderBy('score', 'DESC')
            .addOrderBy('h.id', 'DESC')
            .limit(limit)
            .getRawMany();
        return rows.map((r) => {
            const matched = [];
            if (r.in_title || r.near_title)
                matched.push('title');
            if (r.in_desc)
                matched.push('description');
            if (r.in_body)
                matched.push('body');
            if (r.in_space)
                matched.push('space');
            if (r.in_author)
                matched.push('author');
            if (!matched.length)
                matched.push('body');
            const snippet = typeof r.snippet === 'string' && r.snippet.includes('«')
                ? r.snippet.replace(/\s+/g, ' ').trim()
                : null;
            return {
                id: r.id,
                title: r.title,
                description: r.description,
                username: r.username,
                phase: r.phase,
                category: r.category,
                image: r.image,
                createdAt: r.createdAt,
                editedAt: r.editedAt,
                layerId: r.layerId,
                topic: r.topic,
                matched,
                snippet,
            };
        });
    }
    async count(orgId, username, doc, tsq, params, excludeId) {
        const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
        if (excludeId)
            qb.andWhere('h.id <> :excludeId', { excludeId });
        return qb
            .andWhere(this.matchClause(doc, tsq))
            .setParameters(params)
            .getCount();
    }
    async byNumber(orgId, username, id) {
        const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
        const c = await qb.andWhere('h.id = :cid', { cid: id }).getOne();
        if (!c)
            return null;
        return {
            id: c.id,
            title: c.title,
            description: c.description,
            username: c.username,
            phase: c.phase ?? null,
            category: c.category,
            image: c.image,
            createdAt: c.createdAt,
            editedAt: c.editedAt ?? null,
            layerId: c.layer?.id ?? null,
            topic: c.layer?.topic ?? null,
            matched: ['number'],
            snippet: null,
        };
    }
    async people(orgId, viewer, raw, pre) {
        const q = raw.replace(/^@/, '').trim();
        if (!q)
            return [];
        const esc = q.replace(/[\\%_]/g, (m) => `\\${m}`);
        const tsq = `(websearch_to_tsquery('english', $2) || COALESCE(to_tsquery('english', NULLIF($3, '')), ''::tsquery))`;
        const about = `to_tsvector('english', COALESCE(u.tagline, '') || ' ' || COALESCE(u.bio, '') || ' ' || COALESCE(u.location, ''))`;
        const sim = (col) => this.trgm ? `word_similarity($2, COALESCE(${col}, ''))` : '0';
        const near = (col) => this.trgm ? ` OR $2 <% COALESCE(${col}, '')` : '';
        const rows = await this.db.query(`SELECT u.username, u.name, u.tagline, u.image, u.location,
         (u.username ILIKE $4 OR u.username ILIKE $5 ${near('u.username')}) AS in_username,
         (u.name ILIKE $5 ${near('u.name')}) AS in_name,
         (${about} @@ ${tsq}) AS in_profile,
         ts_headline('english', COALESCE(u.bio, '') || ' ' || COALESCE(u.tagline, ''), ${tsq},
           'StartSel=«, StopSel=», MaxWords=20, MinWords=8, MaxFragments=1') AS snippet,
         (CASE WHEN lower(u.username) = lower($2) THEN 3 ELSE 0 END
          + CASE WHEN u.username ILIKE $4 THEN 1.5 ELSE 0 END
          + CASE WHEN u.name ILIKE $4 OR u.name ILIKE ('% ' || $4) THEN 1.2 ELSE 0 END
          + ${sim('u.name')} + ${sim('u.username')}
          + ts_rank_cd(${about}, ${tsq})) AS score
       FROM organization_member m
       JOIN profile_user u ON u.id = m."userId"
       WHERE m."organizationId" = $1 AND m."isActive"
         AND (NOT EXISTS (SELECT 1 FROM organization_member vm JOIN profile_user v ON v.id = vm."userId"
                          WHERE vm."organizationId" = $1 AND v.username = $6 AND vm.role = 'guest')
              OR EXISTS (SELECT 1 FROM layer_member a JOIN layer_member b ON b."layerId" = a."layerId"
                         JOIN profile_user v ON v.id = a."userId"
                         JOIN linked_card_layer l ON l.id = a."layerId" AND l."organizationId" = $1
                         WHERE v.username = $6 AND b."userId" = u.id AND a."isActive" AND b."isActive"))
         AND (u.username ILIKE $5 OR u.name ILIKE $5 ${near('u.name')} ${near('u.username')} OR ${about} @@ ${tsq})
       ORDER BY score DESC, u.username
       LIMIT 8`, [orgId, q, pre, `${esc}%`, `%${esc}%`, viewer]);
        return rows.map((r) => {
            const matched = [];
            if (r.in_username)
                matched.push('username');
            if (r.in_name)
                matched.push('name');
            if (r.in_profile)
                matched.push('profile');
            return {
                username: r.username,
                name: r.name,
                tagline: r.tagline,
                image: r.image,
                location: r.location,
                matched,
                snippet: r.in_profile &&
                    typeof r.snippet === 'string' &&
                    r.snippet.includes('«')
                    ? r.snippet.trim()
                    : null,
            };
        });
    }
    async spaces(orgId, username, tsq, params) {
        const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
        const layerDoc = `to_tsvector('english', COALESCE(layer.topic, '') || ' ' || COALESCE(layer.tagline, ''))`;
        const score = `MAX(ts_rank_cd(${layerDoc}, ${tsq}, 1))` +
            (this.trgm
                ? ` + MAX(word_similarity(:q, COALESCE(layer.topic, '')))`
                : '');
        const rows = await qb
            .select('layer.id', 'layerId')
            .addSelect('layer.topic', 'topic')
            .addSelect('layer.tagline', 'tagline')
            .addSelect('COUNT(*)', 'n')
            .addSelect('MAX(h.id)', 'openCardId')
            .addSelect('MAX("h"."createdAt")', 'lastActivity')
            .addSelect(score, 'score')
            .andWhere('layer.id IS NOT NULL AND layer.topic IS NOT NULL')
            .andWhere(`(${layerDoc} @@ ${tsq}` + (this.trgm ? ' OR :q <% layer.topic)' : ')'))
            .setParameters(params)
            .groupBy('layer.id')
            .addGroupBy('layer.topic')
            .addGroupBy('layer.tagline')
            .orderBy('score', 'DESC')
            .limit(6)
            .getRawMany();
        return rows.map((r) => ({
            layerId: r.layerId,
            topic: r.topic,
            tagline: r.tagline,
            cardCount: Number(r.n),
            openCardId: r.openCardId,
            lastActivity: r.lastActivity,
        }));
    }
};
exports.SearchService = SearchService;
exports.SearchService = SearchService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectDataSource)()),
    __metadata("design:paramtypes", [typeorm_2.DataSource,
        homefeed_service_1.HomefeedService])
], SearchService);
//# sourceMappingURL=search.service.js.map