"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AccessGuard = void 0;
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const passport_1 = require("@nestjs/passport");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const access_decorators_1 = require("./access.decorators");
let AccessGuard = class AccessGuard extends (0, passport_1.AuthGuard)('jwt') {
    constructor(reflector, db) {
        super();
        this.reflector = reflector;
        this.db = db;
    }
    meta(key, ctx) {
        return this.reflector.getAllAndOverride(key, [
            ctx.getHandler(),
            ctx.getClass(),
        ]);
    }
    async canActivate(ctx) {
        if (this.meta(access_decorators_1.IS_PUBLIC, ctx))
            return true;
        await super.canActivate(ctx);
        const req = ctx.switchToHttp().getRequest();
        const me = req.user?.username;
        if (!me)
            throw new common_1.UnauthorizedException();
        const params = req.params ?? {};
        const acts = this.meta(access_decorators_1.ACTS_AS, ctx);
        if (acts) {
            const values = acts.params.map((p) => params[p]);
            const ok = acts.any ? values.includes(me) : values.every((v) => v === me);
            if (!ok)
                throw new common_1.ForbiddenException('You can only do this as yourself');
        }
        if (params.orgId !== undefined &&
            !this.meta(access_decorators_1.SKIP_ORG_CHECK, ctx)) {
            const orgId = Number(params.orgId);
            if (!Number.isInteger(orgId))
                throw new common_1.NotFoundException('Workspace not found');
            req.orgRole = await this.orgRole(orgId, me);
            if (!req.orgRole)
                throw new common_1.ForbiddenException('You are not a member of this workspace');
        }
        if (params.layerId !== undefined) {
            const layerId = Number(params.layerId);
            if (!Number.isInteger(layerId))
                throw new common_1.NotFoundException('Space not found');
            await this.assertSpace(layerId, me, params.orgId !== undefined ? Number(params.orgId) : null);
        }
        return true;
    }
    async orgRole(orgId, username) {
        const [row] = await this.db.query(`SELECT m.role FROM organization_member m
       JOIN profile_user u ON u.id = m."userId"
       WHERE m."organizationId" = $1 AND u.username = $2 AND m."isActive"`, [orgId, username]);
        return row?.role ?? null;
    }
    async assertSpace(layerId, username, orgId) {
        const [layer] = await this.db.query(`SELECT "organizationId" AS org, "isLocked" AS locked FROM linked_card_layer WHERE id = $1`, [layerId]);
        if (!layer || (orgId !== null && layer.org !== orgId))
            throw new common_1.NotFoundException('Space not found');
        const role = await this.orgRole(layer.org, username);
        if (!role)
            throw new common_1.ForbiddenException('You are not a member of this workspace');
        if (layer.locked || role === 'guest') {
            const [m] = await this.db.query(`SELECT 1 FROM layer_member lm JOIN profile_user u ON u.id = lm."userId"
         WHERE lm."layerId" = $1 AND u.username = $2 AND lm."isActive"`, [layerId, username]);
            if (!m)
                throw new common_1.ForbiddenException('This space is locked to its members');
        }
    }
};
exports.AccessGuard = AccessGuard;
exports.AccessGuard = AccessGuard = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, typeorm_1.InjectDataSource)()),
    __metadata("design:paramtypes", [core_1.Reflector,
        typeorm_2.DataSource])
], AccessGuard);
//# sourceMappingURL=access.guard.js.map