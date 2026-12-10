// src/homefeed/space-topic.service.ts
//
// Every space keeps a topic and a one-line tagline on its row, so lists like
// Explore can say what each space is about without generating anything per
// viewer. A space without a topic is named on demand the moment a list
// that shows it is opened (ensureTopics, used by Explore); the timed sweep
// is the fallback, and also refreshes topics as spaces change. Each sweep:
//
// 1. Summary first: a space with a saved AI summary takes that summary's
//    topic and tagline exactly (the newest saved one).
// 2. Otherwise a fresh AI topic: generated for spaces without one, and
//    regenerated once it is older than the topic lifetime and the cards
//    have changed since (fingerprint of ids, titles, descriptions, phases).
//
// Only cards the whole org can see feed a generated topic. Several app
// instances can run the sweep: each space is claimed atomically first.
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { geminiConfig, geminiJson } from './ai/gemini';
import { withAi } from '../ai-usage/ai-context';

const num = (v: string | undefined, d: number) =>
  Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d;
/** How often the sweep runs (SPACE_TOPIC_SWEEP_MINUTES, default 10). */
const SWEEP_EVERY_MS = num(process.env.SPACE_TOPIC_SWEEP_MINUTES, 10) * 60_000;
const FIRST_SWEEP_MS = 30_000;
/** A generated topic stays at least this long (SPACE_TOPIC_TTL_HOURS, default 24). */
const TTL_SECONDS = num(process.env.SPACE_TOPIC_TTL_HOURS, 24) * 3600;
/** Spaces given a generated topic per sweep (one AI call each). */
const PER_SWEEP = 8;
/** Spaces named at once when a list is opened (one AI call each, in parallel). */
const ON_DEMAND = 24;
/** A claim older than this is considered abandoned. */
const CLAIM_SECONDS = 180;
const MAX_CARDS = 40;

/** Cards everyone in the org can see. */
const PUBLIC_CARD = `h.privacy IS NOT TRUE AND h.visibility = 'org'`;

/** Fingerprint of a space's public cards; changes when any of them do. */
const FINGERPRINT = `md5(string_agg(
  h.id::text || ':' || COALESCE(h.title, '') || ':' || COALESCE(h.description, '') || ':' || COALESCE(h.phase::text, ''),
  '|' ORDER BY h.id))`;

const TOPIC_SCHEMA = {
  type: 'OBJECT',
  properties: {
    topic: {
      type: 'STRING',
      description:
        'The general topic of the whole space, 2-6 words, title case.',
    },
    tagline: {
      type: 'STRING',
      description:
        'One crisp sentence (max ~18 words) framing what this space is about.',
    },
  },
  required: ['topic', 'tagline'],
};

