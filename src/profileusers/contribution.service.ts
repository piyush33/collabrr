// src/profileusers/contribution.service.ts
//
// Reads what a profile's contribution signals are built from. Everything is
// counted as the viewer can see it (cardVisibleTo), so a profile never
// reveals cards, spaces or decisions the viewer has no access to: two
// people may see slightly different numbers on the same profile.
//
// Caching, in memory (each server keeps its own):
//  - The org's @id citations are parsed once and kept until a card in the
//    org is added, edited or deleted (its card signature changes). Who may
//    see which citing card is still checked on every request.
//  - A finished profile is kept for a few minutes per viewer, and dropped
//    early when the org's cards or decisions change. Not kept while the AI
//    is still reading one of the decisions, so the reading shows up soon.
import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { cardVisibleTo } from '../common/visibility.sql';
import { CardRow, DecisionRow, EdgeRow, orgRipples, persona, ripples, standing, velocity } from './contribution';
import { DecisionInfluenceService, DecisionRef } from './decision-influence.service';

// "@412" in a card's title, description, text or hybrid body, the same rule
// as the app (lib/blocks.ts): not inside a word or a URL path.
const REF = `(?:^|[^A-Za-z0-9_/])@([0-9]{1,9})(?![0-9A-Za-z_])`;

const PROFILE_TTL_MS = 5 * 60_000;
const MAX_PROFILES = 1000;
const MAX_ORGS = 200;

/** People per persona request (one space's authors). */
const MAX_PERSONAS = 60;

export type CardPersona = Pick<ReturnType<typeof persona>, 'id' | 'name' | 'secondary' | 'shape'>;

type Contribution = {
  persona: ReturnType<typeof persona>;
  velocity: ReturnType<typeof velocity>;
  ripples: ReturnType<typeof ripples>;
};

@Injectable()
export class ContributionService {
  private readonly edgeCache = new Map<number, { sig: string; edges: EdgeRow[] }>();
  private readonly profileCache = new Map<string, { sig: string; at: number; value: Contribution }>();
  private readonly personaCache = new Map<string, { sig: string; at: number; value: CardPersona }>();
  private readonly orgCache = new Map<string, { sig: string; at: number; totals: Map<number, number>; contributors: Set<number> }>();

  constructor(
    private readonly db: DataSource,
    private readonly influence: DecisionInfluenceService,
  ) {}

  async forProfile(orgId: number, viewer: string, subject: string): Promise<Contribution> {
    const people: { id: number; username: string }[] = await this.db.query(
      `SELECT u.id, u.username FROM profile_user u
       WHERE u.username = ANY($2::text[])
         AND EXISTS (SELECT 1 FROM organization_member om
                     WHERE om."organizationId" = $1 AND om."userId" = u.id AND om."isActive")`,
      [orgId, [viewer, subject]],
    );
    const me = people.find((p) => p.username === viewer);
    const them = people.find((p) => p.username === subject);
    if (!me || !them) throw new NotFoundException('That person is not in this workspace');

    const [cardSig, decisionSig] = await Promise.all([this.cardSignature(orgId), this.decisionSignature(orgId)]);
    const sig = `${cardSig}|${decisionSig}`;
    const key = `${orgId}:${me.id}:${them.id}`;
    const hit = this.profileCache.get(key);
    if (hit && hit.sig === sig && Date.now() - hit.at < PROFILE_TTL_MS) return hit.value;

    const cards: CardRow[] = await this.db.query(
      `SELECT h.id, h.title, h."roleTypes"::text[] AS roles, h.phase::text AS phase,
              h."layerId", COALESCE(l.topic, l.title) AS space
       FROM homefeed h LEFT JOIN linked_card_layer l ON l.id = h."layerId"
       WHERE h."organizationId" = $1 AND h."createdById" = $2 AND ${cardVisibleTo('h', '$3::int')}`,
      [orgId, them.id, me.id],
    );
    const layers = [...new Set(cards.map((c) => c.layerId).filter((x): x is number => x != null))];
    const [edges, decisions, weeks] = await Promise.all([
      cards.length ? this.visibleCitations(orgId, me.id, cardSig) : Promise.resolve([] as EdgeRow[]),
      this.decisions(orgId, layers, me.id),
      this.activity(orgId, them, me.id),
    ]);

    const value = {
      persona: persona(cards),
      velocity: velocity(weeks),
      ripples: ripples(cards, them.id, edges, decisions.rows),
    };
    // Spaces whose decision cards the AI is still reading.
    value.ripples.decisions.reading += decisions.cardsReading;
    // How their ripples compare in the org: only ever a compliment.
    const org = await this.orgStanding(orgId, me.id, sig, cardSig);
    (value.ripples as typeof value.ripples & { standing?: ReturnType<typeof standing> }).standing = standing(
      org.totals,
      org.contributors,
      them.id,
    );
    if (!value.ripples.decisions.reading) {
      this.profileCache.delete(key);
      this.profileCache.set(key, { sig, at: Date.now(), value });
      while (this.profileCache.size > MAX_PROFILES) this.profileCache.delete(this.profileCache.keys().next().value!);
    }
    return value;
  }

