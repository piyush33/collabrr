// src/homefeed/search.service.ts
//
// Search over what a person can see, in Postgres alone:
// - a card number ("102", "#102", "No. 102") jumps to that card;
// - full-text search over title (weighted most), description, and the body,
//   hybrid docs included (chart labels, interactive blocks' text), with
//   English stemming, "quoted phrases", -exclusions and a prefix on the last
//   word so results show while typing;
// - trigram similarity on titles and space topics for typos;
// - spaces matched on their topic and tagline, listed apart.
// Ranking mixes text rank, title/topic closeness and a little recency.
// Visibility is the feed's own query, so nothing hidden can surface.
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { HomefeedService } from './homefeed.service';
import { SETUP, cardDoc } from './search.sql';

export type SearchCard = {
  id: number;
  title: string | null;
  description: string | null;
  username: string;
  phase: string | null;
  category: string | null;
  image: string | null;
  createdAt: Date;
  editedAt: Date | null;
  layerId: number | null;
  topic: string | null;
  /** Where the query matched, best first. */
  matched: ('number' | 'title' | 'description' | 'body' | 'space' | 'author')[];
  /** A short excerpt with matches wrapped in «…» (null when none fits). */
  snippet: string | null;
};

export type SearchSpace = {
  layerId: number;
  topic: string;
  tagline: string | null;
  cardCount: number;
  openCardId: number;
  lastActivity: Date;
};

export type SearchPerson = {
  username: string;
  name: string | null;
  tagline: string | null;
  image: string | null;
  location: string | null;
  /** Where the query matched. */
  matched: ('username' | 'name' | 'profile')[];
  /** Bio or tagline excerpt with matches in «…», when that's what matched. */
  snippet: string | null;
};

export type SearchResult = {
  q: string;
  /** Members of the workspace, by name, username and profile. */
  people: SearchPerson[];
  /** The card whose number was typed, when the person can see it. */
  card: SearchCard | null;
  spaces: SearchSpace[];
  cards: SearchCard[];
  /** Cards matching in all (the list holds the best `limit`). */
  total: number;
};

const HL =
  'StartSel=«, StopSel=», MaxWords=26, MinWords=10, ShortWord=2, MaxFragments=2, FragmentDelimiter=" … "';
const MAX_Q = 200;

/** "settle retr" → 'settle & retr:*' (letters and digits only, so it's safe). */
export function prefixQuery(q: string): string {
  const words = q
    .toLowerCase()
    .replace(/"[^"]*"/g, ' ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !w.startsWith('-'));
  if (!words.length) return '';
  return words
    .map((w, i) => (i === words.length - 1 ? `${w}:*` : w))
    .join(' & ');
}

