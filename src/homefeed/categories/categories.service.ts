// Workspace categories: the list each workspace keeps (seeded with the
// defaults), the rules for who may change it, and the category a space and
// its cards carry. Cards and spaces store the category slug; a space's cards
// always share the space's category, so a space shows in one place.
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { normalizeCategory } from '../category';
import {
  CATEGORY_COLORS,
  CATEGORY_ICONS,
  DEFAULT_CATEGORIES,
} from './category-defaults';
import { OrgCategory, type PhaseModel } from './org-category.entity';

type Role = 'owner' | 'admin' | 'member' | 'guest';
const RANK: Record<Role, number> = { owner: 3, admin: 2, member: 1, guest: 0 };

export type CategoryDto = {
  id: string;
  name: string;
  description: string | null;
  icon: string;
  color: string;
  phaseModel: PhaseModel;
  position: number;
  archived: boolean;
  createdBy: string | null;
};

const titleCase = (slug: string) =>
  slug
    .split('-')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');

@Injectable()
export class CategoriesService {
  /** Workspaces whose categories and spaces were set up in this process. */
  private readonly ready = new Set<number>();

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @InjectRepository(OrgCategory)
    private readonly repo: Repository<OrgCategory>,
  ) {}

  // ---------- access ----------

  private async me(orgId: number, username: string) {
    const [r] = await this.db.query(
      `SELECT u.id AS uid, m.role FROM profile_user u
       JOIN organization_member m ON m."userId" = u.id AND m."organizationId" = $1 AND m."isActive"
       WHERE u.username = $2`,
      [orgId, username],
    );
    if (!r) throw new ForbiddenException('You are not in this workspace');
    return { uid: Number(r.uid), role: r.role as Role };
  }

  private needAdmin(role: Role, what: string) {
    if (RANK[role] < RANK.admin)
      throw new ForbiddenException(`Only owners and admins can ${what}`);
  }

  private toDto(c: OrgCategory & { creator?: string | null }): CategoryDto {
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

  private async rows(orgId: number) {
    const rows: (OrgCategory & {
      creator: string | null;
      createdById: number | null;
    })[] = await this.db.query(
      `SELECT c.*, u.username AS creator FROM org_category c
         LEFT JOIN profile_user u ON u.id = c."createdById"
         WHERE c."organizationId" = $1 ORDER BY c.position, c.id`,
      [orgId],
    );
    return rows;
  }

  private async find(orgId: number, slug: string) {
    const [c] = (await this.rows(orgId)).filter((r) => r.slug === slug);
    if (!c) throw new NotFoundException('Category not found');
    return c;
  }

  // ---------- setup ----------

  /**
   * First use in a workspace: add the default categories, add a category for
   * every one its cards already use, and give each space the category most of
   * its cards have (its cards then all take it). Safe to run again.
   */
  async ensure(orgId: number) {
    if (this.ready.has(orgId)) return;
    const [{ n }] = await this.db.query(
      `SELECT COUNT(*)::int AS n FROM org_category WHERE "organizationId" = $1`,
      [orgId],
    );
    if (!n) {
      let pos = 0;
      for (const d of DEFAULT_CATEGORIES)
        await this.insert(orgId, { ...d, position: pos++ }, null);
    }

    // Categories cards already use (free text until now).
    const used: { category: string; n: string }[] = await this.db.query(
      `SELECT category, COUNT(*) AS n FROM homefeed
       WHERE "organizationId" = $1 AND category IS NOT NULL AND btrim(category) <> ''
       GROUP BY category ORDER BY COUNT(*) DESC`,
      [orgId],
    );
    const have = new Set((await this.rows(orgId)).map((r) => r.slug));
    let pos = have.size;
    for (const u of used) {
      const slug = normalizeCategory(u.category);
      if (slug === 'uncategorized' || have.has(slug)) continue;
      have.add(slug);
      const raw = u.category.trim();
      // Keep a name someone typed ("Q3 OKRs"); a stored slug becomes Title Case.
      const name = /[A-Z\s]/.test(raw) ? raw.slice(0, 40) : titleCase(slug);
      await this.insert(
        orgId,
        {
          slug,
          name,
          icon: 'folder',
          color: 'slate',
          phaseModel: 'phases',
          position: pos++,
        },
        null,
      );
    }

    // Spaces without a category: the one most of their cards have.
    const spaces: { id: number; category: string | null; n: string }[] =
      await this.db.query(
        `SELECT l.id, h.category, COUNT(*) AS n
         FROM linked_card_layer l JOIN homefeed h ON h."layerId" = l.id
         WHERE l."organizationId" = $1 AND l.category IS NULL
         GROUP BY l.id, h.category`,
        [orgId],
      );
    const best = new Map<number, { slug: string; n: number }>();
    for (const s of spaces) {
      const slug = normalizeCategory(s.category);
      if (slug === 'uncategorized') continue;
      const cur = best.get(s.id);
      const n = Number(s.n) || 0;
      if (!cur || n > cur.n) best.set(s.id, { slug, n });
    }
    for (const [layerId, { slug }] of best) await this.setSpace(layerId, slug);

    this.ready.add(orgId);
  }

  private async insert(
    orgId: number,
    c: {
      slug: string;
      name: string;
      description?: string | null;
      icon: string;
      color: string;
      phaseModel: PhaseModel;
      position: number;
    },
    uid: number | null,
  ) {
    await this.db.query(
      `INSERT INTO org_category ("organizationId", slug, name, description, icon, color, "phaseModel", position, archived, "createdById")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false, $9)
       ON CONFLICT ("organizationId", slug) DO NOTHING`,
      [
        orgId,
        c.slug,
        c.name,
        c.description ?? null,
        c.icon,
        c.color,
        c.phaseModel,
        c.position,
        uid,
      ],
    );
  }

  /** A space and all its cards (and their profile copies) take this category. */
  private async setSpace(layerId: number, slug: string | null) {
    await this.db.query(
      `UPDATE linked_card_layer SET category = $2 WHERE id = $1`,
      [layerId, slug],
    );
    await this.db.query(
      `UPDATE homefeed SET category = $2 WHERE "layerId" = $1 AND category IS DISTINCT FROM $2`,
      [layerId, slug],
    );
    await this.db.query(
      `UPDATE profile_feed_item p SET category = $2 FROM homefeed h
       WHERE p."homefeedItemId" = h.id AND h."layerId" = $1 AND p.category IS DISTINCT FROM $2`,
      [layerId, slug],
    );
  }

  // ---------- reading ----------

  async list(orgId: number, opts: { includeArchived?: boolean } = {}) {
    await this.ensure(orgId);
    return (await this.rows(orgId))
      .filter((r) => opts.includeArchived || !r.archived)
      .map((r) => this.toDto(r));
  }

  // ---------- changes ----------

  private validLook(body: Record<string, unknown>) {
    const out: Partial<{
      name: string;
      description: string | null;
      icon: string;
      color: string;
    }> = {};
    if ('name' in body) {
      const name = String(body.name ?? '')
        .trim()
        .replace(/\s+/g, ' ');
      if (!name || name.length > 40)
        throw new BadRequestException('Name must be 1 to 40 characters');
      out.name = name;
    }
    if ('description' in body) {
      const d = String(body.description ?? '').trim();
      if (d.length > 200)
        throw new BadRequestException(
          'Description must be under 200 characters',
        );
      out.description = d || null;
    }
    if ('icon' in body) {
      const icon = String(body.icon);
      if (!(CATEGORY_ICONS as readonly string[]).includes(icon))
        throw new BadRequestException('Unknown icon');
      out.icon = icon;
    }
    if ('color' in body) {
      const color = String(body.color);
      if (!(CATEGORY_COLORS as readonly string[]).includes(color))
        throw new BadRequestException('Unknown colour');
      out.color = color;
    }
    return out;
  }

  private validPhaseModel(v: unknown): PhaseModel {
    if (v !== 'phases' && v !== 'roadmap')
      throw new BadRequestException('Phase model must be phases or roadmap');
    return v;
  }

  /** Any member (not a guest) can add a category. */
  async create(orgId: number, actor: string, body: Record<string, unknown>) {
    await this.ensure(orgId);
    const me = await this.me(orgId, actor);
    if (RANK[me.role] < RANK.member)
      throw new ForbiddenException('Guests cannot add categories');
    const look = this.validLook({ icon: 'folder', color: 'slate', ...body });
    if (!look.name) throw new BadRequestException('Give the category a name');
    const slug = normalizeCategory(look.name);
    if (slug === 'uncategorized' || slug.length > 64)
      throw new BadRequestException('Choose a different name');
    const existing = (await this.rows(orgId)).find((r) => r.slug === slug);
    if (existing)
      throw new BadRequestException(
        existing.archived
          ? `"${existing.name}" already exists but is archived. Ask an admin to restore it.`
          : `"${existing.name}" already exists`,
      );
    const [{ max }] = await this.db.query(
      `SELECT COALESCE(MAX(position), -1)::int AS max FROM org_category WHERE "organizationId" = $1`,
      [orgId],
    );
    await this.insert(
      orgId,
      {
        slug,
        name: look.name,
        description: look.description ?? null,
        icon: look.icon!,
        color: look.color!,
        phaseModel:
          'phaseModel' in body
            ? this.validPhaseModel(body.phaseModel)
            : 'phases',
        position: Number(max) + 1,
      },
      me.uid,
    );
    return this.toDto({ ...(await this.find(orgId, slug)), creator: actor });
  }

  /**
   * Name, description, icon, colour: the person who added it, or an admin.
   * Phase model and archiving: owners and admins.
   */
  async update(
    orgId: number,
    actor: string,
    slug: string,
    body: Record<string, unknown>,
  ) {
    await this.ensure(orgId);
    const me = await this.me(orgId, actor);
    const c = await this.find(orgId, slug);
    const isAdmin = RANK[me.role] >= RANK.admin;
    const look = this.validLook(body);
    if (Object.keys(look).length && !isAdmin && c.createdById !== me.uid)
      throw new ForbiddenException(
        'Only the person who added this category, or an admin, can change it',
      );
    const sets: string[] = [];
    const args: unknown[] = [orgId, slug];
    const put = (col: string, v: unknown) => {
      args.push(v);
      sets.push(`"${col}" = $${args.length}`);
    };
    for (const [k, v] of Object.entries(look)) put(k, v);
    if ('phaseModel' in body) {
      this.needAdmin(me.role, 'change how a category is staged');
      put('phaseModel', this.validPhaseModel(body.phaseModel));
    }
    if ('archived' in body) {
      this.needAdmin(me.role, 'archive categories');
      put('archived', !!body.archived);
    }
    if (sets.length)
      await this.db.query(
        `UPDATE org_category SET ${sets.join(', ')}, "updatedAt" = now()
         WHERE "organizationId" = $1 AND slug = $2`,
        args,
      );
    const after = (await this.rows(orgId)).find((r) => r.slug === slug)!;
    return this.toDto(after);
  }

  /** New order for the list (slugs, first to last). Owners and admins. */
  async reorder(orgId: number, actor: string, slugs: unknown) {
    await this.ensure(orgId);
    const me = await this.me(orgId, actor);
    this.needAdmin(me.role, 'reorder categories');
    if (!Array.isArray(slugs))
      throw new BadRequestException('Send the slugs in order');
    const all = await this.rows(orgId);
    const order = [
      ...slugs.map(String).filter((s) => all.some((r) => r.slug === s)),
      ...all.map((r) => r.slug).filter((s) => !slugs.includes(s)),
    ];
    for (let i = 0; i < order.length; i++)
      await this.db.query(
        `UPDATE org_category SET position = $3 WHERE "organizationId" = $1 AND slug = $2`,
        [orgId, order[i], i],
      );
    return this.list(orgId, { includeArchived: true });
  }

  /**
   * Fold one category into another: its spaces and cards move, and it goes.
   * Owners and admins.
   */
  async merge(orgId: number, actor: string, from: string, into: string) {
    await this.ensure(orgId);
    const me = await this.me(orgId, actor);
    this.needAdmin(me.role, 'merge categories');
    if (from === into)
      throw new BadRequestException('Pick a different category');
    await this.find(orgId, from);
    const target = await this.find(orgId, into);
    if (target.archived)
      throw new BadRequestException(
        'Restore that category before merging into it',
      );
    // Cards store free text from before: match every spelling of `from`.
    const raws: { category: string }[] = await this.db.query(
      `SELECT DISTINCT category FROM homefeed WHERE "organizationId" = $1 AND category IS NOT NULL`,
      [orgId],
    );
    const spellings = raws
      .map((r) => r.category)
      .filter((c) => normalizeCategory(c) === from);
    await this.db.transaction(async (m) => {
      await m.query(
        `UPDATE linked_card_layer SET category = $3 WHERE "organizationId" = $1 AND category = $2`,
        [orgId, from, into],
      );
      if (spellings.length) {
        await m.query(
          `UPDATE homefeed SET category = $3 WHERE "organizationId" = $1 AND category = ANY($2)`,
          [orgId, spellings, into],
        );
        await m.query(
          `UPDATE profile_feed_item SET category = $3 WHERE "organizationId" = $1 AND category = ANY($2)`,
          [orgId, spellings, into],
        );
      }
      await m.query(
        `DELETE FROM org_category WHERE "organizationId" = $1 AND slug = $2`,
        [orgId, from],
      );
    });
    return this.list(orgId, { includeArchived: true });
  }

  /** Remove a category nothing uses. Owners and admins; otherwise archive it. */
  async remove(orgId: number, actor: string, slug: string) {
    await this.ensure(orgId);
    const me = await this.me(orgId, actor);
    this.needAdmin(me.role, 'delete categories');
    await this.find(orgId, slug);
    const raws: { category: string }[] = await this.db.query(
      `SELECT DISTINCT category FROM homefeed WHERE "organizationId" = $1 AND category IS NOT NULL`,
      [orgId],
    );
    const [{ spaces }] = await this.db.query(
      `SELECT COUNT(*)::int AS spaces FROM linked_card_layer WHERE "organizationId" = $1 AND category = $2`,
      [orgId, slug],
    );
    if (spaces || raws.some((r) => normalizeCategory(r.category) === slug))
      throw new BadRequestException(
        'This category has spaces or cards. Archive it, or merge it into another.',
      );
    await this.db.query(
      `DELETE FROM org_category WHERE "organizationId" = $1 AND slug = $2`,
      [orgId, slug],
    );
    return { deleted: true };
  }

  /**
   * Move a space (and all its cards) to another category. Members of the
   * space, its creator, and workspace admins.
   */
  async moveSpace(orgId: number, actor: string, layerId: number, slug: string) {
    await this.ensure(orgId);
    const [s] = await this.db.query(
      `SELECT l.id, l."createdById" AS creator, u.id AS uid, m.role,
         EXISTS (SELECT 1 FROM layer_member lm WHERE lm."layerId" = l.id AND lm."userId" = u.id AND lm."isActive") AS member
       FROM linked_card_layer l
       JOIN profile_user u ON u.username = $3
       JOIN organization_member m ON m."organizationId" = l."organizationId" AND m."userId" = u.id AND m."isActive"
       WHERE l.id = $2 AND l."organizationId" = $1`,
      [orgId, layerId, actor],
    );
    if (!s) throw new NotFoundException('Space not found');
    const ok =
      s.member || s.creator === s.uid || RANK[s.role as Role] >= RANK.admin;
    if (!ok)
      throw new ForbiddenException(
        'Only members of this space, or an admin, can move it',
      );
    const target = await this.find(orgId, slug);
    if (target.archived)
      throw new BadRequestException('That category is archived');
    await this.setSpace(layerId, slug);
    return { layerId, category: this.toDto(target) };
  }

  /** The category a space shows under, with its details. */
  async ofSpace(orgId: number, layerId: number) {
    await this.ensure(orgId);
    const [l] = await this.db.query(
      `SELECT category FROM linked_card_layer WHERE id = $1 AND "organizationId" = $2`,
      [layerId, orgId],
    );
    if (!l?.category) return null;
    const c = (await this.rows(orgId)).find((r) => r.slug === l.category);
    return c ? this.toDto(c) : null;
  }

  // ---------- new cards ----------

  /**
   * The category a new card gets. A card in a space that has a category takes
   * it (whatever was sent). Otherwise the sent category: an existing one, or a
   * new one added on the fly by a member (older clients kept custom categories
   * in the browser). The space takes it if it had none.
   */
  async forNewCard(
    orgId: number,
    actor: string,
    sent: { category?: string | null; categoryName?: string | null },
    layer?: { id: number; category?: string | null } | null,
  ): Promise<string | null> {
    await this.ensure(orgId);
    if (layer?.category) return layer.category;
    const slug = normalizeCategory(sent.category);
    if (slug === 'uncategorized') return null;
    const all = await this.rows(orgId);
    const hit = all.find((r) => r.slug === slug);
    if (hit?.archived)
      throw new BadRequestException(
        `"${hit.name}" is archived. Pick another category.`,
      );
    if (!hit) {
      const me = await this.me(orgId, actor);
      if (RANK[me.role] < RANK.member)
        throw new BadRequestException('Pick one of the workspace categories');
      const typed = String(sent.categoryName ?? '').trim();
      const name = (typed || titleCase(slug)).slice(0, 40);
      const max = all.reduce((m, r) => Math.max(m, r.position), -1);
      await this.insert(
        orgId,
        {
          slug,
          name,
          icon: 'folder',
          color: 'slate',
          phaseModel: 'phases',
          position: max + 1,
        },
        me.uid,
      );
    }
    if (layer)
      await this.db.query(
        `UPDATE linked_card_layer SET category = $2 WHERE id = $1 AND category IS NULL`,
        [layer.id, slug],
      );
    return slug;
  }
}