  /**
   * The persona and thinking shape of several people at once (for the
   * author line on cards), each counted from their cards the viewer can see.
   * People not in the org are left out.
   */
  async personas(orgId: number, viewer: string, usernames: string[]): Promise<Record<string, CardPersona>> {
    const names = [...new Set(usernames.map((u) => String(u).trim()).filter(Boolean))].slice(0, MAX_PERSONAS);
    const people: { id: number; username: string }[] = await this.db.query(
      `SELECT u.id, u.username FROM profile_user u
       WHERE u.username = ANY($2::text[])
         AND EXISTS (SELECT 1 FROM organization_member om
                     WHERE om."organizationId" = $1 AND om."userId" = u.id AND om."isActive")`,
      [orgId, [viewer, ...names]],
    );
    const me = people.find((p) => p.username === viewer);
    if (!me) throw new NotFoundException('You are not in this workspace');
    const sig = await this.cardSignature(orgId);
    const out: Record<string, CardPersona> = {};
    const todo: { id: number; username: string }[] = [];
    for (const p of people) {
      if (!names.includes(p.username)) continue;
      const hit = this.personaCache.get(`${orgId}:${me.id}:${p.id}`);
      if (hit && hit.sig === sig && Date.now() - hit.at < PROFILE_TTL_MS) out[p.username] = hit.value;
      else todo.push(p);
    }
    if (todo.length) {
      const rows: (CardRow & { author: number })[] = await this.db.query(
        `SELECT h."createdById" AS author, h.id, h.title, h."roleTypes"::text[] AS roles, h.phase::text AS phase,
                h."layerId", NULL AS space
         FROM homefeed h
         WHERE h."organizationId" = $1 AND h."createdById" = ANY($2::int[]) AND ${cardVisibleTo('h', '$3::int')}`,
        [orgId, todo.map((p) => p.id), me.id],
      );
      for (const p of todo) {
        const full = persona(rows.filter((r) => Number(r.author) === p.id));
        const value: CardPersona = { id: full.id, name: full.name, secondary: full.secondary, shape: full.shape };
        out[p.username] = value;
        const key = `${orgId}:${me.id}:${p.id}`;
        this.personaCache.delete(key);
        this.personaCache.set(key, { sig, at: Date.now(), value });
      }
      while (this.personaCache.size > MAX_PROFILES * 5) this.personaCache.delete(this.personaCache.keys().next().value!);
    }
    return out;
  }

  /** Changes whenever a card in the org is added, edited or deleted. */
  private async cardSignature(orgId: number) {
    const [r] = await this.db.query(
      `SELECT count(*)::int AS n,
              max(GREATEST(h."createdAt"::timestamptz, COALESCE(h."editedAt", 'epoch'::timestamptz))) AS m
       FROM homefeed h WHERE h."organizationId" = $1`,
      [orgId],
    );
    return `${r?.n ?? 0}:${r?.m ? new Date(r.m).getTime() : 0}`;
  }

  /** Changes whenever a call is made, remade or reopened in the org. */
  private async decisionSignature(orgId: number) {
    const [r] = await this.db.query(
      `SELECT count(*)::int AS n, max(d."decidedAt") AS m
       FROM converge_decision d JOIN linked_card_layer l ON l.id = d."layerId"
       WHERE l."organizationId" = $1`,
      [orgId],
    );
    return `${r?.n ?? 0}:${r?.m ? new Date(r.m).getTime() : 0}`;
  }

