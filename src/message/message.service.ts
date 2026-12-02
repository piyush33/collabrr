// src/message/message.service.ts
//
// Direct messages between two people in a workspace. Anyone in the
// workspace can message anyone else in it; a guest only people they share a
// space with (and they only see those people anyway). Each side's "read up
// to" time drives unread dots and the inbox badge. Workspace scoped: the
// same two people have a separate conversation in each workspace.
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

const MAX = 4000;
type Person = { id: number; username: string; name: string; image: string | null; role: string };

@Injectable()
export class MessageService implements OnModuleInit {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /**
   * Conversations from before read tracking start as read (nobody could
   * open them then), so nobody gets a pile of old unread on day one.
   * Only touches rows where neither side has a read time yet.
   */
  async onModuleInit() {
    await this.db
      .query(
        `UPDATE conversation SET "user1ReadAt" = COALESCE("lastMessageAt", now()), "user2ReadAt" = COALESCE("lastMessageAt", now())
         WHERE "user1ReadAt" IS NULL AND "user2ReadAt" IS NULL`,
      )
      .catch((e: Error) => new Logger('Messages').warn(`marking old conversations read skipped: ${e.message}`));
  }

  private async member(orgId: number, username: string): Promise<Person | undefined> {
    const [p] = await this.db.query(
      `SELECT u.id, u.username, u.name, u.image, m.role FROM profile_user u
       JOIN organization_member m ON m."userId" = u.id AND m."organizationId" = $1 AND m."isActive"
       WHERE u.username = $2`,
      [orgId, username],
    );
    return p;
  }

  private async pair(orgId: number, me: string, other: string) {
    if (me === other) throw new BadRequestException("You can't message yourself");
    const [a, b] = await Promise.all([this.member(orgId, me), this.member(orgId, other)]);
    if (!a) throw new ForbiddenException('Not a member of this workspace');
    if (!b) throw new NotFoundException('That person is not in this workspace');
    if (a.role === 'guest' || b.role === 'guest') {
      const [shared] = await this.db.query(
        `SELECT 1 FROM layer_member x JOIN layer_member y ON y."layerId" = x."layerId"
         JOIN linked_card_layer l ON l.id = x."layerId" AND l."organizationId" = $3
         WHERE x."userId" = $1 AND y."userId" = $2 AND x."isActive" AND y."isActive" LIMIT 1`,
        [a.id, b.id, orgId],
      );
      if (!shared) throw new ForbiddenException('Guests can only message people in their spaces');
    }
    return { me: a, other: b };
  }

  private async convo(orgId: number, a: number, b: number) {
    const [lo, hi] = a < b ? [a, b] : [b, a];
    const [c] = await this.db.query(
      `SELECT id, "user1Id" AS u1 FROM conversation
       WHERE "organizationId" = $1 AND "layerId" IS NULL
         AND (("user1Id" = $2 AND "user2Id" = $3) OR ("user1Id" = $3 AND "user2Id" = $2))
       ORDER BY id LIMIT 1`,
      [orgId, lo, hi],
    );
    return c as { id: number; u1: number } | undefined;
  }

  private readCol(c: { u1: number }, uid: number) {
    return c.u1 === uid ? '"user1ReadAt"' : '"user2ReadAt"';
  }

  private shape(rows: any[], uid: number) {
    return rows.map((r) => ({ id: r.id, content: r.content, createdAt: r.createdAt, fromMe: r.senderId === uid }));
  }

  async send(orgId: number, me: string, to: string, content: unknown) {
    const text = typeof content === 'string' ? content.trim() : '';
    if (!text) throw new BadRequestException('Write a message first');
    if (text.length > MAX) throw new BadRequestException(`Keep it under ${MAX} characters`);
    const { me: a, other: b } = await this.pair(orgId, me, to);
    let c = await this.convo(orgId, a.id, b.id);
    if (!c) {
      const [lo, hi] = a.id < b.id ? [a.id, b.id] : [b.id, a.id];
      const [n] = await this.db.query(
        `INSERT INTO conversation ("organizationId", "user1Id", "user2Id") VALUES ($1, $2, $3) RETURNING id`,
        [orgId, lo, hi],
      );
      c = { id: n.id, u1: lo };
    }
    const [m] = await this.db.query(
      `INSERT INTO message ("senderId", "conversationId", content) VALUES ($1, $2, $3)
       RETURNING id, content, "createdAt", "senderId"`,
      [a.id, c.id, text],
    );
    await this.db.query(
      `UPDATE conversation SET "lastMessageAt" = $2, ${this.readCol(c, a.id)} = $2 WHERE id = $1`,
      [c.id, m.createdAt],
    );
    return this.shape([m], a.id)[0];
  }

  /** The conversation with someone, oldest first (50 before `before`). Marks it read. */
  async thread(orgId: number, me: string, other: string, before?: number) {
    const { me: a, other: b } = await this.pair(orgId, me, other);
    const person = { username: b.username, name: b.name, image: b.image };
    const c = await this.convo(orgId, a.id, b.id);
    if (!c) return { with: person, messages: [], hasMore: false };
    const rows = await this.db.query(
      `SELECT id, content, "createdAt", "senderId" FROM message
       WHERE "conversationId" = $1 AND ($2::int IS NULL OR id < $2)
       ORDER BY id DESC LIMIT 51`,
      [c.id, before ?? null],
    );
    if (!before)
      await this.db.query(`UPDATE conversation SET ${this.readCol(c, a.id)} = now() WHERE id = $1`, [c.id]);
    return { with: person, messages: this.shape(rows.slice(0, 50).reverse(), a.id), hasMore: rows.length > 50 };
  }

  /** My conversations, most recent first, with the last message and unread. */
  async inbox(orgId: number, me: string) {
    const a = await this.member(orgId, me);
    if (!a) throw new ForbiddenException('Not a member of this workspace');
    const rows = await this.db.query(
      `SELECT c.id, o.username, o.name, o.image, c."lastMessageAt",
         lm.content AS "lastContent", lm."senderId" = $2 AS "lastFromMe",
         (SELECT count(*) FROM message x WHERE x."conversationId" = c.id AND x."senderId" <> $2
            AND x."createdAt" > COALESCE(CASE WHEN c."user1Id" = $2 THEN c."user1ReadAt" ELSE c."user2ReadAt" END, 'epoch'))::int AS unread
       FROM conversation c
       JOIN profile_user o ON o.id = CASE WHEN c."user1Id" = $2 THEN c."user2Id" ELSE c."user1Id" END
       JOIN organization_member om ON om."userId" = o.id AND om."organizationId" = c."organizationId"
       LEFT JOIN LATERAL (SELECT content, "senderId" FROM message m WHERE m."conversationId" = c.id ORDER BY m.id DESC LIMIT 1) lm ON true
       WHERE c."organizationId" = $1 AND c."layerId" IS NULL AND $2 IN (c."user1Id", c."user2Id") AND lm.content IS NOT NULL
       ORDER BY c."lastMessageAt" DESC NULLS LAST
       LIMIT 100`,
      [orgId, a.id],
    );
    return rows.map((r: any) => ({
      with: { username: r.username, name: r.name, image: r.image },
      lastMessage: { content: r.lastContent, fromMe: !!r.lastFromMe, at: r.lastMessageAt },
      unread: r.unread,
    }));
  }

  /** How many conversations have something you haven't read. */
  async unread(orgId: number, me: string) {
    const list = await this.inbox(orgId, me);
    return { count: list.filter((c: { unread: number }) => c.unread > 0).length };
  }
}
