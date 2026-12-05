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
exports.CategoriesService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const category_1 = require("../category");
const category_defaults_1 = require("./category-defaults");
const org_category_entity_1 = require("./org-category.entity");
const RANK = { owner: 3, admin: 2, member: 1, guest: 0 };
const titleCase = (slug) => slug
    .split('-')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
let CategoriesService = class CategoriesService {
    constructor(db, repo) {
        this.db = db;
        this.repo = repo;
        this.ready = new Set();
    }
    async me(orgId, username) {
        const [r] = await this.db.query(`SELECT u.id AS uid, m.role FROM profile_user u
       JOIN organization_member m ON m."userId" = u.id AND m."organizationId" = $1 AND m."isActive"
       WHERE u.username = $2`, [orgId, username]);
        if (!r)
            throw new common_1.ForbiddenException('You are not in this workspace');
        return { uid: Number(r.uid), role: r.role };
    }
    needAdmin(role, what) {
        if (RANK[role] < RANK.admin)
            throw new common_1.ForbiddenException(`Only owners and admins can ${what}`);
    }
    toDto(c) {
        return {
            id: c.slug,
            name: c.name,
            description: c.description ?? null,
            icon: c.icon,
            color: c.color,
            phaseModel: c.phaseModel,
            position: c.position,
            archived: c.archived,
            createdBy: c.creator ?? null,
        };
    }
    async rows(orgId) {
        const rows = await this.db.query(`SELECT c.*, u.username AS creator FROM org_category c
         LEFT JOIN profile_user u ON u.id = c."createdById"
         WHERE c."organizationId" = $1 ORDER BY c.position, c.id`, [orgId]);
        return rows;
    }
    async find(orgId, slug) {
        const [c] = (await this.rows(orgId)).filter((r) => r.slug === slug);
        if (!c)
            throw new common_1.NotFoundException('Category not found');
        return c;
    }
    async ensure(orgId) {
        if (this.ready.has(orgId))
            return;
        const [{ n }] = await this.db.query(`SELECT COUNT(*)::int AS n FROM org_category WHERE "organizationId" = $1`, [orgId]);
        if (!n) {
            let pos = 0;
            for (const d of category_defaults_1.DEFAULT_CATEGORIES)
                await this.insert(orgId, { ...d, position: pos++ }, null);
        }
        const used = await this.db.query(`SELECT category, COUNT(*) AS n FROM homefeed
       WHERE "organizationId" = $1 AND category IS NOT NULL AND btrim(category) <> ''
       GROUP BY category ORDER BY COUNT(*) DESC`, [orgId]);
        const have = new Set((await this.rows(orgId)).map((r) => r.slug));
        let pos = have.size;
        for (const u of used) {
            const slug = (0, category_1.normalizeCategory)(u.category);
            if (slug === 'uncategorized' || have.has(slug))
                continue;
            have.add(slug);
            const raw = u.category.trim();
            const name = /[A-Z\s]/.test(raw) ? raw.slice(0, 40) : titleCase(slug);
            await this.insert(orgId, {
                slug,
                name,
                icon: 'folder',
                color: 'slate',
                phaseModel: 'phases',
                position: pos++,
            }, null);
        }
        const spaces = await this.db.query(`SELECT l.id, h.category, COUNT(*) AS n
         FROM linked_card_layer l JOIN homefeed h ON h."layerId" = l.id
         WHERE l."organizationId" = $1 AND l.category IS NULL
         GROUP BY l.id, h.category`, [orgId]);
        const best = new Map();
        for (const s of spaces) {
            const slug = (0, category_1.normalizeCategory)(s.category);
            if (slug === 'uncategorized')
                continue;
            const cur = best.get(s.id);
            const n = Number(s.n) || 0;
            if (!cur || n > cur.n)
                best.set(s.id, { slug, n });
        }
        for (const [layerId, { slug }] of best)
            await this.setSpace(layerId, slug);
        this.ready.add(orgId);
    }
    async insert(orgId, c, uid) {
        await this.db.query(`INSERT INTO org_category ("organizationId", slug, name, description, icon, color, "phaseModel", position, archived, "createdById")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false, $9)
       ON CONFLICT ("organizationId", slug) DO NOTHING`, [
            orgId,
            c.slug,
            c.name,
            c.description ?? null,
            c.icon,
            c.color,
            c.phaseModel,
            c.position,
            uid,
        ]);
    }
    async setSpace(layerId, slug) {
        await this.db.query(`UPDATE linked_card_layer SET category = $2 WHERE id = $1`, [layerId, slug]);
        await this.db.query(`UPDATE homefeed SET category = $2 WHERE "layerId" = $1 AND category IS DISTINCT FROM $2`, [layerId, slug]);
        await this.db.query(`UPDATE profile_feed_item p SET category = $2 FROM homefeed h
       WHERE p."homefeedItemId" = h.id AND h."layerId" = $1 AND p.category IS DISTINCT FROM $2`, [layerId, slug]);
    }
    async list(orgId, opts = {}) {
        await this.ensure(orgId);
        return (await this.rows(orgId))
            .filter((r) => opts.includeArchived || !r.archived)
            .map((r) => this.toDto(r));
    }
    validLook(body) {
        const out = {};
        if ('name' in body) {
            const name = String(body.name ?? '')
                .trim()
                .replace(/\s+/g, ' ');
            if (!name || name.length > 40)
                throw new common_1.BadRequestException('Name must be 1 to 40 characters');
            out.name = name;
        }
        if ('description' in body) {
            const d = String(body.description ?? '').trim();
            if (d.length > 200)
                throw new common_1.BadRequestException('Description must be under 200 characters');
            out.description = d || null;
        }
        if ('icon' in body) {
            const icon = String(body.icon);
            if (!category_defaults_1.CATEGORY_ICONS.includes(icon))
                throw new common_1.BadRequestException('Unknown icon');
            out.icon = icon;
        }
        if ('color' in body) {
            const color = String(body.color);
            if (!category_defaults_1.CATEGORY_COLORS.includes(color))
                throw new common_1.BadRequestException('Unknown colour');
            out.color = color;
        }
        return out;
    }
    validPhaseModel(v) {
        if (v !== 'phases' && v !== 'roadmap')
            throw new common_1.BadRequestException('Phase model must be phases or roadmap');
        return v;
    }
    async create(orgId, actor, body) {
        await this.ensure(orgId);
        const me = await this.me(orgId, actor);
        if (RANK[me.role] < RANK.member)
            throw new common_1.ForbiddenException('Guests cannot add categories');
        const look = this.validLook({ icon: 'folder', color: 'slate', ...body });
        if (!look.name)
            throw new common_1.BadRequestException('Give the category a name');
        const slug = (0, category_1.normalizeCategory)(look.name);
        if (slug === 'uncategorized' || slug.length > 64)
            throw new common_1.BadRequestException('Choose a different name');
        const existing = (await this.rows(orgId)).find((r) => r.slug === slug);
        if (existing)
            throw new common_1.BadRequestException(existing.archived
                ? `"${existing.name}" already exists but is archived. Ask an admin to restore it.`
                : `"${existing.name}" already exists`);
        const [{ max }] = await this.db.query(`SELECT COALESCE(MAX(position), -1)::int AS max FROM org_category WHERE "organizationId" = $1`, [orgId]);
        await this.insert(orgId, {
            slug,
            name: look.name,
            description: look.description ?? null,
            icon: look.icon,
            color: look.color,
            phaseModel: 'phaseModel' in body
                ? this.validPhaseModel(body.phaseModel)
                : 'phases',
            position: Number(max) + 1,
        }, me.uid);
        return this.toDto({ ...(await this.find(orgId, slug)), creator: actor });
    }
    async update(orgId, actor, slug, body) {
        await this.ensure(orgId);
        const me = await this.me(orgId, actor);
        const c = await this.find(orgId, slug);
        const isAdmin = RANK[me.role] >= RANK.admin;
        const look = this.validLook(body);
        if (Object.keys(look).length && !isAdmin && c.createdById !== me.uid)
            throw new common_1.ForbiddenException('Only the person who added this category, or an admin, can change it');
        const sets = [];
        const args = [orgId, slug];
        const put = (col, v) => {
            args.push(v);
            sets.push(`"${col}" = $${args.length}`);
        };
        for (const [k, v] of Object.entries(look))
            put(k, v);
        if ('phaseModel' in body) {
            this.needAdmin(me.role, 'change how a category is staged');
            put('phaseModel', this.validPhaseModel(body.phaseModel));
        }
        if ('archived' in body) {
            this.needAdmin(me.role, 'archive categories');
            put('archived', !!body.archived);
        }
        if (sets.length)
            await this.db.query(`UPDATE org_category SET ${sets.join(', ')}, "updatedAt" = now()
         WHERE "organizationId" = $1 AND slug = $2`, args);
        const after = (await this.rows(orgId)).find((r) => r.slug === slug);
        return this.toDto(after);
    }
    async reorder(orgId, actor, slugs) {
        await this.ensure(orgId);
        const me = await this.me(orgId, actor);
        this.needAdmin(me.role, 'reorder categories');
        if (!Array.isArray(slugs))
            throw new common_1.BadRequestException('Send the slugs in order');
        const all = await this.rows(orgId);
        const order = [
            ...slugs.map(String).filter((s) => all.some((r) => r.slug === s)),
            ...all.map((r) => r.slug).filter((s) => !slugs.includes(s)),
        ];
        for (let i = 0; i < order.length; i++)
            await this.db.query(`UPDATE org_category SET position = $3 WHERE "organizationId" = $1 AND slug = $2`, [orgId, order[i], i]);
        return this.list(orgId, { includeArchived: true });
    }
    async merge(orgId, actor, from, into) {
        await this.ensure(orgId);
        const me = await this.me(orgId, actor);
        this.needAdmin(me.role, 'merge categories');
        if (from === into)
            throw new common_1.BadRequestException('Pick a different category');
        await this.find(orgId, from);
        const target = await this.find(orgId, into);
        if (target.archived)
            throw new common_1.BadRequestException('Restore that category before merging into it');
        const raws = await this.db.query(`SELECT DISTINCT category FROM homefeed WHERE "organizationId" = $1 AND category IS NOT NULL`, [orgId]);
        const spellings = raws
            .map((r) => r.category)
            .filter((c) => (0, category_1.normalizeCategory)(c) === from);
        await this.db.transaction(async (m) => {
            await m.query(`UPDATE linked_card_layer SET category = $3 WHERE "organizationId" = $1 AND category = $2`, [orgId, from, into]);
            if (spellings.length) {
                await m.query(`UPDATE homefeed SET category = $3 WHERE "organizationId" = $1 AND category = ANY($2)`, [orgId, spellings, into]);
                await m.query(`UPDATE profile_feed_item SET category = $3 WHERE "organizationId" = $1 AND category = ANY($2)`, [orgId, spellings, into]);
            }
            await m.query(`DELETE FROM org_category WHERE "organizationId" = $1 AND slug = $2`, [orgId, from]);
        });
        return this.list(orgId, { includeArchived: true });
    }
    async remove(orgId, actor, slug) {
        await this.ensure(orgId);
        const me = await this.me(orgId, actor);
        this.needAdmin(me.role, 'delete categories');
        await this.find(orgId, slug);
        const raws = await this.db.query(`SELECT DISTINCT category FROM homefeed WHERE "organizationId" = $1 AND category IS NOT NULL`, [orgId]);
        const [{ spaces }] = await this.db.query(`SELECT COUNT(*)::int AS spaces FROM linked_card_layer WHERE "organizationId" = $1 AND category = $2`, [orgId, slug]);
        if (spaces || raws.some((r) => (0, category_1.normalizeCategory)(r.category) === slug))
            throw new common_1.BadRequestException('This category has spaces or cards. Archive it, or merge it into another.');
        await this.db.query(`DELETE FROM org_category WHERE "organizationId" = $1 AND slug = $2`, [orgId, slug]);
        return { deleted: true };
    }
    async moveSpace(orgId, actor, layerId, slug) {
        await this.ensure(orgId);
        const [s] = await this.db.query(`SELECT l.id, l."createdById" AS creator, u.id AS uid, m.role,
         EXISTS (SELECT 1 FROM layer_member lm WHERE lm."layerId" = l.id AND lm."userId" = u.id AND lm."isActive") AS member
       FROM linked_card_layer l
       JOIN profile_user u ON u.username = $3
       JOIN organization_member m ON m."organizationId" = l."organizationId" AND m."userId" = u.id AND m."isActive"
       WHERE l.id = $2 AND l."organizationId" = $1`, [orgId, layerId, actor]);
        if (!s)
            throw new common_1.NotFoundException('Space not found');
        const ok = s.member || s.creator === s.uid || RANK[s.role] >= RANK.admin;
        if (!ok)
            throw new common_1.ForbiddenException('Only members of this space, or an admin, can move it');
        const target = await this.find(orgId, slug);
        if (target.archived)
            throw new common_1.BadRequestException('That category is archived');
        await this.setSpace(layerId, slug);
        return { layerId, category: this.toDto(target) };
    }
    async ofSpace(orgId, layerId) {
        await this.ensure(orgId);
        const [l] = await this.db.query(`SELECT category FROM linked_card_layer WHERE id = $1 AND "organizationId" = $2`, [layerId, orgId]);
        if (!l?.category)
            return null;
        const c = (await this.rows(orgId)).find((r) => r.slug === l.category);
        return c ? this.toDto(c) : null;
    }
    async forNewCard(orgId, actor, sent, layer) {
        await this.ensure(orgId);
        if (layer?.category)
            return layer.category;
        const slug = (0, category_1.normalizeCategory)(sent.category);
        if (slug === 'uncategorized')
            return null;
        const all = await this.rows(orgId);
        const hit = all.find((r) => r.slug === slug);
        if (hit?.archived)
            throw new common_1.BadRequestException(`"${hit.name}" is archived. Pick another category.`);
        if (!hit) {
            const me = await this.me(orgId, actor);
            if (RANK[me.role] < RANK.member)
                throw new common_1.BadRequestException('Pick one of the workspace categories');
            const typed = String(sent.categoryName ?? '').trim();
            const name = (typed || titleCase(slug)).slice(0, 40);
            const max = all.reduce((m, r) => Math.max(m, r.position), -1);
            await this.insert(orgId, {
                slug,
                name,
                icon: 'folder',
                color: 'slate',
                phaseModel: 'phases',
                position: max + 1,
            }, me.uid);
        }
        if (layer)
            await this.db.query(`UPDATE linked_card_layer SET category = $2 WHERE id = $1 AND category IS NULL`, [layer.id, slug]);
        return slug;
    }
};
exports.CategoriesService = CategoriesService;
exports.CategoriesService = CategoriesService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectDataSource)()),
    __param(1, (0, typeorm_1.InjectRepository)(org_category_entity_1.OrgCategory)),
    __metadata("design:paramtypes", [typeorm_2.DataSource,
        typeorm_2.Repository])
], CategoriesService);
//# sourceMappingURL=categories.service.js.map