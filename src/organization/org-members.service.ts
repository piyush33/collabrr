// src/organization/org-members.service.ts
//
// Who's in a workspace and with what role. Owners can do anything except
// leave the workspace without an owner; admins manage members and guests
// (not owners or other admins). Removing someone ends their workspace and
// space memberships; their cards stay.
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export type Role = 'owner' | 'admin' | 'member' | 'guest';
const ROLES: Role[] = ['owner', 'admin', 'member', 'guest'];
const RANK: Record<Role, number> = { owner: 3, admin: 2, member: 1, guest: 0 };

@Injectable()
export class OrgMembersService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  private async row(orgId: number, username: string) {
    const [r] = await this.db.query(
      `SELECT m.id, m.role, m."isActive", u.id AS uid FROM organization_member m
       JOIN profile_user u ON u.id = m."userId"
       WHERE m."organizationId" = $1 AND u.username = $2`,
      [orgId, username],
    );
    return r as
      | { id: number; role: Role; isActive: boolean; uid: number }
      | undefined;
  }

  private async owners(orgId: number) {
    const [r] = await this.db.query(
      `SELECT count(*)::int AS n FROM organization_member WHERE "organizationId" = $1 AND role = 'owner' AND "isActive"`,
      [orgId],
    );
    return r.n as number;
  }

  async list(orgId: number, viewer: string, q = '') {
    const rows = await this.db.query(
      `SELECT u.id, u.username, u.name, u.image, m.role, m."joinedAt"
       FROM organization_member m JOIN profile_user u ON u.id = m."userId"
       WHERE m."organizationId" = $1 AND m."isActive"
         AND ($2 = '' OR u.username ILIKE '%' || $2 || '%' OR u.name ILIKE '%' || $2 || '%')
         -- a guest sees themselves and the people in their spaces, not the whole workspace
         AND (NOT EXISTS (SELECT 1 FROM organization_member vm JOIN profile_user v ON v.id = vm."userId"
                          WHERE vm."organizationId" = $1 AND v.username = $3 AND vm.role = 'guest' AND vm."isActive")
              OR u.username = $3
              OR EXISTS (SELECT 1 FROM layer_member a JOIN layer_member b ON b."layerId" = a."layerId"
                         JOIN profile_user v ON v.id = a."userId"
                         JOIN linked_card_layer l ON l.id = a."layerId" AND l."organizationId" = $1
                         WHERE v.username = $3 AND b."userId" = u.id AND a."isActive" AND b."isActive"))
       ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'member' THEN 2 ELSE 3 END, lower(u.name), u.username
       LIMIT 500`,
      [orgId, q.trim(), viewer],
    );
    return rows.map((r: any) => ({ ...r, isMe: r.username === viewer }));
  }

  async setRole(orgId: number, actor: string, target: string, roleIn: unknown) {
    const role = String(roleIn) as Role;
    if (!ROLES.includes(role))
      throw new BadRequestException(
        'Role must be owner, admin, member or guest',
      );
    const [a, t] = await Promise.all([
      this.row(orgId, actor),
      this.row(orgId, target),
    ]);
    if (!a?.isActive || RANK[a.role] < RANK.admin)
      throw new ForbiddenException('Only owners and admins can change roles');
    if (!t?.isActive)
      throw new NotFoundException('That person is not in this workspace');
    if (
      a.role !== 'owner' &&
      (RANK[t.role] >= RANK.admin || RANK[role] >= RANK.admin)
    )
      throw new ForbiddenException(
        'Only an owner can change admins and owners',
      );
    if (
      t.role === 'owner' &&
      role !== 'owner' &&
      (await this.owners(orgId)) <= 1
    )
      throw new BadRequestException(
        'A workspace needs an owner. Make someone else an owner first.',
      );
    await this.db.query(
      `UPDATE organization_member SET role = $2 WHERE id = $1`,
      [t.id, role],
    );
    return { username: target, role };
  }

  private async deactivate(orgId: number, uid: number, memberId: number) {
    await this.db.query(
      `UPDATE organization_member SET "isActive" = false WHERE id = $1`,
      [memberId],
    );
    await this.db.query(
      `UPDATE layer_member SET "isActive" = false
       WHERE "userId" = $1 AND "layerId" IN (SELECT id FROM linked_card_layer WHERE "organizationId" = $2)`,
      [uid, orgId],
    );
  }

  async remove(orgId: number, actor: string, target: string) {
    if (actor === target)
      throw new BadRequestException('To leave, use Leave workspace');
    const [a, t] = await Promise.all([
      this.row(orgId, actor),
      this.row(orgId, target),
    ]);
    if (!a?.isActive || RANK[a.role] < RANK.admin)
      throw new ForbiddenException('Only owners and admins can remove people');
    if (!t?.isActive)
      throw new NotFoundException('That person is not in this workspace');
    if (a.role !== 'owner' && RANK[t.role] >= RANK.admin)
      throw new ForbiddenException(
        'Only an owner can remove admins and owners',
      );
    if (t.role === 'owner' && (await this.owners(orgId)) <= 1)
      throw new BadRequestException('A workspace needs an owner.');
    await this.deactivate(orgId, t.uid, t.id);
    return { username: target, removed: true };
  }

  async leave(orgId: number, me: string) {
    const m = await this.row(orgId, me);
    if (!m?.isActive) return { left: true };
    if (m.role === 'owner' && (await this.owners(orgId)) <= 1)
      throw new BadRequestException(
        "You're the only owner. Make someone else an owner before leaving.",
      );
    await this.deactivate(orgId, m.uid, m.id);
    return { left: true };
  }

  /** Name, join policy and allowed domains. Owners and admins. */
  async updateSettings(
    orgId: number,
    actor: string,
    body: Record<string, unknown>,
  ) {
    const a = await this.row(orgId, actor);
    if (!a?.isActive || RANK[a.role] < RANK.admin)
      throw new ForbiddenException(
        'Only owners and admins can change workspace settings',
      );
    const sets: string[] = [];
    const args: unknown[] = [orgId];
    if ('name' in body) {
      const name = String(body.name ?? '').trim();
      if (!name || name.length > 80)
        throw new BadRequestException('Name must be 1 to 80 characters');
      args.push(name);
      sets.push(`name = $${args.length}`);
    }
    if ('joinPolicy' in body) {
      const p = String(body.joinPolicy);
      if (!['invite', 'domain', 'open'].includes(p))
        throw new BadRequestException(
          'Join policy must be invite, domain or open',
        );
      args.push(p);
      sets.push(`"joinPolicy" = $${args.length}`);
    }
    if ('allowedDomains' in body) {
      const list = (
        Array.isArray(body.allowedDomains)
          ? body.allowedDomains
          : String(body.allowedDomains ?? '').split(/[\s,]+/)
      )
        .map((d) => String(d).trim().toLowerCase().replace(/^@/, ''))
        .filter(Boolean);
      if (list.some((d) => !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)))
        throw new BadRequestException('Domains look like example.com');
      if (
        list.some((d) =>
          /^(gmail|googlemail|yahoo|outlook|hotmail|icloud|proton(mail)?)\.[a-z.]+$/.test(
            d,
          ),
        )
      )
        throw new BadRequestException(
          "Public email domains (like gmail.com) can't be used: anyone could join",
        );
      args.push(list);
      sets.push(`"allowedDomains" = $${args.length}`);
    }
    if (sets.length)
      await this.db.query(
        `UPDATE organization SET ${sets.join(', ')} WHERE id = $1`,
        args,
      );
    const [org] = await this.db.query(
      `SELECT id, name, slug, "joinPolicy", "allowedDomains" FROM organization WHERE id = $1`,
      [orgId],
    );
    return org;
  }

  async settings(orgId: number) {
    const [org] = await this.db.query(
      `SELECT id, name, slug, "joinPolicy", "allowedDomains" FROM organization WHERE id = $1`,
      [orgId],
    );
    return org;
  }
}
