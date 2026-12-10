// src/homefeed/feed.service.ts
import { SpaceTopicService } from './space-topic.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { Homefeed } from './homefeed.entity';
import { HomefeedService } from './homefeed.service';
import { normalizeCategory } from './category';
import { Phase, RoleType } from 'src/common/enums/content-metadata.enum';
import { In } from 'typeorm';

const DEFAULT_PAGE = 30;
const MAX_PAGE = 100;
const PHASES = new Set<string>(Object.values(Phase));
const ROLES = new Set<string>(Object.values(RoleType));

/** Query string of GET /homefeed/feed (all optional). */
export type FeedQuery = {
  cursor?: string; // id of the last card already shown
  limit?: string;
  category?: string; // normalised category id; "all" = no filter
  phases?: string; // comma-separated phase ids (any of)
  roles?: string; // comma-separated role ids (any of)
  q?: string; // text search in title / description / text / author
  from?: string; // ISO date-time, inclusive
  to?: string; // ISO date-time, inclusive
  content?: string; // images | text | links
  author?: string; // username
  // recent (default) | oldest | liked | discussed. For liked/discussed the
  // cursor is how many cards were already shown.
  sort?: string;
};

export type SpaceInfo = {
  layerId: number;
  /** What the space is about (from its AI summary); null until it has one. */
  topic: string | null;
  tagline: string | null;
  /** Title of the space's first visible card, a fallback name. */
  firstTitle: string | null;
  cardCount: number;
  /** A card to open the space with (its newest visible card). */
  openCardId: number;
  lastActivity: Date;
  /** Visible cards per phase id. */
  phases: Record<string, number>;
  /** Up to five contributors. */
  people: string[];
};

export type FeedPage = {
  items: Homefeed[];
  /** Pass back as `cursor` for the next page; null when there is no more. */
  nextCursor: number | null;
  /** Cards matching the filters (first page only, else null). */
  total: number | null;
};

