// src/profileusers/decision-influence.service.ts
//
// Reads, with AI, how each card in a space shaped a decision made there: not
// only the cards behind the winning position, but a counter-claim that
// changed the question, a risk the call had to answer, evidence that was
// weighed. Done once per call (in the background, billed to the org like
// other AI work) and kept in decision_influence, so profiles only read it.
//
// Two kinds of decision are read:
//  - Converge calls: one reading per call (pointId = the point's id).
//  - Decisions recorded as cards: every Decision-phase and Decision
//    Rationale card in a space, read together in one call per space
//    (pointId = CARD_DECISIONS). The AI groups cards that record the same
//    decision, drops ones that are only proposals, and credits the cards
//    that shaped each one. Read again only when a decision card is added,
//    edited or removed.
import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createHash } from 'crypto';
import { withAi } from '../ai-usage/ai-context';
import { geminiConfig, geminiJson } from '../homefeed/ai/gemini';
import { CardIn, cardLines, clip } from '../homefeed/think/think-prompts';
import { blocksText } from '../homefeed/blocks';
import type { CardInfluence } from './decision-influence.entity';

export const INFLUENCE_PROMPT_VERSION = 'v1';
export const CARD_DECISIONS = 'cards';
const CARD_PROMPT_VERSION = 'c1';
/** Decision cards read per space (the newest, if a space has more). */
const MAX_DECISION_CARDS = 40;

/** A pending reading older than this is treated as lost (e.g. a restart). */
const STALE_MS = 3 * 60_000;
/** A failed reading is tried again after this. */
const RETRY_MS = 30 * 60_000;
/** Decisions read at once per request; the rest are picked up on later views. */
const PER_REQUEST = 4;
const MAX_CARDS = 150;

export type DecisionRef = {
  layerId: number;
  pointId: string;
  position: number | null;
  reason: string;
  decidedBy: string;
  decidedAt: Date | string;
};

export type InfluenceRow = { layerId: number; pointId: string; signature: string; status: string; influences: CardInfluence[]; updatedAt: Date };

export const decisionSignature = (d: DecisionRef) =>
  createHash('sha256')
    .update(`${INFLUENCE_PROMPT_VERSION}|${d.position ?? 'defer'}|${d.reason}|${new Date(d.decidedAt).toISOString()}`)
    .digest('hex')
    .slice(0, 32);

@Injectable()
export class DecisionInfluenceService {
  private readonly log = new Logger(DecisionInfluenceService.name);
  private readonly running = new Set<string>();

  constructor(private readonly db: DataSource) {}

  /**
   * The readings for these decisions as they stand, starting any that are
   * missing or out of date in the background (a few per call).
   */
  async readings(orgId: number, decisions: DecisionRef[]): Promise<Map<string, InfluenceRow>> {
    const out = new Map<string, InfluenceRow>();
    if (!decisions.length) return out;
    const rows: InfluenceRow[] = await this.db.query(
      `SELECT "layerId", "pointId", signature, status, influences, "updatedAt"
       FROM decision_influence WHERE "layerId" = ANY($1::int[]) AND "pointId" <> $2`,
      [[...new Set(decisions.map((d) => d.layerId))], CARD_DECISIONS],
    );
    const have = new Map(rows.map((r) => [`${r.layerId}:${r.pointId}`, r]));
    const todo: DecisionRef[] = [];
    for (const d of decisions) {
      const key = `${d.layerId}:${d.pointId}`;
      const sig = decisionSignature(d);
      const r = have.get(key);
      if (this.fresh(r, sig)) {
        out.set(key, r!);
        continue;
      }
      if (geminiConfig().apiKey && !this.running.has(key)) todo.push(d);
      // Until it's read, report it as pending so the caller can fall back.
      out.set(key, { layerId: d.layerId, pointId: d.pointId, signature: sig, status: 'pending', influences: [], updatedAt: new Date() });
    }
    for (const d of todo.slice(0, PER_REQUEST)) void this.read(orgId, d);
    return out;
  }

