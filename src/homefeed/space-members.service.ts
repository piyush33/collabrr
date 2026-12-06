// src/homefeed/space-members.service.ts
//
// Who's in a space, and locking it. A locked space is visible to its
// members only (AccessGuard and the card visibility rules enforce that).
// The space's creator and workspace owners/admins manage it; any member of
// a space can add someone from the workspace; anyone can leave.
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { NotificationService } from '../notification/notification.service';

@Injectable()
export class SpaceMembersService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly notifications: NotificationService,
  ) {}

  private async ctx(orgId: number, layerId: number, username: string) {
    const [r] = await this.db.query(
      `SELECT l.id, l."isLocked" AS locked, l."createdById" AS creator, u.id AS uid, m.role AS "orgRole",
         EXISTS (SELECT 1 FROM layer_member lm WHERE lm."layerId" = l.id AND lm."userId" = u.id AND lm."isActive") AS member
       FROM linked_card_layer l
       JOIN profile_user u ON u.username = $3
       LEFT JOIN organization_member m ON m."organizationId" = l."organizationId" AND m."userId" = u.id AND m."isActive"
       WHERE l.id = $2 AND l."organizationId" = $1`,
      [orgId, layerId, username],
    );
    if (!r) throw new NotFoundException('Space not found');
    return {
      ...r,
      canManage:
        r.creator === r.uid || r.orgRole === 'owner' || r.orgRole === 'admin',
    } as {
      id: number;
      locked: boolean;
      creator: number | null;
      uid: number;
      orgRole: string | null;
      member: boolean;
      canManage: boolean;
    };
  }

  async access(orgId: number, layerId: number, username: string) {
    const c = await this.ctx(orgId, layerId, username);
    return {
      isLocked: !!c.locked,
      isMember: !!c.member,
      canManage: c.canManage,
      canInvite: c.canManage || !!c.member,
    };
  }

  async list(orgId: number, layerId: number, viewer: string) {
    const c = await this.ctx(orgId, layerId, viewer);
    const rows = await this.db.query(
      `SELECT u.username, u.name, u.image, (u.id = $3) AS "isCreator", om.role AS "orgRole", lm."canDecide" AS "canDecide"
       FROM layer_member lm JOIN profile_user u ON u.id = lm."userId"
       JOIN organization_member om ON om."userId" = u.id AND om."organizationId" = $1 AND om."isActive"
       WHERE lm."layerId" = $2 AND lm."isActive"
       ORDER BY (u.id = $3) DESC, lower(u.name)`,
      [orgId, layerId, c.creator ?? -1],
    );
    return rows.map((r: any) => ({ ...r, isMe: r.username === viewer }));
  }

  private async setMember(layerId: number, uid: number, active: boolean) {
    await this.db
      .query(
        `INSERT INTO layer_member ("layerId", "userId", "isActive") VALUES ($1, $2, $3)
       ON CONFLICT ("layerId", "userId") DO UPDATE SET "isActive" = EXCLUDED."isActive"`,
        [layerId, uid, active],
      )
      .catch(async () => {
        // No unique constraint to lean on: update, else insert.
        const r = await this.db.query(
          `UPDATE layer_member SET "isActive" = $3 WHERE "layerId" = $1 AND "userId" = $2 RETURNING id`,
          [layerId, uid, active],
        );
        const n = Array.isArray(r[0]) ? r[0].length : r.length;
        if (!n && active)
          await this.db.query(
            `INSERT INTO layer_member ("layerId", "userId", "isActive") VALUES ($1, $2, true)`,
            [layerId, uid],
          );
      });
  }

  /** Add someone from the workspace (any space member, or a manager). */
  async add(orgId: number, layerId: number, actor: string, target: string) {
    const c = await this.ctx(orgId, layerId, actor);
    if (!c.member && !c.canManage)
      throw new ForbiddenException('Only members of this space can add people');
    const [t] = await this.db.query(
      `SELECT u.id FROM organization_member m JOIN profile_user u ON u.id = m."userId"
       WHERE m."organizationId" = $1 AND u.username = $2 AND m."isActive"`,
      [orgId, target],
    );
    if (!t)
      throw new NotFoundException(
        'That person is not in this workspace. Invite them by email instead.',
      );
    await this.setMember(layerId, t.id, true);
    await this.notifications
      .createSpaceAddedNotification(orgId, layerId, c.uid, t.id)
      .catch(() => undefined);
    return this.list(orgId, layerId, actor);
  }

  /** Remove someone (managers), or leave yourself. */
  /**
   * Let a member make the call on convergence points (or stop them). The
   * space's creator and workspace admins can; they always can decide anyway.
   */
  async setDecider(
    orgId: number,
    layerId: number,
    actor: string,
    target: string,
    on: unknown,
  ) {
    const c = await this.ctx(orgId, layerId, actor);
    if (!c.canManage)
      throw new ForbiddenException(
        "Only the space's creator or a workspace admin can choose who decides",
      );
    const r = await this.db.query(
      `UPDATE layer_member lm SET "canDecide" = $3
       FROM profile_user u
       WHERE lm."userId" = u.id AND lm."layerId" = $1 AND u.username = $2 AND lm."isActive"
       RETURNING lm.id`,
      [layerId, target, !!on],
    );
    const n = Array.isArray(r[0]) ? r[0].length : r.length;
    if (!n)
      throw new NotFoundException('That person is not a member of this space');
    return this.list(orgId, layerId, actor);
  }

  async remove(orgId: number, layerId: number, actor: string, target: string) {
    const c = await this.ctx(orgId, layerId, actor);
    const [t] = await this.db.query(
      `SELECT id FROM profile_user WHERE username = $1`,
      [target],
    );
    if (!t) throw new NotFoundException('Not found');
    if (actor !== target && !c.canManage)
      throw new ForbiddenException(
        'Only the space creator or a workspace admin can remove people',
      );
    if (
      t.id === c.creator &&
      actor !== target &&
      !['owner', 'admin'].includes(c.orgRole ?? '')
    )
      throw new ForbiddenException(
        "The space's creator can only be removed by a workspace admin",
      );
    await this.setMember(layerId, t.id, false);
    return { username: target, removed: true };
  }

  /**
   * Lock (members only) or unlock (whole workspace). Locking makes everyone
   * who already posted here a member, so nobody loses their own cards.
   */
  async setLocked(
    orgId: number,
    layerId: number,
    actor: string,
    locked: unknown,
  ) {
    if (typeof locked !== 'boolean')
      throw new BadRequestException('locked must be true or false');
    const c = await this.ctx(orgId, layerId, actor);
    if (!c.canManage)
      throw new ForbiddenException(
        'Only the space creator or a workspace admin can lock or unlock it',
      );
    if (locked) {
      const authors = await this.db.query(
        `SELECT DISTINCT h."createdById" AS id FROM homefeed h
         JOIN organization_member m ON m."userId" = h."createdById" AND m."organizationId" = $1 AND m."isActive"
         WHERE h."layerId" = $2 AND h."createdById" IS NOT NULL`,
        [orgId, layerId],
      );
      for (const id of new Set([
        c.uid,
        ...(c.creator ? [c.creator] : []),
        ...authors.map((a: { id: number }) => a.id),
      ]))
        await this.setMember(layerId, id, true);
    }
    await this.db.query(
      `UPDATE linked_card_layer SET "isLocked" = $2 WHERE id = $1`,
      [layerId, locked],
    );
    return this.access(orgId, layerId, actor);
  }
}
