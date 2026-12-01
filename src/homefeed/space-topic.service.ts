// src/homefeed/space-topic.service.ts
//
// Every space keeps a topic and a one-line tagline on its row, so lists like
// Explore can say what each space is about without generating anything per
// viewer. The topic follows the space:
//
// - A saved space summary (the space page's AI header) is the source of
//   truth: its topic and tagline are written here as soon as it is saved.
// - In between, a background sweep notices spaces whose cards changed (a
//   fingerprint of card ids, titles, descriptions and phases) and asks the
//   AI for a fresh topic, anchored on the current one so names stay stable
//   unless the subject has really moved.
//
// Only cards the whole org can see feed the topic, so it never leaks what's
// on private or restricted cards. Several app instances can run the sweep:
// each space is claimed with an atomic update before generating.
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { geminiConfig, geminiJson } from './ai/gemini';

const SWEEP_EVERY_MS = 45_000;
const FIRST_SWEEP_MS = 15_000;
/** Spaces refreshed per sweep (one AI call each). */
const PER_SWEEP = 4;
/** Wait this long after a space's last change, so a burst of cards is one refresh. */
const SETTLE_SECONDS = 20;
/** At most one refresh per space this often. */
const MIN_GAP_SECONDS = 120;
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
   * A space summary was saved: its topic becomes the space's topic, current
   * as of the cards right now.
   */
  async fromSummary(layerId: number, topic: unknown, tagline: unknown) {
    const t = cleanTopic(topic);
    if (!t) return;
    const sig = await this.fingerprint(layerId);
    await this.db.query(
      `UPDATE linked_card_layer
       SET topic = $2, tagline = $3, "topicSource" = 'summary',
           "topicSig" = COALESCE($4, "topicSig"), "topicAt" = now()
       WHERE id = $1`,
      [layerId, t, clip(tagline, 240) || null, sig],
    );
  }

  /** Refresh the topics of spaces whose cards changed. */
  async sweep() {
    if (this.sweeping) return;
    const { apiKey, model } = geminiConfig();
    if (!apiKey) return;
    this.sweeping = true;
    try {
      const stale: { id: number; sig: string }[] = await this.db.query(
        `SELECT l.id, c.sig FROM linked_card_layer l
         JOIN (
           SELECT h."layerId" AS id, ${FINGERPRINT} AS sig, MAX(h."createdAt") AS last
           FROM homefeed h WHERE h."layerId" IS NOT NULL AND ${PUBLIC_CARD}
           GROUP BY h."layerId"
         ) c ON c.id = l.id
         WHERE l."topicSig" IS DISTINCT FROM c.sig
           AND c.last < now() - make_interval(secs => $1)
           AND (l."topicAt" IS NULL OR l."topicAt" < now() - make_interval(secs => $2))
           AND (l."topicClaimAt" IS NULL OR l."topicClaimAt" < now() - make_interval(secs => $3))
         ORDER BY l.topic IS NOT NULL, c.last DESC
         LIMIT $4`,
        [SETTLE_SECONDS, MIN_GAP_SECONDS, CLAIM_SECONDS, PER_SWEEP],
      );
      for (const s of stale) {
        try {
          await this.refresh(s.id, s.sig, apiKey, model);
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
      const [layer]: { topic: string | null; tagline: string | null }[] =
        await this.db.query(
          `SELECT topic, tagline FROM linked_card_layer WHERE id = $1`,
          [layerId],
        );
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
      const anchor = layer?.topic
        ? `\nThe space is currently titled "${layer.topic}"${
            layer.tagline ? ` ("${layer.tagline}")` : ''
          }. Keep that title (and tagline) unless the cards now clearly point to a different or broader subject; prefer small refinements over renaming.`
        : '';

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
Name the subject the cards are working on, not the process (avoid words like "Discussion", "Brainstorm", "Notes"). Use the cards' own terms.${anchor}

Cards (${cards.length}${cards.length >= MAX_CARDS ? ', first and newest' : ''}):
${lines}`,
      });

      const topic = cleanTopic(out.topic);
      if (!topic) return;
      await this.db.query(
        `UPDATE linked_card_layer
         SET topic = $2, tagline = $3, "topicSource" = 'auto', "topicSig" = $4, "topicAt" = now()
         WHERE id = $1`,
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
