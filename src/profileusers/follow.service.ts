// src/profileusers/follow.service.ts
//
// Following people in a workspace. The follower is always the signed-in
// user; both people must be active members. Lists only show active members,
// each with how they relate to the viewer (you follow them / they follow you).
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { NotificationService } from '../notification/notification.service';

export type PersonRow = {
  username: string;
  name: string | null;
  image: string | null;
  tagline: string | null;
  /** The viewer follows this person. */
  iFollow: boolean;
  /** This person follows the viewer. */
  followsMe: boolean;
  /** This is the viewer. */
  isMe: boolean;
};

@Injectable()
export class FollowService implements OnModuleInit {
  private readonly log = new Logger('Follow');

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly notifications: NotificationService,
  ) {}

  /** One-time copy of the old Follower/Following rows (idempotent). */
  async onModuleInit() {
    try {
      await this.db.query(`
        INSERT INTO follow ("organizationId", "followerId", "followeeId")
        SELECT DISTINCT org, fr, fe FROM (
          SELECT f."organizationId" AS org, f."userId" AS fr, u.id AS fe
            FROM following f JOIN profile_user u ON u.username = f.username
          UNION
          SELECT f."organizationId", u.id, f."userId"
            FROM follower f JOIN profile_user u ON u.username = f.username
        ) x
        WHERE org IS NOT NULL AND fr IS NOT NULL AND fe IS NOT NULL AND fr <> fe
        ON CONFLICT DO NOTHING`);
    } catch (e) {
      this.log.warn(`copying old follows skipped: ${(e as Error).message}`);
    }
  }

  private async member(orgId: number, username: string) {
    const [row] = await this.db.query(
      `SELECT u.id, u.username, u.name, u.image FROM organization_member m
       JOIN profile_user u ON u.id = m."userId"
       WHERE m."organizationId" = $1 AND u.username = $2 AND m."isActive"`,
      [orgId, username],
    );
    return row as
      | { id: number; username: string; name: string; image: string | null }
      | undefined;
  }

  async follow(orgId: number, me: string, target: string) {
    if (me === target)
      throw new BadRequestException("You can't follow yourself");
    const [a, b] = await Promise.all([
      this.member(orgId, me),
      this.member(orgId, target),
    ]);
    if (!a)
      throw new ForbiddenException('You are not a member of this workspace');
    if (!b) throw new NotFoundException('That person is not in this workspace');
    const inserted: unknown[] = await this.db.query(
      `INSERT INTO follow ("organizationId", "followerId", "followeeId") VALUES ($1, $2, $3)
       ON CONFLICT ON CONSTRAINT uq_follow_pair DO NOTHING RETURNING id`,
      [orgId, a.id, b.id],
    );
    // Notify once, when the follow is new.
    if (
      (Array.isArray(inserted[0])
        ? (inserted[0] as unknown[]).length
        : inserted.length) > 0
    )
      await this.notifications
        .createFollowNotification(orgId, a.id, b.id)
        .catch(() => undefined);
    return this.relationship(orgId, me, target);
  }

  async unfollow(orgId: number, me: string, target: string) {
    await this.db.query(
      `DELETE FROM follow f USING profile_user a, profile_user b
       WHERE f."organizationId" = $1 AND f."followerId" = a.id AND f."followeeId" = b.id
         AND a.username = $2 AND b.username = $3`,
      [orgId, me, target],
    );
    return this.relationship(orgId, me, target);
  }

  /** Stop someone following you. */
  async removeFollower(orgId: number, me: string, follower: string) {
    return this.unfollow(orgId, follower, me).then(() =>
      this.relationship(orgId, me, follower),
    );
  }

  /** Counts for a profile, and how it relates to the viewer. */
  async relationship(orgId: number, viewer: string, subject: string) {
    const [r] = await this.db.query(
      `WITH s AS (SELECT id FROM profile_user WHERE username = $2),
            v AS (SELECT id FROM profile_user WHERE username = $3),
            active AS (SELECT "userId" FROM organization_member WHERE "organizationId" = $1 AND "isActive")
       SELECT
         (SELECT count(*) FROM follow f WHERE f."organizationId" = $1 AND f."followeeId" = (SELECT id FROM s)
            AND f."followerId" IN (SELECT "userId" FROM active))::int AS followers,
         (SELECT count(*) FROM follow f WHERE f."organizationId" = $1 AND f."followerId" = (SELECT id FROM s)
            AND f."followeeId" IN (SELECT "userId" FROM active))::int AS following,
         EXISTS (SELECT 1 FROM follow f WHERE f."organizationId" = $1 AND f."followerId" = (SELECT id FROM v)
            AND f."followeeId" = (SELECT id FROM s)) AS "iFollow",
         EXISTS (SELECT 1 FROM follow f WHERE f."organizationId" = $1 AND f."followerId" = (SELECT id FROM s)
            AND f."followeeId" = (SELECT id FROM v)) AS "followsMe"`,
      [orgId, subject, viewer],
    );
    return {
      username: subject,
      followers: Number(r?.followers ?? 0),
      following: Number(r?.following ?? 0),
      iFollow: !!r?.iFollow,
      followsMe: !!r?.followsMe,
      isMe: viewer === subject,
    };
  }

  /**
   * Real activity numbers for a profile, counting only cards the viewer can
   * see: cards posted, and likes and comments those cards received.
   */
  async activity(orgId: number, viewer: string, subject: string) {
    const [r] = await this.db.query(
      `WITH mine AS (
         SELECT h.id, h.privacy, h.visibility, h."layerId"
         FROM homefeed h JOIN profile_user a ON a.id = h."createdById"
         WHERE h."organizationId" = $1 AND a.username = $2
       ), seen AS (
         SELECT m.id FROM mine m
         WHERE (($2 = $3) AND (
                 m."layerId" IS NULL
                 OR NOT EXISTS (SELECT 1 FROM linked_card_layer l WHERE l.id = m."layerId" AND l."isLocked")
                 OR EXISTS (SELECT 1 FROM layer_member lm JOIN profile_user v ON v.id = lm."userId"
                            WHERE lm."layerId" = m."layerId" AND v.username = $3 AND lm."isActive")))
            OR (m.privacy IS NOT TRUE AND m.visibility = 'org' AND (
                 m."layerId" IS NULL
                 OR NOT EXISTS (SELECT 1 FROM linked_card_layer l WHERE l.id = m."layerId" AND l."isLocked")
                 OR EXISTS (SELECT 1 FROM layer_member lm JOIN profile_user v ON v.id = lm."userId"
                            WHERE lm."layerId" = m."layerId" AND v.username = $3 AND lm."isActive")))
       )
       SELECT (SELECT count(*) FROM seen)::int AS posts,
              (SELECT count(*) FROM "like" l WHERE l."homefeedItemId" IN (SELECT id FROM seen))::int AS "likesReceived",
              (SELECT count(*) FROM comment c WHERE c."homefeedItemId" IN (SELECT id FROM seen))::int AS "commentsReceived"`,
      [orgId, subject, viewer],
    );
    return {
      posts: Number(r?.posts ?? 0),
      likesReceived: Number(r?.likesReceived ?? 0),
      commentsReceived: Number(r?.commentsReceived ?? 0),
    };
  }

  /** People following `subject` (or followed by), active members only. */
  async list(
    orgId: number,
    viewer: string,
    subject: string,
    which: 'followers' | 'following',
  ): Promise<PersonRow[]> {
    if (!(await this.member(orgId, subject)))
      throw new NotFoundException('That person is not in this workspace');
    const [mine, theirs] =
      which === 'followers'
        ? ['"followeeId"', '"followerId"']
        : ['"followerId"', '"followeeId"'];
    const rows = await this.db.query(
      `SELECT u.username, u.name, u.image, u.tagline,
         EXISTS (SELECT 1 FROM follow x JOIN profile_user v ON v.id = x."followerId"
                 WHERE x."organizationId" = $1 AND v.username = $3 AND x."followeeId" = u.id) AS "iFollow",
         EXISTS (SELECT 1 FROM follow x JOIN profile_user v ON v.id = x."followeeId"
                 WHERE x."organizationId" = $1 AND v.username = $3 AND x."followerId" = u.id) AS "followsMe"
       FROM follow f
       JOIN profile_user s ON s.id = f.${mine} AND s.username = $2
       JOIN profile_user u ON u.id = f.${theirs}
       JOIN organization_member m ON m."userId" = u.id AND m."organizationId" = $1 AND m."isActive"
       WHERE f."organizationId" = $1
       ORDER BY f."createdAt" DESC, f.id DESC`,
      [orgId, subject, viewer],
    );
    return rows.map((r: any) => ({
      ...r,
      iFollow: !!r.iFollow,
      followsMe: !!r.followsMe,
      isMe: r.username === viewer,
    }));
  }
}