/** "102", "#102", "no. 102", "card 102" → 102. */
export function cardNumber(q: string): number | null {
  const m = q.trim().match(/^(?:#|no\.?\s*|card\s*#?\s*)?(\d{1,9})$/i);
  return m ? Number(m[1]) : null;
}

@Injectable()
export class SearchService implements OnModuleInit {
  private readonly log = new Logger('Search');
  /** Typo tolerance needs pg_trgm; search still works without it. */
  private trgm = false;
  private ready?: Promise<void>;

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly homefeed: HomefeedService,
  ) {}

  onModuleInit() {
    this.ready = this.setup();
  }

  private async setup() {
    try {
      await this.db.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      this.trgm = true;
    } catch (e) {
      this.log.warn(
        `pg_trgm unavailable, no typo matching: ${(e as Error).message}`,
      );
    }
    for (const sql of SETUP(this.trgm)) {
      try {
        await this.db.query(sql);
      } catch (e) {
        this.log.error(`search setup failed: ${(e as Error).message}`);
      }
    }
  }

  async search(
    orgId: number,
    username: string,
    rawQ: string,
    rawLimit?: string,
  ): Promise<SearchResult> {
    await this.ready;
    const q = (rawQ ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_Q);
    const limit = Math.min(Math.max(Number(rawLimit) || 30, 1), 60);
    if (!q)
      return { q, people: [], card: null, spaces: [], cards: [], total: 0 };

    const pre = prefixQuery(q);
    const tsq = pre
      ? `(websearch_to_tsquery('english', :q) || to_tsquery('english', :pre))`
      : `websearch_to_tsquery('english', :q)`;
    const doc = cardDoc('h');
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
      // The numbered card is shown on its own, so it's not one of the "other" matches.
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

  /** Text, typo and author match, as one WHERE clause. */
  private matchClause(doc: string, tsq: string) {
    return (
      `(${doc} @@ ${tsq}` +
      (this.trgm
        ? ` OR :q <% h.title OR (layer.topic IS NOT NULL AND :q <% layer.topic)`
        : '') +
      ` OR h.username ILIKE :userLike)`
    );
  }

  private async cards(
    orgId: number,
    username: string,
    doc: string,
    tsq: string,
    params: Record<string, string>,
    limit: number,
  ): Promise<SearchCard[]> {
    const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
    const sim = (col: string) =>
      this.trgm ? `word_similarity(:q, COALESCE(${col}, ''))` : '0';
    const score =
      `ts_rank_cd(${doc}, ${tsq}, 1)` +
      ` + 0.8 * ${sim('h.title')} + 0.4 * ${sim('layer.topic')}` +
      ` + CASE WHEN lower(h.title) = lower(:q) THEN 1 ELSE 0 END` +
      ` + CASE WHEN h.username ILIKE :userLike THEN 0.3 ELSE 0 END` +
      ` + 0.1 * exp(-extract(epoch FROM (now()::timestamp - "h"."createdAt")) / (86400 * 90))`;
    const rows: any[] = await qb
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
      .addSelect(
        `to_tsvector('english', COALESCE(h.title, '')) @@ ${tsq}`,
        'in_title',
      )
      .addSelect(
        `to_tsvector('english', COALESCE(h.description, '')) @@ ${tsq}`,
        'in_desc',
      )
      .addSelect(
        `to_tsvector('english', COALESCE(h.text, '') || ' ' || collabrr_doc_extra(h.blocks)) @@ ${tsq}`,
        'in_body',
      )
      .addSelect(
        this.trgm
          ? `word_similarity(:q, COALESCE(h.title, '')) >= 0.6`
          : 'false',
        'near_title',
      )
      .addSelect(
        this.trgm
          ? `layer.topic IS NOT NULL AND (:q <% layer.topic OR to_tsvector('english', layer.topic) @@ ${tsq})`
          : 'false',
        'in_space',
      )
      .addSelect('h.username ILIKE :userLike', 'in_author')
      .addSelect(
        `ts_headline('english', left(COALESCE(h.description, '') || E'\\n' || COALESCE(h.text, '') || ' ' || collabrr_doc_extra(h.blocks), 6000), ${tsq}, :hl)`,
        'snippet',
      )
      .addSelect(score, 'score')
      .andWhere(this.matchClause(doc, tsq))
      .setParameters(params)
      .orderBy('score', 'DESC')
      .addOrderBy('h.id', 'DESC')
      .limit(limit)
      .getRawMany();

    return rows.map((r) => {
      const matched: SearchCard['matched'] = [];
      if (r.in_title || r.near_title) matched.push('title');
      if (r.in_desc) matched.push('description');
      if (r.in_body) matched.push('body');
      if (r.in_space) matched.push('space');
      if (r.in_author) matched.push('author');
      // Words spread over several fields match the card as a whole.
      if (!matched.length) matched.push('body');
      const snippet =
        typeof r.snippet === 'string' && r.snippet.includes('«')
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

  private async count(
    orgId: number,
    username: string,
    doc: string,
    tsq: string,
    params: Record<string, string>,
    excludeId?: number | null,
  ) {
    const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
    if (excludeId) qb.andWhere('h.id <> :excludeId', { excludeId });
    return qb
      .andWhere(this.matchClause(doc, tsq))
      .setParameters(params)
      .getCount();
  }

  private async byNumber(
    orgId: number,
    username: string,
    id: number,
  ): Promise<SearchCard | null> {
    const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
    const c = await qb.andWhere('h.id = :cid', { cid: id }).getOne();
    if (!c) return null;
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

  /**
   * Active members of the workspace whose username or name match (prefix,
   * contains, or close spelling), or whose tagline, bio or location do.
   * A guest only finds people they share a space with.
   */
  private async people(
    orgId: number,
    viewer: string,
    raw: string,
    pre: string,
  ): Promise<SearchPerson[]> {
    const q = raw.replace(/^@/, '').trim();
    if (!q) return [];
    const esc = q.replace(/[\\%_]/g, (m) => `\\${m}`);
    // $3 is the typing prefix ("settle retr" → 'settle & retr:*'), or empty.
    const tsq = `(websearch_to_tsquery('english', $2) || COALESCE(to_tsquery('english', NULLIF($3, '')), ''::tsquery))`;
    const about = `to_tsvector('english', COALESCE(u.tagline, '') || ' ' || COALESCE(u.bio, '') || ' ' || COALESCE(u.location, ''))`;
    const sim = (col: string) =>
      this.trgm ? `word_similarity($2, COALESCE(${col}, ''))` : '0';
    const near = (col: string) =>
      this.trgm ? ` OR $2 <% COALESCE(${col}, '')` : '';
    const rows: any[] = await this.db.query(
      `SELECT u.username, u.name, u.tagline, u.image, u.location,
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
       LIMIT 8`,
      [orgId, q, pre, `${esc}%`, `%${esc}%`, viewer],
    );
    return rows.map((r) => {
      const matched: SearchPerson['matched'] = [];
      if (r.in_username) matched.push('username');
      if (r.in_name) matched.push('name');
      if (r.in_profile) matched.push('profile');
      return {
        username: r.username,
        name: r.name,
        tagline: r.tagline,
        image: r.image,
        location: r.location,
        matched,
        snippet:
          r.in_profile &&
          typeof r.snippet === 'string' &&
          r.snippet.includes('«')
            ? r.snippet.trim()
            : null,
      };
    });
  }

  /** Spaces whose topic or tagline match, among spaces with a card the person can see. */
  private async spaces(
    orgId: number,
    username: string,
    tsq: string,
    params: Record<string, string>,
  ): Promise<SearchSpace[]> {
    const { qb } = await this.homefeed.visibleCardsQuery(orgId, username);
    const layerDoc = `to_tsvector('english', COALESCE(layer.topic, '') || ' ' || COALESCE(layer.tagline, ''))`;
    const score =
      `MAX(ts_rank_cd(${layerDoc}, ${tsq}, 1))` +
      (this.trgm
        ? ` + MAX(word_similarity(:q, COALESCE(layer.topic, '')))`
        : '');
    const rows: any[] = await qb
      .select('layer.id', 'layerId')
      .addSelect('layer.topic', 'topic')
      .addSelect('layer.tagline', 'tagline')
      .addSelect('COUNT(*)', 'n')
      .addSelect('MAX(h.id)', 'openCardId')
      .addSelect('MAX("h"."createdAt")', 'lastActivity')
      .addSelect(score, 'score')
      .andWhere('layer.id IS NOT NULL AND layer.topic IS NOT NULL')
      .andWhere(
        `(${layerDoc} @@ ${tsq}` + (this.trgm ? ' OR :q <% layer.topic)' : ')'),
      )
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
}