const list = (s?: string) =>
  (s ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

const date = (s?: string) => {
  if (!s) return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

/**
 * Paged, filtered card feed for Explore and Home. Filtering happens in the
 * database so every card is reachable, however large the org gets; pages
 * are keyed by card id (newest first), so new cards never shift a page.
 */
@Injectable()
export class FeedService {
  constructor(
    private readonly homefeed: HomefeedService,
    @InjectRepository(Homefeed)
    private readonly cards: Repository<Homefeed>,
    private readonly topics: SpaceTopicService,
  ) {}

  /** Raw category values in the org that normalise to `id`. */
  private async rawCategories(orgId: number, id: string) {
    const rows: { category: string | null }[] = await this.cards
      .createQueryBuilder('h')
      .select('DISTINCT h.category', 'category')
      .where('h.organizationId = :orgId', { orgId })
      .getRawMany();
    return rows
      .map((r) => r.category)
      .filter((c) => normalizeCategory(c) === id);
  }

  /**
   * Narrow a visible-cards query to the feed filters. Returns false when the
   * filters can't match anything (an unknown category).
   */
  private async applyFilters(
    qb: SelectQueryBuilder<Homefeed>,
    orgId: number,
    f: FeedQuery,
  ): Promise<boolean> {
    const category = (f.category ?? '').trim();
    if (category && category !== 'all') {
      const raws = await this.rawCategories(orgId, normalizeCategory(category));
      const named = raws.filter((r): r is string => r != null);
      const withNull = raws.some((r) => r == null);
      if (!named.length && !withNull) return false;
      qb.andWhere(
        named.length && withNull
          ? '(h.category IN (:...cats) OR h.category IS NULL)'
          : named.length
            ? 'h.category IN (:...cats)'
            : 'h.category IS NULL',
        { cats: named },
      );
    }

    const phases = list(f.phases).filter((p) => PHASES.has(p));
    if (phases.length) qb.andWhere('h.phase IN (:...phases)', { phases });

    const roles = list(f.roles).filter((r) => ROLES.has(r));
    if (roles.length)
      qb.andWhere('h."roleTypes" && ARRAY[:...roles]::role_type_enum[]', {
        roles,
      });

    const q = (f.q ?? '').trim().slice(0, 200);
    if (q) {
      const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
      qb.andWhere(
        '(h.title ILIKE :like OR h.description ILIKE :like OR h.text ILIKE :like OR h.username ILIKE :like OR layer.topic ILIKE :like)',
        { like },
      );
    }

    const from = date(f.from);
    if (from) qb.andWhere('h.createdAt >= :from', { from });
    const to = date(f.to);
    if (to) qb.andWhere('h.createdAt <= :to', { to });

    if (f.content === 'images') qb.andWhere("COALESCE(h.image, '') <> ''");
    else if (f.content === 'text')
      qb.andWhere("COALESCE(h.text, '') <> '' AND COALESCE(h.image, '') = ''");
    else if (f.content === 'links')
      qb.andWhere("COALESCE(h.weblink, '') <> ''");

    if (f.author) qb.andWhere('h.username = :author', { author: f.author });
    return true;
  }

  async page(orgId: number, username: string, f: FeedQuery): Promise<FeedPage> {
    const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
    const limit = Math.min(
      Math.max(Number(f.limit) || DEFAULT_PAGE, 1),
      MAX_PAGE,
    );
    if (!(await this.applyFilters(qb, orgId, f)))
      return { items: [], nextCursor: null, total: f.cursor ? null : 0 };

    const total = f.cursor ? null : await qb.clone().getCount();
    const cursor = Number(f.cursor);
    const hasCursor = Number.isInteger(cursor) && cursor > 0;

    if (f.sort === 'liked' || f.sort === 'discussed') {
      // Ranked: offset paging (cursor = cards already shown), ties newest first.
      const score =
        f.sort === 'liked'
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

  /**
   * The spaces behind the cards a user can see, under the same filters as
   * the feed: each with its topic, how far along it is and who's in it, so
   * Explore can show what each space is about. Counts only cover cards the
   * user can see. Busiest-recent first.
   */
  async spaces(
    orgId: number,
    username: string,
    f: FeedQuery,
  ): Promise<{ spaces: SpaceInfo[]; topicsPending?: number }> {
    const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
    if (!(await this.applyFilters(qb, orgId, f))) return { spaces: [] };
    const limit = Math.min(Math.max(Number(f.limit) || 24, 1), 60);

    const rows: {
      id: number;
      topic: string | null;
      tagline: string | null;
      n: string;
      first_id: number;
      latest_id: number;
      last_at: Date;
      people: string[] | null;
    }[] = await qb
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
    if (!rows.length) return { spaces: [] };

    // Spaces without a topic are named now, so the list opens with names
    // (the timed sweep is only the fallback). Any still being named after a
    // short wait carry on in the background; the client asks again later.
    const unnamed = rows.filter((r) => !r.topic).map((r) => Number(r.id));
    let topicsPending = 0;
    if (unnamed.length) {
      topicsPending = await this.topics.ensureTopics(unnamed);
      const named: { id: number; topic: string | null; tagline: string | null }[] = await this.cards.manager.query(
        `SELECT id, topic, tagline FROM linked_card_layer WHERE id = ANY($1::int[])`,
        [unnamed],
      );
      const byLayer = new Map(named.map((n) => [Number(n.id), n]));
      for (const r of rows) {
        const n = byLayer.get(Number(r.id));
        if (n?.topic) {
          r.topic = n.topic;
          r.tagline = n.tagline;
        }
      }
    }

    // Titles of each space's first and latest visible card, for spaces that
    // don't have a topic yet and for opening the space.
    const ids = [...new Set(rows.flatMap((r) => [r.first_id, r.latest_id]))];
    const cards = await this.cards.find({
      where: { id: In(ids) },
      select: { id: true, title: true, image: true },
    });
    const byId = new Map(cards.map((c) => [c.id, c]));

    const phaseRows: { id: number; phase: string; n: string }[] = await qb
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
    const phasesOf = new Map<number, Record<string, number>>();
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

  /** Cards and spaces per category, over what the user can see. */
  async categoryStats(orgId: number, username: string) {
    const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
    const rows: {
      category: string | null;
      n: string;
      layers: number[] | null;
    }[] = await qb
      .select('h.category', 'category')
      .addSelect('COUNT(*)', 'n')
      .addSelect('array_agg(DISTINCT h."layerId")', 'layers')
      .groupBy('h.category')
      .getRawMany();
    const acc = new Map<string, { cards: number; spaces: Set<number> }>();
    for (const r of rows) {
      const id = normalizeCategory(r.category);
      const cur = acc.get(id) ?? { cards: 0, spaces: new Set<number>() };
      cur.cards += Number(r.n) || 0;
      for (const l of r.layers ?? []) if (l != null) cur.spaces.add(Number(l));
      acc.set(id, cur);
    }
    return new Map(
      [...acc].map(([id, v]) => [
        id,
        { cards: v.cards, spaces: v.spaces.size },
      ]),
    );
  }

  /** Card counts per normalised category, over what the user can see. */
  async categories(orgId: number, username: string) {
    const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
    const rows: { category: string | null; n: string }[] = await qb
      .select('h.category', 'category')
      .addSelect('COUNT(*)', 'n')
      .groupBy('h.category')
      .getRawMany();

    const byId = new Map<string, { id: string; name: string; count: number }>();
    let total = 0;
    for (const r of rows) {
      const n = Number(r.n) || 0;
      total += n;
      const id = normalizeCategory(r.category);
      const cur = byId.get(id);
      if (cur) cur.count += n;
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

  /**
   * Find the feed card behind a profile post: the card created with it,
   * else the newest visible card with the same title, description and
   * author (how reposts are matched).
   */
  async lookup(
    orgId: number,
    username: string,
    f: {
      profileItemId?: string;
      title?: string;
      description?: string;
      author?: string;
    },
  ) {
    const pid = Number(f.profileItemId);
    if (Number.isInteger(pid) && pid > 0) {
      const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
      const hit = await qb
        .andWhere('h.profileFeedItemId = :pid', { pid })
        .getOne();
      if (hit) return { id: hit.id, layerId: hit.layer?.id ?? null };
    }
    if (f.title != null && f.author) {
      const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
      qb.andWhere('h.title IS NOT DISTINCT FROM :title', { title: f.title })
        .andWhere('h.username = :author', { author: f.author })
        .andWhere('h.description IS NOT DISTINCT FROM :description', {
          description: f.description ?? null,
        });
      const hit = await qb.orderBy('h.id', 'DESC').getOne();
      if (hit) return { id: hit.id, layerId: hit.layer?.id ?? null };
    }
    throw new NotFoundException('Card not found or not accessible');
  }
}
