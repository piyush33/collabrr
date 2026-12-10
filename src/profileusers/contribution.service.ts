// src/profileusers/contribution.service.ts
//
// Reads what a profile's contribution signals are built from. Everything is
// counted as the viewer can see it (cardVisibleTo), so a profile never
// reveals cards, spaces or decisions the viewer has no access to: two
// people may see slightly different numbers on the same profile.
import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { cardVisibleTo } from '../common/visibility.sql';
import { CardRow, DecisionRow, EdgeRow, persona, ripples, velocity } from './contribution';

// "@412" in a card's title, description, text or hybrid body, the same rule
// as the app (lib/blocks.ts): not inside a word or a URL path.
const REF = `(?:^|[^A-Za-z0-9_/])@([0-9]{1,9})(?![0-9A-Za-z_])`;

@Injectable()
export class ContributionService {
  constructor(private readonly db: DataSource) {}

  async forProfile(orgId: number, viewer: string, subject: string) {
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

    const cards: CardRow[] = await this.db.query(
      `SELECT h.id, h.title, h."roleTypes"::text[] AS roles, h.phase::text AS phase,
              h."layerId", COALESCE(l.topic, l.title) AS space
       FROM homefeed h LEFT JOIN linked_card_layer l ON l.id = h."layerId"
       WHERE h."organizationId" = $1 AND h."createdById" = $2 AND ${cardVisibleTo('h', '$3::int')}`,
      [orgId, them.id, me.id],
    );

    const [edges, decisions, weeks] = await Promise.all([
      cards.length ? this.citations(orgId, me.id) : Promise.resolve([] as EdgeRow[]),
      this.decisions([...new Set(cards.map((c) => c.layerId).filter((x): x is number => x != null))]),
      this.activity(orgId, them, me.id),
    ]);

    return {
      persona: persona(cards),
      velocity: velocity(weeks),
      ripples: ripples(cards, them.id, edges, decisions),
    };
  }

  /** Every @id citation between cards the viewer can see in this org. */
  private async citations(orgId: number, viewerId: number): Promise<EdgeRow[]> {
    const rows = await this.db.query(
      `SELECT DISTINCT c.id AS "fromId", c."createdById" AS "fromUser",
              c."roleTypes"::text[] AS "fromRoles", c.phase::text AS "fromPhase",
              (m[1])::int AS "toId"
       FROM homefeed c
       CROSS JOIN LATERAL regexp_matches(
         concat_ws(' ', c.title, c.description, c.text, c.blocks::text), $3, 'g') AS m
       WHERE c."organizationId" = $1 AND ${cardVisibleTo('c', '$2::int')}`,
      [orgId, viewerId, REF],
    );
    return rows.map((r: EdgeRow) => ({ ...r, fromId: Number(r.fromId), fromUser: Number(r.fromUser), toId: Number(r.toId) }));
  }

  /** Calls made in the spaces their (visible) cards are in. */
  private async decisions(layerIds: number[]): Promise<DecisionRow[]> {
    if (!layerIds.length) return [];
    return this.db.query(
      `SELECT d."layerId", d."pointId", d.position, r.points
       FROM converge_decision d JOIN converge_reading r ON r."layerId" = d."layerId"
       WHERE d."layerId" = ANY($1::int[])`,
      [layerIds],
    );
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
