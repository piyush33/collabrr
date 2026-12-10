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
exports.FeedService = void 0;
const space_topic_service_1 = require("./space-topic.service");
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const homefeed_entity_1 = require("./homefeed.entity");
const homefeed_service_1 = require("./homefeed.service");
const category_1 = require("./category");
const content_metadata_enum_1 = require("../common/enums/content-metadata.enum");
const typeorm_3 = require("typeorm");
const DEFAULT_PAGE = 30;
const MAX_PAGE = 100;
const PHASES = new Set(Object.values(content_metadata_enum_1.Phase));
const ROLES = new Set(Object.values(content_metadata_enum_1.RoleType));
const list = (s) => (s ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
const date = (s) => {
    if (!s)
        return undefined;
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? undefined : d;
};
let FeedService = class FeedService {
    constructor(homefeed, cards, topics) {
        this.homefeed = homefeed;
        this.cards = cards;
        this.topics = topics;
    }
    async rawCategories(orgId, id) {
        const rows = await this.cards
            .createQueryBuilder('h')
            .select('DISTINCT h.category', 'category')
            .where('h.organizationId = :orgId', { orgId })
            .getRawMany();
        return rows
            .map((r) => r.category)
            .filter((c) => (0, category_1.normalizeCategory)(c) === id);
    }
    async applyFilters(qb, orgId, f) {
        const category = (f.category ?? '').trim();
        if (category && category !== 'all') {
            const raws = await this.rawCategories(orgId, (0, category_1.normalizeCategory)(category));
            const named = raws.filter((r) => r != null);
            const withNull = raws.some((r) => r == null);
            if (!named.length && !withNull)
                return false;
            qb.andWhere(named.length && withNull
                ? '(h.category IN (:...cats) OR h.category IS NULL)'
                : named.length
                    ? 'h.category IN (:...cats)'
                    : 'h.category IS NULL', { cats: named });
        }
        const phases = list(f.phases).filter((p) => PHASES.has(p));
        if (phases.length)
            qb.andWhere('h.phase IN (:...phases)', { phases });
        const roles = list(f.roles).filter((r) => ROLES.has(r));
        if (roles.length)
            qb.andWhere('h."roleTypes" && ARRAY[:...roles]::role_type_enum[]', {
                roles,
            });
        const q = (f.q ?? '').trim().slice(0, 200);
        if (q) {
            const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
            qb.andWhere('(h.title ILIKE :like OR h.description ILIKE :like OR h.text ILIKE :like OR h.username ILIKE :like OR layer.topic ILIKE :like)', { like });
        }
        const from = date(f.from);
        if (from)
            qb.andWhere('h.createdAt >= :from', { from });
        const to = date(f.to);
        if (to)
            qb.andWhere('h.createdAt <= :to', { to });
        if (f.content === 'images')
            qb.andWhere("COALESCE(h.image, '') <> ''");
        else if (f.content === 'text')
            qb.andWhere("COALESCE(h.text, '') <> '' AND COALESCE(h.image, '') = ''");
        else if (f.content === 'links')
            qb.andWhere("COALESCE(h.weblink, '') <> ''");
        if (f.author)
            qb.andWhere('h.username = :author', { author: f.author });
        return true;
    }
    async page(orgId, username, f) {
        const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
        const limit = Math.min(Math.max(Number(f.limit) || DEFAULT_PAGE, 1), MAX_PAGE);
        if (!(await this.applyFilters(qb, orgId, f)))
            return { items: [], nextCursor: null, total: f.cursor ? null : 0 };
        const total = f.cursor ? null : await qb.clone().getCount();
        const cursor = Number(f.cursor);
        const hasCursor = Number.isInteger(cursor) && cursor > 0;
        if (f.sort === 'liked' || f.sort === 'discussed') {
            const score = f.sort === 'liked'
                ? '(SELECT count(*) FROM "like" lk WHERE lk."homefeedItemId" = h.id)'
                : `((SELECT count(*) FROM comment cm WHERE cm."homefeedItemId" = h.id)
              + (SELECT count(*) FROM reply rp JOIN comment cm ON cm.id = rp."commentId" WHERE cm."homefeedItemId" = h.id))`;
            const offset = hasCursor ? cursor : 0;
            const rows = await qb
                .addSelect(score, 'score')
                .orderBy('score', 'DESC')
                .addOrderBy('h.id', 'DESC')
                .offset(offset)
                .limit(limit + 1)
                .getMany();
            const items = rows.slice(0, limit);
            return {
                items,
                nextCursor: rows.length > limit ? offset + limit : null,
                total,
            };
        }
        const oldest = f.sort === 'oldest';
        if (hasCursor)
            qb.andWhere(oldest ? 'h.id > :cursor' : 'h.id < :cursor', { cursor });
        const rows = await qb
            .orderBy('h.id', oldest ? 'ASC' : 'DESC')
            .take(limit + 1)
            .getMany();
        const items = rows.slice(0, limit);
        return {
            items,
            nextCursor: rows.length > limit ? items[items.length - 1].id : null,
            total,
        };
    }
    async spaces(orgId, username, f) {
        const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
        if (!(await this.applyFilters(qb, orgId, f)))
            return { spaces: [] };
        const limit = Math.min(Math.max(Number(f.limit) || 24, 1), 60);
        const rows = await qb
            .clone()
            .select('layer.id', 'id')
            .addSelect('layer.topic', 'topic')
            .addSelect('layer.tagline', 'tagline')
            .addSelect('COUNT(*)', 'n')
            .addSelect('MIN(h.id)', 'first_id')
            .addSelect('MAX(h.id)', 'latest_id')
            .addSelect('MAX(h.createdAt)', 'last_at')
            .addSelect('(ARRAY_AGG(DISTINCT h.username))[1:5]', 'people')
            .andWhere('layer.id IS NOT NULL')
            .groupBy('layer.id')
            .orderBy('MAX(h.createdAt)', 'DESC')
            .limit(limit)
            .getRawMany();
        if (!rows.length)
            return { spaces: [] };
        const unnamed = rows.filter((r) => !r.topic).map((r) => Number(r.id));
        let topicsPending = 0;
        if (unnamed.length) {
            topicsPending = await this.topics.ensureTopics(unnamed);
            const named = await this.cards.manager.query(`SELECT id, topic, tagline FROM linked_card_layer WHERE id = ANY($1::int[])`, [unnamed]);
            const byLayer = new Map(named.map((n) => [Number(n.id), n]));
            for (const r of rows) {
                const n = byLayer.get(Number(r.id));
                if (n?.topic) {
                    r.topic = n.topic;
                    r.tagline = n.tagline;
                }
            }
        }
        const ids = [...new Set(rows.flatMap((r) => [r.first_id, r.latest_id]))];
        const cards = await this.cards.find({
            where: { id: (0, typeorm_3.In)(ids) },
            select: { id: true, title: true, image: true },
        });
        const byId = new Map(cards.map((c) => [c.id, c]));
        const phaseRows = await qb
            .clone()
            .select('layer.id', 'id')
            .addSelect('h.phase', 'phase')
            .addSelect('COUNT(*)', 'n')
            .andWhere('layer.id IN (:...layerIds)', {
            layerIds: rows.map((r) => r.id),
        })
            .andWhere('h.phase IS NOT NULL')
            .groupBy('layer.id')
            .addGroupBy('h.phase')
            .getRawMany();
        const phasesOf = new Map();
        for (const r of phaseRows) {
            const m = phasesOf.get(Number(r.id)) ?? {};
            m[r.phase] = Number(r.n) || 0;
            phasesOf.set(Number(r.id), m);
        }
        return {
            spaces: rows.map((r) => {
                const first = byId.get(r.first_id);
                return {
                    layerId: Number(r.id),
                    topic: r.topic || null,
                    tagline: r.tagline || null,
                    firstTitle: first?.title ?? null,
                    cardCount: Number(r.n) || 0,
                    openCardId: Number(r.latest_id),
                    lastActivity: r.last_at,
                    phases: phasesOf.get(Number(r.id)) ?? {},
                    people: r.people ?? [],
                };
            }),
            ...(topicsPending ? { topicsPending } : {}),
        };
    }
    async categoryStats(orgId, username) {
        const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
        const rows = await qb
            .select('h.category', 'category')
            .addSelect('COUNT(*)', 'n')
            .addSelect('array_agg(DISTINCT h."layerId")', 'layers')
            .groupBy('h.category')
            .getRawMany();
        const acc = new Map();
        for (const r of rows) {
            const id = (0, category_1.normalizeCategory)(r.category);
            const cur = acc.get(id) ?? { cards: 0, spaces: new Set() };
            cur.cards += Number(r.n) || 0;
            for (const l of r.layers ?? [])
                if (l != null)
                    cur.spaces.add(Number(l));
            acc.set(id, cur);
        }
        return new Map([...acc].map(([id, v]) => [
            id,
            { cards: v.cards, spaces: v.spaces.size },
        ]));
    }
    async categories(orgId, username) {
        const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
        const rows = await qb
            .select('h.category', 'category')
            .addSelect('COUNT(*)', 'n')
            .groupBy('h.category')
            .getRawMany();
        const byId = new Map();
        let total = 0;
        for (const r of rows) {
            const n = Number(r.n) || 0;
            total += n;
            const id = (0, category_1.normalizeCategory)(r.category);
            const cur = byId.get(id);
            if (cur)
                cur.count += n;
            else
                byId.set(id, {
                    id,
                    name: (r.category ?? '').trim() || 'Uncategorized',
                    count: n,
                });
        }
        return {
            total,
            categories: [...byId.values()].sort((a, b) => b.count - a.count),
        };
    }
    async lookup(orgId, username, f) {
        const pid = Number(f.profileItemId);
        if (Number.isInteger(pid) && pid > 0) {
            const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
            const hit = await qb
                .andWhere('h.profileFeedItemId = :pid', { pid })
                .getOne();
            if (hit)
                return { id: hit.id, layerId: hit.layer?.id ?? null };
        }
        if (f.title != null && f.author) {
            const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
            qb.andWhere('h.title IS NOT DISTINCT FROM :title', { title: f.title })
                .andWhere('h.username = :author', { author: f.author })
                .andWhere('h.description IS NOT DISTINCT FROM :description', {
                description: f.description ?? null,
            });
            const hit = await qb.orderBy('h.id', 'DESC').getOne();
            if (hit)
                return { id: hit.id, layerId: hit.layer?.id ?? null };
        }
        throw new common_1.NotFoundException('Card not found or not accessible');
    }
};
exports.FeedService = FeedService;
exports.FeedService = FeedService = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, typeorm_1.InjectRepository)(homefeed_entity_1.Homefeed)),
    __metadata("design:paramtypes", [homefeed_service_1.HomefeedService,
        typeorm_2.Repository,
        space_topic_service_1.SpaceTopicService])
], FeedService);
//# sourceMappingURL=feed.service.js.map