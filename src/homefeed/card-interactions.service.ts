// src/homefeed/card-interactions.service.ts
//
// Likes, saves and reposts live on the card, one row per person per card.
// (They used to be written twice: on the card and on a profile copy, by two
// separate browser calls that could disagree.) Setting one is idempotent:
// liking twice or unliking something you never liked is fine. Profile tabs
// (Liked / Saved / Reposted) and counts read these same rows.
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { NotificationService } from '../notification/notification.service';
import { HomefeedService } from './homefeed.service';

export type Kind = 'like' | 'save' | 'repost';
const TABLE: Record<Kind, string> = {
  like: '"like"',
  save: 'save',
  repost: 'repost',
};

export type CardStats = {
  id: number;
  likes: number;
  reposts: number;
  comments: number;
  liked: boolean;
  saved: boolean;
  reposted: boolean;
};

@Injectable()
export class CardInteractionsService implements OnModuleInit {
  private readonly log = new Logger('Interactions');

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly cards: HomefeedService,
    private readonly notifications: NotificationService,
  ) {}

  /** One-time: give old profile-copy rows a card row (idempotent). */
  async onModuleInit() {
    for (const k of Object.keys(TABLE) as Kind[]) {
      try {
        await this.db.query(`
          INSERT INTO ${TABLE[k]} ("userId", "homefeedItemId", "organizationId")
          SELECT DISTINCT x."userId", p."homefeedItemId", h."organizationId"
          FROM ${TABLE[k]} x
          JOIN profile_feed_item p ON p.id = x."feedItemId"
          JOIN homefeed h ON h.id = p."homefeedItemId"
          WHERE x."homefeedItemId" IS NULL AND x."userId" IS NOT NULL
          ON CONFLICT DO NOTHING`);
      } catch (e) {
        this.log.warn(
          `${k}: copying old rows skipped: ${(e as Error).message}`,
        );
      }
    }
  }

  private async userId(username: string): Promise<number> {
    const [u] = await this.db.query(
      `SELECT id FROM profile_user WHERE username = $1`,
      [username],
    );
    return u?.id;
  }

  /** Turn a like/save/repost on or off for a card the user can see. */
  async set(kind: Kind, cardId: number, username: string, on: boolean) {
    const card = await this.cards.assertCanSeeCard(cardId, username);
    const uid = await this.userId(username);
    if (on) {
      const inserted: unknown[] = await this.db.query(
        `INSERT INTO ${TABLE[kind]} ("userId", "homefeedItemId", "organizationId", "createdAt")
         VALUES ($1, $2, $3, now()) ON CONFLICT DO NOTHING RETURNING id`,
        [uid, cardId, card.organization.id],
      );
      const isNew =
        (Array.isArray(inserted[0]) ? (inserted[0] as unknown[]) : inserted)
          .length > 0;
      if (isNew && kind !== 'save') {
        const actor = { id: uid, username } as any;
        await (
          kind === 'like'
            ? this.notifications.createLikeNotification(actor, card)
            : this.notifications.createRepostNotification(actor, card)
        ).catch(() => undefined);
      }
    } else {
      await this.db.query(
        `DELETE FROM ${TABLE[kind]} WHERE "userId" = $1 AND "homefeedItemId" = $2`,
        [uid, cardId],
      );
    }
    return (await this.stats(card.organization.id, username, [cardId]))[0];
  }

  async has(kind: Kind, cardId: number, username: string) {
    await this.cards.assertCanSeeCard(cardId, username);
    const [r] = await this.db.query(
      `SELECT 1 FROM ${TABLE[kind]} x JOIN profile_user u ON u.id = x."userId"
       WHERE u.username = $1 AND x."homefeedItemId" = $2`,
      [username, cardId],
    );
    return !!r;
  }

  /** Real counts and your own state, for cards you can see (others are left out). */
  async stats(
    orgId: number,
    username: string,
    ids: number[],
  ): Promise<CardStats[]> {
    const visible = [
      ...(await this.cards.visibleCardIds(orgId, username, ids)),
    ];
    if (!visible.length) return [];
    const rows = await this.db.query(
      `SELECT h.id,
         (SELECT count(*) FROM "like" l WHERE l."homefeedItemId" = h.id)::int AS likes,
         (SELECT count(*) FROM repost r WHERE r."homefeedItemId" = h.id)::int AS reposts,
         ((SELECT count(*) FROM comment c WHERE c."homefeedItemId" = h.id)
           + (SELECT count(*) FROM reply rp JOIN comment c ON c.id = rp."commentId" WHERE c."homefeedItemId" = h.id))::int AS comments,
         EXISTS (SELECT 1 FROM "like" l WHERE l."homefeedItemId" = h.id AND l."userId" = me.id) AS liked,
         EXISTS (SELECT 1 FROM save s WHERE s."homefeedItemId" = h.id AND s."userId" = me.id) AS saved,
         EXISTS (SELECT 1 FROM repost r WHERE r."homefeedItemId" = h.id AND r."userId" = me.id) AS reposted
       FROM homefeed h, (SELECT id FROM profile_user WHERE username = $2) me
       WHERE h.id = ANY($1)`,
      [visible, username],
    );
    return rows.map((r: any) => ({
      ...r,
      liked: !!r.liked,
      saved: !!r.saved,
      reposted: !!r.reposted,
    }));
  }

  /** Who liked or reposted a card (saves are private). */
  async people(kind: 'like' | 'repost', cardId: number, username: string) {
    await this.cards.assertCanSeeCard(cardId, username);
    return this.db.query(
      `SELECT u.username, u.name, u.image FROM ${TABLE[kind]} x
       JOIN profile_user u ON u.id = x."userId"
       WHERE x."homefeedItemId" = $1 ORDER BY x.id DESC LIMIT 200`,
      [cardId],
    );
  }

  /** Card ids a person liked / saved / reposted in a workspace, newest first. */
  async cardIdsFor(
    kind: Kind,
    orgId: number,
    username: string,
  ): Promise<number[]> {
    const rows = await this.db.query(
      `SELECT x."homefeedItemId" AS id FROM ${TABLE[kind]} x
       JOIN profile_user u ON u.id = x."userId"
       JOIN homefeed h ON h.id = x."homefeedItemId"
       WHERE u.username = $1 AND h."organizationId" = $2
       ORDER BY x.id DESC`,
      [username, orgId],
    );
    return rows.map((r: { id: number }) => Number(r.id));
  }
}