const clip = (s: unknown, n: number) => {
  const t = typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '';
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

const cleanTopic = (s: unknown) => {
  const t = clip(s, 120);
  return t && !/^untitled( space)?$/i.test(t) ? t : null;
};

@Injectable()
export class SpaceTopicService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('SpaceTopic');
  private timer?: NodeJS.Timeout;
  private first?: NodeJS.Timeout;
  private sweeping = false;

  constructor(@InjectDataSource() private readonly db: DataSource) {}

  onModuleInit() {
    if (process.env.SPACE_TOPICS === 'off') return;
    this.first = setTimeout(() => void this.sweep(), FIRST_SWEEP_MS);
    this.timer = setInterval(() => void this.sweep(), SWEEP_EVERY_MS);
    this.first.unref?.();
    this.timer.unref?.();
  }

  onModuleDestroy() {
    clearTimeout(this.first);
    clearInterval(this.timer);
  }

  /** The current fingerprint of a space's public cards (null when it has none). */
  async fingerprint(layerId: number): Promise<string | null> {
    const [row] = await this.db.query(
      `SELECT ${FINGERPRINT} AS sig FROM homefeed h
       WHERE h."layerId" = $1 AND ${PUBLIC_CARD}`,
      [layerId],
    );
    return row?.sig ?? null;
  }

  /**
   * Name, now, the spaces among `layerIds` that have no topic yet (a list
   * showing them was just opened). Waits up to `waitMs` for the names; any
   * still being made carry on in the background (the sweep is the fallback).
   * Returns how many were still in progress when it stopped waiting.
   */
  async ensureTopics(layerIds: number[], waitMs = 8000): Promise<number> {
    const { apiKey, model } = geminiConfig();
    if (!apiKey || !layerIds.length || process.env.SPACE_TOPICS === 'off') return 0;
    const due: { id: number; sig: string; org: number | null }[] = await this.db.query(
      `SELECT l.id, c.sig, l."organizationId" AS org FROM linked_card_layer l
       JOIN (
         SELECT h."layerId" AS id, ${FINGERPRINT} AS sig
         FROM homefeed h WHERE h."layerId" = ANY($1::int[]) AND ${PUBLIC_CARD}
         GROUP BY h."layerId"
       ) c ON c.id = l.id
       WHERE l.topic IS NULL
         AND (l."topicClaimAt" IS NULL OR l."topicClaimAt" < now() - make_interval(secs => $2))
       LIMIT $3`,
      [layerIds, CLAIM_SECONDS, ON_DEMAND],
    );
    if (!due.length) return 0;
    let left = due.length;
    const all = Promise.allSettled(
      due.map((s) =>
        withAi(
          { orgId: s.org, username: null, feature: 'space-topic', layerId: s.id, billable: true },
          () => this.refresh(s.id, s.sig, apiKey, model),
        )
          .catch((e) => this.log.warn(`space ${s.id}: ${(e as Error).message}`))
          .finally(() => left--),
      ),
    );
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([all, new Promise((r) => (timer = setTimeout(r, waitMs)))]);
    clearTimeout(timer);
    return left;
  }

  /** One sweep: summary topics first, then generated ones. */
  async sweep() {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      await this.fromSummaries();
      const { apiKey, model } = geminiConfig();
      if (!apiKey) return;
      const due: { id: number; sig: string; org: number | null }[] =
        await this.db.query(
          `SELECT l.id, c.sig, l."organizationId" AS org FROM linked_card_layer l
         JOIN (
           SELECT h."layerId" AS id, ${FINGERPRINT} AS sig
           FROM homefeed h WHERE h."layerId" IS NOT NULL AND ${PUBLIC_CARD}
           GROUP BY h."layerId"
         ) c ON c.id = l.id
         WHERE l."topicSource" IS DISTINCT FROM 'summary'
           AND (l.topic IS NULL OR (
             l."topicSig" IS DISTINCT FROM c.sig
             AND (l."topicAt" IS NULL OR l."topicAt" < now() - make_interval(secs => $1))))
           AND (l."topicClaimAt" IS NULL OR l."topicClaimAt" < now() - make_interval(secs => $2))
         ORDER BY l.topic IS NOT NULL, l."topicAt" ASC NULLS FIRST
         LIMIT $3`,
          [TTL_SECONDS, CLAIM_SECONDS, PER_SWEEP],
        );
      for (const s of due) {
        try {
          // Background upkeep for this org's space: billed to the org like any AI use.
          await withAi(
            {
              orgId: s.org,
              username: null,
              feature: 'space-topic',
              layerId: s.id,
              billable: true,
            },
            () => this.refresh(s.id, s.sig, apiKey, model),
          );
        } catch (e) {
          this.log.warn(`space ${s.id}: ${(e as Error).message}`);
        }
      }
    } catch (e) {
      this.log.error(`sweep failed: ${(e as Error).message}`);
    } finally {
      this.sweeping = false;
    }
  }

  /**
   * Spaces with a saved summary take its topic and tagline exactly: the
   * newest summary that has a topic. Only rows that differ are written.
   */
  private async fromSummaries() {
    await this.db.query(
      `UPDATE linked_card_layer l
       SET topic = s.topic, tagline = s.tagline, "topicSource" = 'summary',
           "topicSig" = NULL, "topicAt" = now()
       FROM (
         SELECT DISTINCT ON (ls."layerId") ls."layerId" AS id,
           left(btrim(ls.summary->>'topic'), 120) AS topic,
           NULLIF(left(btrim(COALESCE(ls.summary->>'tagline', '')), 240), '') AS tagline
         FROM layer_summary ls
         WHERE btrim(COALESCE(ls.summary->>'topic', '')) <> ''
           AND lower(btrim(ls.summary->>'topic')) NOT IN ('untitled', 'untitled space')
         ORDER BY ls."layerId", ls."updatedAt" DESC
       ) s
       WHERE l.id = s.id
         AND (l.topic IS DISTINCT FROM s.topic
           OR l.tagline IS DISTINCT FROM s.tagline
           OR l."topicSource" IS DISTINCT FROM 'summary')`,
    );
  }

  private async refresh(
    layerId: number,
    sig: string,
    apiKey: string,
    model: string,
  ) {
    // Claim it, so another instance doesn't generate the same topic.
    const claimed: unknown[] = await this.db.query(
      `UPDATE linked_card_layer SET "topicClaimAt" = now()
       WHERE id = $1 AND ("topicClaimAt" IS NULL OR "topicClaimAt" < now() - make_interval(secs => $2))
       RETURNING id`,
      [layerId, CLAIM_SECONDS],
    );
    const ok = Array.isArray(claimed[0]) ? claimed[0].length : claimed.length;
    if (!ok) return;

    try {
      // The first cards set the subject; the newest show where it's going.
      const cards: {
        id: number;
        title: string | null;
        description: string | null;
        text: string | null;
        phase: string | null;
        category: string | null;
      }[] = await this.db.query(
        `(SELECT h.id, h.title, h.description, h.text, h.phase::text AS phase, h.category
            FROM homefeed h WHERE h."layerId" = $1 AND ${PUBLIC_CARD} ORDER BY h.id ASC LIMIT 5)
         UNION
         (SELECT h.id, h.title, h.description, h.text, h.phase::text AS phase, h.category
            FROM homefeed h WHERE h."layerId" = $1 AND ${PUBLIC_CARD} ORDER BY h.id DESC LIMIT $2)
         ORDER BY id`,
        [layerId, MAX_CARDS - 5],
      );
      if (!cards.length) return;

      const lines = cards
        .map(
          (c) =>
            `- [${c.phase ?? 'no phase'}] ${clip(c.title, 140) || '(untitled)'}` +
            (c.description ? ` — ${clip(c.description, 200)}` : '') +
            (c.text ? `\n  ${clip(c.text, 260)}` : ''),
        )
        .join('\n');
      const category = cards.find((c) => c.category)?.category;
      const out = await geminiJson<{ topic?: string; tagline?: string }>({
        apiKey,
        model,
        tag: 'space-topic',
        schema: TOPIC_SCHEMA,
        temperature: 0.2,
        thinkingBudget: 0,
        prompt: `You name collaborative workspaces ("spaces") so people browsing can tell at a glance what each one is about.${
          category ? ` The space is in the "${category}" category.` : ''
        }
Name the subject the cards are working on, not the process (avoid words like "Discussion", "Brainstorm", "Notes"). Use the cards' own terms.

Cards (${cards.length}${cards.length >= MAX_CARDS ? ', first and newest' : ''}):
${lines}`,
      });

      const topic = cleanTopic(out.topic);
      if (!topic) return;
      await this.db.query(
        // A summary saved meanwhile wins; leave its topic alone.
        `UPDATE linked_card_layer
         SET topic = $2, tagline = $3, "topicSource" = 'auto', "topicSig" = $4, "topicAt" = now()
         WHERE id = $1 AND "topicSource" IS DISTINCT FROM 'summary'`,
        [layerId, topic, clip(out.tagline, 240) || null, sig],
      );
    } finally {
      await this.db.query(
        `UPDATE linked_card_layer SET "topicClaimAt" = NULL WHERE id = $1`,
        [layerId],
      );
    }
  }
}
