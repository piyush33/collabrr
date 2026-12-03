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
exports.FollowService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const notification_service_1 = require("../notification/notification.service");
let FollowService = class FollowService {
    constructor(db, notifications) {
        this.db = db;
        this.notifications = notifications;
        this.log = new common_1.Logger('Follow');
    }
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
        }
        catch (e) {
            this.log.warn(`copying old follows skipped: ${e.message}`);
        }
    }
    async member(orgId, username) {
        const [row] = await this.db.query(`SELECT u.id, u.username, u.name, u.image FROM organization_member m
       JOIN profile_user u ON u.id = m."userId"
       WHERE m."organizationId" = $1 AND u.username = $2 AND m."isActive"`, [orgId, username]);
        return row;
    }
    async follow(orgId, me, target) {
        if (me === target)
            throw new common_1.BadRequestException("You can't follow yourself");
        const [a, b] = await Promise.all([
            this.member(orgId, me),
            this.member(orgId, target),
        ]);
        if (!a)
            throw new common_1.ForbiddenException('You are not a member of this workspace');
        if (!b)
            throw new common_1.NotFoundException('That person is not in this workspace');
        const inserted = await this.db.query(`INSERT INTO follow ("organizationId", "followerId", "followeeId") VALUES ($1, $2, $3)
       ON CONFLICT ON CONSTRAINT uq_follow_pair DO NOTHING RETURNING id`, [orgId, a.id, b.id]);
        if ((Array.isArray(inserted[0])
            ? inserted[0].length
            : inserted.length) > 0)
            await this.notifications
                .createFollowNotification(orgId, a.id, b.id)
                .catch(() => undefined);
        return this.relationship(orgId, me, target);
    }
    async unfollow(orgId, me, target) {
        await this.db.query(`DELETE FROM follow f USING profile_user a, profile_user b
       WHERE f."organizationId" = $1 AND f."followerId" = a.id AND f."followeeId" = b.id
         AND a.username = $2 AND b.username = $3`, [orgId, me, target]);
        return this.relationship(orgId, me, target);
    }
    async removeFollower(orgId, me, follower) {
        return this.unfollow(orgId, follower, me).then(() => this.relationship(orgId, me, follower));
    }
    async relationship(orgId, viewer, subject) {
        const [r] = await this.db.query(`WITH s AS (SELECT id FROM profile_user WHERE username = $2),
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
            AND f."followeeId" = (SELECT id FROM v)) AS "followsMe"`, [orgId, subject, viewer]);
        return {
            username: subject,
            followers: Number(r?.followers ?? 0),
            following: Number(r?.following ?? 0),
            iFollow: !!r?.iFollow,
            followsMe: !!r?.followsMe,
            isMe: viewer === subject,
        };
    }
    async activity(orgId, viewer, subject) {
        const [r] = await this.db.query(`WITH mine AS (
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
              (SELECT count(*) FROM comment c WHERE c."homefeedItemId" IN (SELECT id FROM seen))::int AS "commentsReceived"`, [orgId, subject, viewer]);
        return {
            posts: Number(r?.posts ?? 0),
            likesReceived: Number(r?.likesReceived ?? 0),
            commentsReceived: Number(r?.commentsReceived ?? 0),
        };
    }
    async list(orgId, viewer, subject, which) {
        if (!(await this.member(orgId, subject)))
            throw new common_1.NotFoundException('That person is not in this workspace');
        const [mine, theirs] = which === 'followers'
            ? ['"followeeId"', '"followerId"']
            : ['"followerId"', '"followeeId"'];
        const rows = await this.db.query(`SELECT u.username, u.name, u.image, u.tagline,
         EXISTS (SELECT 1 FROM follow x JOIN profile_user v ON v.id = x."followerId"
                 WHERE x."organizationId" = $1 AND v.username = $3 AND x."followeeId" = u.id) AS "iFollow",
         EXISTS (SELECT 1 FROM follow x JOIN profile_user v ON v.id = x."followeeId"
                 WHERE x."organizationId" = $1 AND v.username = $3 AND x."followerId" = u.id) AS "followsMe"
       FROM follow f
       JOIN profile_user s ON s.id = f.${mine} AND s.username = $2
       JOIN profile_user u ON u.id = f.${theirs}
       JOIN organization_member m ON m."userId" = u.id AND m."organizationId" = $1 AND m."isActive"
       WHERE f."organizationId" = $1
       ORDER BY f."createdAt" DESC, f.id DESC`, [orgId, subject, viewer]);
        return rows.map((r) => ({
            ...r,
            iFollow: !!r.iFollow,
            followsMe: !!r.followsMe,
            isMe: r.username === viewer,
        }));
    }
};
exports.FollowService = FollowService;
exports.FollowService = FollowService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectDataSource)()),
    __metadata("design:paramtypes", [typeorm_2.DataSource,
        notification_service_1.NotificationService])
], FollowService);
//# sourceMappingURL=follow.service.js.map