  private save(layerId: number, pointId: string, signature: string, status: string, influences: CardInfluence[] = []) {
    return this.db.query(
      `INSERT INTO decision_influence ("layerId", "pointId", signature, status, influences, "updatedAt")
       VALUES ($1, $2, $3, $4, $5::jsonb, now())
       ON CONFLICT ("layerId", "pointId") DO UPDATE
         SET signature = EXCLUDED.signature, status = EXCLUDED.status,
             influences = EXCLUDED.influences, "updatedAt" = now()`,
      [layerId, pointId, signature, status, JSON.stringify(influences)],
    );
  }

  /** Is a stored reading still good for this signature (not lost, not a failure due a retry)? */
  private fresh(r: InfluenceRow | undefined, sig: string) {
    if (!r || r.signature !== sig) return false;
    const age = Date.now() - new Date(r.updatedAt).getTime();
    return !((r.status === 'pending' && age > STALE_MS) || (r.status === 'error' && age > RETRY_MS));
  }

  /**
   * The reading of each space's decision cards (one per space), starting any
   * that are missing or out of date in the background. Spaces without
   * decision cards are left out.
   */
  async cardReadings(orgId: number, layerIds: number[]): Promise<Map<number, InfluenceRow>> {
    const out = new Map<number, InfluenceRow>();
    if (!layerIds.length) return out;
    const dec: { id: number; layerId: number; at: Date }[] = await this.db.query(
      `SELECT h.id, h."layerId", COALESCE(h."editedAt", h."createdAt"::timestamptz) AS at
       FROM homefeed h
       WHERE h."layerId" = ANY($1::int[])
         AND (h.phase::text = 'decision' OR 'decision-rationale' = ANY(h."roleTypes"::text[]))`,
      [layerIds],
    );
    const bySpace = new Map<number, string[]>();
    for (const d of dec) {
      const l = Number(d.layerId);
      bySpace.set(l, [...(bySpace.get(l) ?? []), `${d.id}:${new Date(d.at).getTime()}`]);
    }
    if (!bySpace.size) return out;
    const rows: InfluenceRow[] = await this.db.query(
      `SELECT "layerId", "pointId", signature, status, influences, "updatedAt"
       FROM decision_influence WHERE "layerId" = ANY($1::int[]) AND "pointId" = $2`,
      [[...bySpace.keys()], CARD_DECISIONS],
    );
    const have = new Map(rows.map((r) => [Number(r.layerId), r]));
    const todo: { layerId: number; sig: string }[] = [];
    for (const [layerId, parts] of bySpace) {
      const sig = createHash('sha256')
        .update(`${CARD_PROMPT_VERSION}|${parts.sort().join(',')}`)
        .digest('hex')
        .slice(0, 32);
      const r = have.get(layerId);
      if (this.fresh(r, sig)) {
        out.set(layerId, r!);
        continue;
      }
      const key = `${layerId}:${CARD_DECISIONS}`;
      if (geminiConfig().apiKey && !this.running.has(key)) todo.push({ layerId, sig });
      out.set(layerId, { layerId, pointId: CARD_DECISIONS, signature: sig, status: 'pending', influences: [], updatedAt: new Date() });
    }
    for (const t of todo.slice(0, PER_REQUEST)) void this.readCards(orgId, t.layerId, t.sig);
    return out;
  }

  private async readCards(orgId: number, layerId: number, signature: string) {
    const key = `${layerId}:${CARD_DECISIONS}`;
    this.running.add(key);
    try {
      await this.save(layerId, CARD_DECISIONS, signature, 'pending');
      await withAi({ orgId, username: null, feature: 'decision-influence', layerId, billable: true }, async () => {
        await this.save(layerId, CARD_DECISIONS, signature, 'done', await this.askCards(layerId));
      });
    } catch (e) {
      this.log.warn(`card decisions ${key}: ${(e as Error)?.message ?? e}`);
      await this.save(layerId, CARD_DECISIONS, signature, 'error').catch(() => undefined);
    } finally {
      this.running.delete(key);
    }
  }

