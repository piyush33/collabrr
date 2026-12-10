// src/profileusers/decision-influence.service.ts
//
// Reads, with AI, how each card in a space shaped a decision made there: not
// only the cards behind the winning position, but a counter-claim that
// changed the question, a risk the call had to answer, evidence that was
// weighed. Done once per call (in the background, billed to the org like
// other AI work) and kept in decision_influence, so profiles only read it.
import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createHash } from 'crypto';
import { withAi } from '../ai-usage/ai-context';
import { geminiConfig, geminiJson } from '../homefeed/ai/gemini';
import { CardIn, cardLines, clip } from '../homefeed/think/think-prompts';
import { blocksText } from '../homefeed/blocks';
import type { CardInfluence } from './decision-influence.entity';

export const INFLUENCE_PROMPT_VERSION = 'v1';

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
       FROM decision_influence WHERE "layerId" = ANY($1::int[])`,
      [[...new Set(decisions.map((d) => d.layerId))]],
    );
    const have = new Map(rows.map((r) => [`${r.layerId}:${r.pointId}`, r]));
    const todo: DecisionRef[] = [];
    for (const d of decisions) {
      const key = `${d.layerId}:${d.pointId}`;
      const sig = decisionSignature(d);
      const r = have.get(key);
      if (r && r.signature === sig) {
        const age = Date.now() - new Date(r.updatedAt).getTime();
        // A lost reading, or a failed one (try again later, not on every view).
        const stale = (r.status === 'pending' && age > STALE_MS) || (r.status === 'error' && age > RETRY_MS);
        if (!stale) {
          out.set(key, r);
          continue;
        }
      }
      if (geminiConfig().apiKey && !this.running.has(key)) todo.push(d);
      // Until it's read, report it as pending so the caller can fall back.
      out.set(key, { layerId: d.layerId, pointId: d.pointId, signature: sig, status: 'pending', influences: [], updatedAt: new Date() });
    }
    for (const d of todo.slice(0, PER_REQUEST)) void this.read(orgId, d);
    return out;
  }

  private async read(orgId: number, d: DecisionRef) {
    const key = `${d.layerId}:${d.pointId}`;
    this.running.add(key);
    const signature = decisionSignature(d);
    const save = (status: string, influences: CardInfluence[] = []) =>
      this.db.query(
        `INSERT INTO decision_influence ("layerId", "pointId", signature, status, influences, "updatedAt")
         VALUES ($1, $2, $3, $4, $5::jsonb, now())
         ON CONFLICT ("layerId", "pointId") DO UPDATE
           SET signature = EXCLUDED.signature, status = EXCLUDED.status,
               influences = EXCLUDED.influences, "updatedAt" = now()`,
        [d.layerId, d.pointId, signature, status, JSON.stringify(influences)],
      );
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
