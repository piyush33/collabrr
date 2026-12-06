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
exports.SpaceMembersService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const notification_service_1 = require("../notification/notification.service");
let SpaceMembersService = class SpaceMembersService {
    constructor(db, notifications) {
        this.db = db;
        this.notifications = notifications;
    }
    async ctx(orgId, layerId, username) {
        const [r] = await this.db.query(`SELECT l.id, l."isLocked" AS locked, l."createdById" AS creator, u.id AS uid, m.role AS "orgRole",
         EXISTS (SELECT 1 FROM layer_member lm WHERE lm."layerId" = l.id AND lm."userId" = u.id AND lm."isActive") AS member
       FROM linked_card_layer l
       JOIN profile_user u ON u.username = $3
       LEFT JOIN organization_member m ON m."organizationId" = l."organizationId" AND m."userId" = u.id AND m."isActive"
       WHERE l.id = $2 AND l."organizationId" = $1`, [orgId, layerId, username]);
        if (!r)
            throw new common_1.NotFoundException('Space not found');
        return {
            ...r,
            canManage: r.creator === r.uid || r.orgRole === 'owner' || r.orgRole === 'admin',
        };
    }
    async access(orgId, layerId, username) {
        const c = await this.ctx(orgId, layerId, username);
        return {
            isLocked: !!c.locked,
            isMember: !!c.member,
            canManage: c.canManage,
            canInvite: c.canManage || !!c.member,
        };
    }
    async list(orgId, layerId, viewer) {
        const c = await this.ctx(orgId, layerId, viewer);
        const rows = await this.db.query(`SELECT u.username, u.name, u.image, (u.id = $3) AS "isCreator", om.role AS "orgRole", lm."canDecide" AS "canDecide"
       FROM layer_member lm JOIN profile_user u ON u.id = lm."userId"
       JOIN organization_member om ON om."userId" = u.id AND om."organizationId" = $1 AND om."isActive"
       WHERE lm."layerId" = $2 AND lm."isActive"
       ORDER BY (u.id = $3) DESC, lower(u.name)`, [orgId, layerId, c.creator ?? -1]);
        return rows.map((r) => ({ ...r, isMe: r.username === viewer }));
    }
    async setMember(layerId, uid, active) {
        await this.db
            .query(`INSERT INTO layer_member ("layerId", "userId", "isActive") VALUES ($1, $2, $3)
       ON CONFLICT ("layerId", "userId") DO UPDATE SET "isActive" = EXCLUDED."isActive"`, [layerId, uid, active])
            .catch(async () => {
            const r = await this.db.query(`UPDATE layer_member SET "isActive" = $3 WHERE "layerId" = $1 AND "userId" = $2 RETURNING id`, [layerId, uid, active]);
            const n = Array.isArray(r[0]) ? r[0].length : r.length;
            if (!n && active)
                await this.db.query(`INSERT INTO layer_member ("layerId", "userId", "isActive") VALUES ($1, $2, true)`, [layerId, uid]);
        });
    }
    async add(orgId, layerId, actor, target) {
        const c = await this.ctx(orgId, layerId, actor);
        if (!c.member && !c.canManage)
            throw new common_1.ForbiddenException('Only members of this space can add people');
        const [t] = await this.db.query(`SELECT u.id FROM organization_member m JOIN profile_user u ON u.id = m."userId"
       WHERE m."organizationId" = $1 AND u.username = $2 AND m."isActive"`, [orgId, target]);
        if (!t)
            throw new common_1.NotFoundException('That person is not in this workspace. Invite them by email instead.');
        await this.setMember(layerId, t.id, true);
        await this.notifications
            .createSpaceAddedNotification(orgId, layerId, c.uid, t.id)
            .catch(() => undefined);
        return this.list(orgId, layerId, actor);
    }
    async setDecider(orgId, layerId, actor, target, on) {
        const c = await this.ctx(orgId, layerId, actor);
        if (!c.canManage)
            throw new common_1.ForbiddenException("Only the space's creator or a workspace admin can choose who decides");
        const r = await this.db.query(`UPDATE layer_member lm SET "canDecide" = $3
       FROM profile_user u
       WHERE lm."userId" = u.id AND lm."layerId" = $1 AND u.username = $2 AND lm."isActive"
       RETURNING lm.id`, [layerId, target, !!on]);
        const n = Array.isArray(r[0]) ? r[0].length : r.length;
        if (!n)
            throw new common_1.NotFoundException('That person is not a member of this space');
        return this.list(orgId, layerId, actor);
    }
    async remove(orgId, layerId, actor, target) {
        const c = await this.ctx(orgId, layerId, actor);
        const [t] = await this.db.query(`SELECT id FROM profile_user WHERE username = $1`, [target]);
        if (!t)
            throw new common_1.NotFoundException('Not found');
        if (actor !== target && !c.canManage)
            throw new common_1.ForbiddenException('Only the space creator or a workspace admin can remove people');
        if (t.id === c.creator &&
            actor !== target &&
            !['owner', 'admin'].includes(c.orgRole ?? ''))
            throw new common_1.ForbiddenException("The space's creator can only be removed by a workspace admin");
        await this.setMember(layerId, t.id, false);
        return { username: target, removed: true };
    }
    async setLocked(orgId, layerId, actor, locked) {
        if (typeof locked !== 'boolean')
            throw new common_1.BadRequestException('locked must be true or false');
        const c = await this.ctx(orgId, layerId, actor);
        if (!c.canManage)
            throw new common_1.ForbiddenException('Only the space creator or a workspace admin can lock or unlock it');
        if (locked) {
            const authors = await this.db.query(`SELECT DISTINCT h."createdById" AS id FROM homefeed h
         JOIN organization_member m ON m."userId" = h."createdById" AND m."organizationId" = $1 AND m."isActive"
         WHERE h."layerId" = $2 AND h."createdById" IS NOT NULL`, [orgId, layerId]);
            for (const id of new Set([
                c.uid,
                ...(c.creator ? [c.creator] : []),
                ...authors.map((a) => a.id),
            ]))
                await this.setMember(layerId, id, true);
        }
        await this.db.query(`UPDATE linked_card_layer SET "isLocked" = $2 WHERE id = $1`, [layerId, locked]);
        return this.access(orgId, layerId, actor);
    }
};
exports.SpaceMembersService = SpaceMembersService;
exports.SpaceMembersService = SpaceMembersService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectDataSource)()),
    __metadata("design:paramtypes", [typeorm_2.DataSource,
        notification_service_1.NotificationService])
], SpaceMembersService);
//# sourceMappingURL=space-members.service.js.map