  /** One call: all of a space's decision cards, judged together against the space. */
  private async askCards(layerId: number): Promise<CardInfluence[]> {
    const rows: any[] = await this.db.query(
      `SELECT h.id, h.title, h.description, h.text, h.blocks, h.username, h.phase::text AS phase,
              h."roleTypes"::text[] AS "roleTypes"
       FROM homefeed h WHERE h."layerId" = $1 ORDER BY h."createdAt" ASC`,
      [layerId],
    );
    const isDecision = (r: any) => r.phase === 'decision' || (r.roleTypes ?? []).includes('decision-rationale');
    const toIn = (r: any): CardIn => ({
      id: r.id,
      title: r.title ?? '',
      description: r.description ?? '',
      text: [r.text, blocksText(r.blocks)].filter(Boolean).join(' '),
      username: r.username ?? '',
      phase: r.phase ?? undefined,
      roleTypes: r.roleTypes ?? [],
    });
    const decisions = rows.filter(isDecision).slice(-MAX_DECISION_CARDS).map(toIn);
    if (!decisions.length) return [];
    const decIds = new Set(decisions.map((c) => c.id));
    // The decision cards first, then the rest of the space in order.
    const cards = [...decisions, ...rows.filter((r) => !decIds.has(r.id)).map(toIn)].slice(0, MAX_CARDS);
    const prompt = `A team discusses in linked cards (each card has an @id, a phase and a type such as claim, counter-claim, evidence, risk, mitigation, question). Some cards record decisions: they are in the Decision phase or are Decision Rationale cards. Judge all of them together, on their merit.

The decision cards:
${cardLines(decisions)}

All the space's cards (the decision cards included):
${cardLines(cards)}

1. Work out the decisions these cards record. Several cards may record one decision (e.g. the choice and its rationale); group them. Keep only real decisions: a choice that was made and settles something. Leave out cards that only propose, ask or discuss without settling anything.
2. For each decision, say which cards really shaped it and how. Credit thinking, not just agreement: a counter-claim that changed the question, a risk the decision had to answer, evidence that was weighed, or a question that reframed the options can shape a decision even if its side lost. A decision card can shape a later decision, but not its own.
Levels: 3 = decisive (the decision or its reasoning rests on it, or it changed the outcome); 2 = shaped the debate (changed the framing, or raised something the decision had to weigh or answer); 1 = informed it (relevant and considered, but did not move it).
Leave out cards that did not matter. At most 10 decisions and 10 cards per decision. "decision" is the decision in under 90 characters. "how" is one plain sentence under 140 characters about what that card contributed, without people's names and without quoting other cards.`;
    const { apiKey, model } = geminiConfig();
    const r = await geminiJson<{
      decisions: { decision: string; decisionCardIds: number[]; influences: { cardId: number; level: number; how: string }[] }[];
    }>({
      apiKey: apiKey!,
      model,
      prompt,
      temperature: 0.2,
      thinkingBudget: 1024,
      tag: 'decision-influence-cards',
      schema: {
        type: 'object',
        properties: {
          decisions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                decision: { type: 'string' },
                decisionCardIds: { type: 'array', items: { type: 'integer' } },
                influences: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: { cardId: { type: 'integer' }, level: { type: 'integer' }, how: { type: 'string' } },
                    required: ['cardId', 'level', 'how'],
                  },
                },
              },
              required: ['decision', 'decisionCardIds', 'influences'],
            },
          },
        },
        required: ['decisions'],
      },
    });
    const ids = new Set(cards.map((c) => c.id));
    const out: CardInfluence[] = [];
    for (const d of (r?.decisions ?? []).slice(0, 10)) {
      const own = [...new Set((d.decisionCardIds ?? []).map(Number).filter((x) => decIds.has(x)))];
      if (!own.length) continue; // not anchored to a real decision card
      const seen = new Set<number>(own);
      for (const f of (d.influences ?? []).slice(0, 10)) {
        const id = Number(f.cardId);
        if (!ids.has(id) || seen.has(id)) continue;
        seen.add(id);
        out.push({
          cardId: id,
          level: Math.min(3, Math.max(1, Math.round(Number(f.level) || 1))) as 1 | 2 | 3,
          how: clip(f.how, 160),
          decision: clip(d.decision, 120),
          decisionIds: own,
        });
      }
    }
    return out;
  }

  private async read(orgId: number, d: DecisionRef) {
    const key = `${d.layerId}:${d.pointId}`;
    this.running.add(key);
    const signature = decisionSignature(d);
    const save = (status: string, influences: CardInfluence[] = []) => this.save(d.layerId, d.pointId, signature, status, influences);
    try {
      await save('pending');
      await withAi({ orgId, username: d.decidedBy, feature: 'decision-influence', layerId: d.layerId, billable: true }, async () => {
        const influences = await this.ask(d);
        await save('done', influences);
      });
    } catch (e) {
      this.log.warn(`influence ${key}: ${(e as Error)?.message ?? e}`);
      await save('error').catch(() => undefined);
    } finally {
      this.running.delete(key);
    }
  }

  private async ask(d: DecisionRef): Promise<CardInfluence[]> {
    const [reading] = await this.db.query(`SELECT points FROM converge_reading WHERE "layerId" = $1`, [d.layerId]);
    const point = ((reading?.points ?? []) as any[]).find((p) => p.id === d.pointId);
    if (!point) return [];
    const positions: { stance?: string; summary?: string; cardIds?: number[] }[] = point.positions ?? [];
    const cited = new Set(positions.flatMap((p) => p.cardIds ?? []));
    const rows: any[] = await this.db.query(
      `SELECT h.id, h.title, h.description, h.text, h.blocks, h.username, h.phase::text AS phase,
              h."roleTypes"::text[] AS "roleTypes"
       FROM homefeed h WHERE h."layerId" = $1 ORDER BY h."createdAt" ASC`,
      [d.layerId],
    );
    // The cards the point was read from first, then the rest of the space in order.
    const ordered = [...rows.filter((r) => cited.has(r.id)), ...rows.filter((r) => !cited.has(r.id))].slice(0, MAX_CARDS);
    const cards: CardIn[] = ordered.map((r) => ({
      id: r.id,
      title: r.title ?? '',
      description: r.description ?? '',
      text: [r.text, blocksText(r.blocks)].filter(Boolean).join(' '),
      username: r.username ?? '',
      phase: r.phase ?? undefined,
      roleTypes: r.roleTypes ?? [],
    }));
    if (!cards.length) return [];
    const call =
      d.position === null
        ? 'Deferred: none of the positions was chosen for now.'
        : `Chose position ${d.position + 1}: ${clip(positions[d.position]?.stance, 200)}`;
    const prompt = `A team discussed a question in linked cards (each card has an @id, a phase and a type such as claim, counter-claim, evidence, risk, mitigation, question) and then someone accountable made the call.

Question: ${clip(point.question, 300)}
Positions:
${positions.map((p, i) => `${i + 1}. ${clip(p.stance, 200)}${p.summary ? ` - ${clip(p.summary, 300)}` : ''}${p.cardIds?.length ? ` (cards ${p.cardIds.map((x) => `@${x}`).join(', ')})` : ''}`).join('\n')}
The call: ${call}
Reason given: ${clip(d.reason, 500)}

The space's cards:
${cardLines(cards)}

Say which cards really shaped this decision and how. Credit thinking, not just agreement: a counter-claim that changed the question, a risk the call had to answer, evidence that was weighed, or a question that reframed the options can shape a decision even if its side lost.
Levels: 3 = decisive (the call or its reason rests on it, or it changed the outcome); 2 = shaped the debate (changed the framing, or raised something the call had to weigh or answer); 1 = informed it (relevant and considered, but did not move it).
Leave out cards that did not matter. At most 12 cards. For each, "how" is one plain sentence under 140 characters about what this card contributed, without people's names and without quoting other cards.`;
    const { apiKey, model } = geminiConfig();
    const r = await geminiJson<{ cards: { cardId: number; level: number; how: string }[] }>({
      apiKey: apiKey!,
      model,
      prompt,
      temperature: 0.2,
      thinkingBudget: 512,
      tag: 'decision-influence',
      schema: {
        type: 'object',
        properties: {
          cards: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                cardId: { type: 'integer' },
                level: { type: 'integer' },
                how: { type: 'string' },
              },
              required: ['cardId', 'level', 'how'],
            },
          },
        },
        required: ['cards'],
      },
    });
    const ids = new Set(cards.map((c) => c.id));
    const seen = new Set<number>();
    return (r?.cards ?? [])
      .filter((c) => ids.has(Number(c.cardId)) && !seen.has(Number(c.cardId)) && seen.add(Number(c.cardId)))
      .map((c) => ({
        cardId: Number(c.cardId),
        level: Math.min(3, Math.max(1, Math.round(Number(c.level) || 1))) as 1 | 2 | 3,
        how: clip(c.how, 160),
      }))
      .slice(0, 12);
  }
}
