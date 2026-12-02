// src/common/auth/access.guard.ts
//
// One guard for every request (registered as APP_GUARD):
//  1. A valid login token, unless the route is @Public().
//  2. @ActsAs(param): that URL param must be the signed-in user, so nobody
//     can act as someone else by putting their name in the URL.
//  3. Any route with :orgId needs an active membership of that workspace.
//  4. Any route with :layerId needs access to that space: a member of its
//     workspace, and for a locked space (or a guest) a member of the space.
// Services still apply finer rules (card visibility, ownership).
import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ACTS_AS, IS_PUBLIC, SKIP_ORG_CHECK } from './access.decorators';

@Injectable()
export class AccessGuard extends AuthGuard('jwt') {
  constructor(
    private readonly reflector: Reflector,
    @InjectDataSource() private readonly db: DataSource,
  ) {
    super();
  }

  private meta<T>(key: string, ctx: ExecutionContext): T | undefined {
    return this.reflector.getAllAndOverride<T>(key, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
  }

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.meta<boolean>(IS_PUBLIC, ctx)) return true;
    await (super.canActivate(ctx) as Promise<boolean>);

    const req = ctx.switchToHttp().getRequest();
    const me: string | undefined = req.user?.username;
    if (!me) throw new UnauthorizedException();
    const params: Record<string, string> = req.params ?? {};

    const acts = this.meta<{ params: string[]; any: boolean }>(ACTS_AS, ctx);
    if (acts) {
      const values = acts.params.map((p) => params[p]);
      const ok = acts.any ? values.includes(me) : values.every((v) => v === me);
      if (!ok) throw new ForbiddenException('You can only do this as yourself');
    }

    if (
      params.orgId !== undefined &&
      !this.meta<boolean>(SKIP_ORG_CHECK, ctx)
    ) {
      const orgId = Number(params.orgId);
      if (!Number.isInteger(orgId))
        throw new NotFoundException('Workspace not found');
      req.orgRole = await this.orgRole(orgId, me);
      if (!req.orgRole)
        throw new ForbiddenException('You are not a member of this workspace');
    }

    if (params.layerId !== undefined) {
      const layerId = Number(params.layerId);
      if (!Number.isInteger(layerId))
        throw new NotFoundException('Space not found');
      await this.assertSpace(
        layerId,
        me,
        params.orgId !== undefined ? Number(params.orgId) : null,
      );
    }
    return true;
  }

  private async orgRole(
    orgId: number,
    username: string,
  ): Promise<string | null> {
    const [row] = await this.db.query(
      `SELECT m.role FROM organization_member m
       JOIN profile_user u ON u.id = m."userId"
       WHERE m."organizationId" = $1 AND u.username = $2 AND m."isActive"`,
      [orgId, username],
    );
    return row?.role ?? null;
  }

  private async assertSpace(
    layerId: number,
    username: string,
    orgId: number | null,
  ) {
    const [layer] = await this.db.query(
      `SELECT "organizationId" AS org, "isLocked" AS locked FROM linked_card_layer WHERE id = $1`,
      [layerId],
    );
    if (!layer || (orgId !== null && layer.org !== orgId))
      throw new NotFoundException('Space not found');
    const role = await this.orgRole(layer.org, username);
    if (!role)
      throw new ForbiddenException('You are not a member of this workspace');
    if (layer.locked || role === 'guest') {
      const [m] = await this.db.query(
        `SELECT 1 FROM layer_member lm JOIN profile_user u ON u.id = lm."userId"
         WHERE lm."layerId" = $1 AND u.username = $2 AND lm."isActive"`,
        [layerId, username],
      );
      if (!m)
        throw new ForbiddenException('This space is locked to its members');
    }
  }
}