  /**
   * Everyone's ripples in the org as the viewer can see them, and who has
   * posted, for the comparison chip. Kept per viewer until a card or a
   * decision in the org changes (or 5 minutes, which picks up new readings).
   */
  private async orgStanding(orgId: number, viewerId: number, sig: string, cardSig: string) {
    const key = `${orgId}:${viewerId}`;
    const hit = this.orgCache.get(key);
    if (hit && hit.sig === sig && Date.now() - hit.at < PROFILE_TTL_MS) return hit;
    const [cards, edges, readings] = await Promise.all([
      this.db.query(
        `SELECT h.id, h."createdById" AS author, h."layerId", h.phase::text AS phase, NULL AS title, NULL AS roles, NULL AS space
         FROM homefeed h WHERE h."organizationId" = $1 AND h."createdById" IS NOT NULL AND ${cardVisibleTo('h', '$2::int')}`,
        [orgId, viewerId],
      ) as Promise<(CardRow & { author: number })[]>,
      this.allCitations(orgId, cardSig),
      this.db.query(
        `SELECT di."pointId", di.influences FROM decision_influence di
         JOIN linked_card_layer l ON l.id = di."layerId"
         WHERE l."organizationId" = $1 AND di.status = 'done'
           AND (di."pointId" = 'cards' OR EXISTS (
             SELECT 1 FROM converge_decision d WHERE d."layerId" = di."layerId" AND d."pointId" = di."pointId"))`,
        [orgId],
      ) as Promise<{ pointId: string; influences: { cardId: number; level: 1 | 2 | 3; decisionIds?: number[] }[] }[]>,
    ]);
    const rows = cards.map((c) => ({ ...c, id: Number(c.id), author: Number(c.author), layerId: c.layerId == null ? null : Number(c.layerId) }));
    const visible = new Set(rows.map((c) => c.id));
    // One decision per Converge call, and per group of decision cards the
    // viewer can see one of.
    const decisions: { influences: { cardId: number; level: 1 | 2 | 3 }[] }[] = [];
    for (const r of readings) {
      if (r.pointId !== 'cards') {
        decisions.push({ influences: r.influences ?? [] });
        continue;
      }
      const groups = new Map<string, typeof r.influences>();
      for (const f of r.influences ?? []) {
        const k = [...(f.decisionIds ?? [])].sort((a, b) => a - b).join(',');
        groups.set(k, [...(groups.get(k) ?? []), f]);
      }
      for (const fs of groups.values()) if ((fs[0].decisionIds ?? []).some((id) => visible.has(id))) decisions.push({ influences: fs });
    }
    const value = {
      sig,
      at: Date.now(),
      totals: orgRipples(rows, edges, decisions),
      contributors: new Set(rows.map((c) => c.author)),
    };
    this.orgCache.delete(key);
    this.orgCache.set(key, value);
    while (this.orgCache.size > MAX_PROFILES) this.orgCache.delete(this.orgCache.keys().next().value!);
    return value;
  }

  /** All of the org's @id citations, parsed once per card signature. */
  private async allCitations(orgId: number, sig: string): Promise<EdgeRow[]> {
    await this.visibleCitations(orgId, 0, sig, true);
    return this.edgeCache.get(orgId)?.edges ?? [];
  }

  /** The org's citations the viewer can see: parsed once per card signature. */
  private async visibleCitations(orgId: number, viewerId: number, sig: string, parseOnly = false): Promise<EdgeRow[]> {
    let all = this.edgeCache.get(orgId);
    if (!all || all.sig !== sig) {
      const rows = await this.db.query(
        `SELECT DISTINCT c.id AS "fromId", c."createdById" AS "fromUser",
                c."layerId" AS "fromLayer", c.phase::text AS "fromPhase",
                (m[1])::int AS "toId"
         FROM homefeed c
         CROSS JOIN LATERAL regexp_matches(
           concat_ws(' ', c.title, c.description, c.text, c.blocks::text), $2, 'g') AS m
         WHERE c."organizationId" = $1`,
        [orgId, REF],
      );
      all = {
        sig,
        edges: rows.map((r: EdgeRow) => ({
          ...r,
          fromId: Number(r.fromId),
          fromUser: Number(r.fromUser),
          fromLayer: r.fromLayer == null ? null : Number(r.fromLayer),
          toId: Number(r.toId),
        })),
      };
      this.edgeCache.delete(orgId);
      this.edgeCache.set(orgId, all);
      while (this.edgeCache.size > MAX_ORGS) this.edgeCache.delete(this.edgeCache.keys().next().value!);
    }
    if (parseOnly || !all.edges.length) return [];
    const citing = [...new Set(all.edges.map((e) => e.fromId))];
    const seen: { id: number }[] = await this.db.query(
      `SELECT h.id FROM homefeed h
       WHERE h.id = ANY($1::int[]) AND h."organizationId" = $2 AND ${cardVisibleTo('h', '$3::int')}`,
      [citing, orgId, viewerId],
    );
    const ok = new Set(seen.map((r) => Number(r.id)));
    return all.edges.filter((e) => ok.has(e.fromId));
  }

