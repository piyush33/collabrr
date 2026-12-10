// src/homefeed/open-spaces.service.ts
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { cardVisibleTo } from '../common/visibility.sql';

/** A space has reached the Artifact stage once any card is here or later. */
const REACHED = ['artifact', 'documentation-narrative', 'task-execution', 'retro-learning'];
/** The arc before Artifact, in order, to say how far a space has got. */
const ARC = ['backlog', 'seed-initial-discuss', 'discovery-brainstorm', 'hypothesis-options', 'decision', 'specs-solutioning'];
/** Spaces quiet for longer than this drop off the list. */
const QUIET_DAYS = 90;
const MAX = 20;

export type OpenSpace = {
  layerId: number;
  /** A card in the space you can open (its newest), to link to the space. */
  cardId: number;
  topic: string | null;
  /** The furthest phase any card in the space has reached. */
  phase: string | null;
  cards: number;
  people: number;
  /** Cards you've posted there; 0 means you were tagged but haven't joined in. */
  yours: number;
  lastActivity: string;
};

@Injectable()
export class OpenSpacesService {
  constructor(private readonly db: DataSource) {}

  async forUser(orgId: number, username: string): Promise<OpenSpace[]> {
    const [me] = await this.db.query(`SELECT id FROM profile_user WHERE username = $1`, [username]);
    if (!me) return [];
    const rows: any[] = await this.db.query(
      `WITH mine AS (
         SELECT l.id, COALESCE(l.topic, l.title) AS topic,
                (SELECT count(*) FROM homefeed h WHERE h."layerId" = l.id AND h."createdById" = $2)::int AS yours,
                EXISTS (SELECT 1 FROM layer_member lm WHERE lm."layerId" = l.id AND lm."userId" = $2 AND lm."isActive") AS member,
                l."isLocked"
         FROM linked_card_layer l
         WHERE l."organizationId" = $1
       )
       SELECT m.id AS "layerId", m.yours,
              -- A new space has no topic until the topic sweep names it
              -- (every 10 minutes): show its first card's title meanwhile.
              COALESCE(m.topic,
                (SELECT COALESCE(NULLIF(trim(h.title), ''), NULLIF(left(trim(h.description), 80), '')) FROM homefeed h
                 WHERE h."layerId" = m.id AND ${cardVisibleTo('h', '$2::int')}
                 ORDER BY h."createdAt" ASC LIMIT 1)) AS topic,
              (SELECT h.id FROM homefeed h WHERE h."layerId" = m.id AND ${cardVisibleTo('h', '$2::int')}
               ORDER BY h."createdAt" DESC LIMIT 1) AS "cardId",
              (SELECT count(*) FROM homefeed h WHERE h."layerId" = m.id)::int AS cards,
              (SELECT count(DISTINCT h."createdById") FROM homefeed h WHERE h."layerId" = m.id)::int AS people,
              (SELECT array_agg(DISTINCT h.phase::text) FROM homefeed h WHERE h."layerId" = m.id AND h.phase IS NOT NULL) AS phases,
              (SELECT max(h."createdAt") FROM homefeed h WHERE h."layerId" = m.id) AS "lastActivity"
       FROM mine m
       WHERE (m.member OR m.yours > 0)
         AND (m."isLocked" IS NOT TRUE OR m.member)
         AND NOT EXISTS (SELECT 1 FROM homefeed h WHERE h."layerId" = m.id AND h.phase::text = ANY($3::text[]))`,
      [orgId, me.id, REACHED],
    );
    const cutoff = Date.now() - QUIET_DAYS * 86_400_000;
    return rows
      .filter((r) => r.cardId != null && r.lastActivity && new Date(r.lastActivity).getTime() > cutoff)
      .map((r) => {
        const phases: string[] = r.phases ?? [];
        const furthest = ARC.filter((p) => phases.includes(p)).pop() ?? null;
        return {
          layerId: Number(r.layerId),
          cardId: Number(r.cardId),
          topic: r.topic ?? null,
          phase: furthest,
          cards: Number(r.cards),
          people: Number(r.people),
          yours: Number(r.yours),
          lastActivity: new Date(r.lastActivity).toISOString(),
        };
      })
      // Where you were tagged but haven't joined in first, then the liveliest.
      .sort((a, b) => Number(a.yours > 0) - Number(b.yours > 0) || b.lastActivity.localeCompare(a.lastActivity))
      .slice(0, MAX);
  }
}