  /**
   * The decisions in the spaces their (visible) cards are in, each with the
   * AI's reading: Converge calls, and decisions recorded as cards (Decision
   * phase and Decision Rationale), which the AI reads per space and groups.
   * A card decision only counts if the viewer can see one of its cards.
   */
  private async decisions(orgId: number, layerIds: number[], viewerId: number): Promise<{ rows: DecisionRow[]; cardsReading: number }> {
    if (!layerIds.length) return { rows: [], cardsReading: 0 };
    const calls: (DecisionRow & DecisionRef)[] = await this.db.query(
      `SELECT d."layerId", d."pointId", d.position, d.reason, d."decidedBy", d."decidedAt", r.points
       FROM converge_decision d JOIN converge_reading r ON r."layerId" = d."layerId"
       WHERE d."layerId" = ANY($1::int[])`,
      [layerIds],
    );
    const [readings, cardReadings] = await Promise.all([this.influence.readings(orgId, calls), this.influence.cardReadings(orgId, layerIds)]);
    const rows: DecisionRow[] = calls.map((d) => ({ ...d, influence: readings.get(`${d.layerId}:${d.pointId}`) ?? null }));

    let cardsReading = 0;
    const done = [...cardReadings.values()].filter((r) => {
      if (r.status === 'pending') cardsReading++;
      return r.status === 'done' && r.influences.length;
    });
    const decIds = [...new Set(done.flatMap((r) => r.influences.flatMap((f) => f.decisionIds ?? [])))];
    const visible = new Set<number>(
      decIds.length
        ? (
            await this.db.query(
              `SELECT h.id FROM homefeed h WHERE h.id = ANY($1::int[]) AND h."organizationId" = $2 AND ${cardVisibleTo('h', '$3::int')}`,
              [decIds, orgId, viewerId],
            )
          ).map((r: { id: number }) => Number(r.id))
        : [],
    );
    for (const r of done) {
      // One decision per group of decision cards, as the AI grouped them.
      const groups = new Map<string, typeof r.influences>();
      for (const f of r.influences) {
        const key = [...(f.decisionIds ?? [])].sort((a, b) => a - b).join(',');
        groups.set(key, [...(groups.get(key) ?? []), f]);
      }
      for (const [key, fs] of groups) {
        if (!(fs[0].decisionIds ?? []).some((id) => visible.has(id))) continue;
        const pointId = `cards:${key}`;
        rows.push({
          layerId: Number(r.layerId),
          pointId,
          position: null,
          points: [{ id: pointId, question: fs[0].decision ?? 'A decision' }],
          influence: { status: 'done', influences: fs },
        });
      }
    }
    return { rows, cardsReading };
  }

  /** Cards they made and comments they wrote, per week, for 12 weeks. */
  private async activity(orgId: number, them: { id: number; username: string }, viewerId: number) {
    const rows: { wk: number; n: number }[] = await this.db.query(
      `SELECT floor(extract(epoch FROM (now() - x.at)) / 604800)::int AS wk, count(*)::int AS n
       FROM (
         SELECT h."createdAt"::timestamptz AS at FROM homefeed h
         WHERE h."organizationId" = $1 AND h."createdById" = $2
           AND h."createdAt" > now() - interval '84 days' AND ${cardVisibleTo('h', '$4::int')}
         UNION ALL
         SELECT c."createdAt" FROM comment c JOIN homefeed h ON h.id = c."homefeedItemId"
         WHERE h."organizationId" = $1 AND c.username = $3
           AND c."createdAt" > now() - interval '84 days' AND ${cardVisibleTo('h', '$4::int')}
       ) x GROUP BY 1`,
      [orgId, them.id, them.username, viewerId],
    );
    return rows;
  }
}
