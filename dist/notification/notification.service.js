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
exports.NotificationService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const visibility_sql_1 = require("../common/visibility.sql");
const MENTION_RE = /@([A-Za-z0-9_.]+)/g;
const clip = (s) => s ? (s.length > 180 ? `${s.slice(0, 179)}…` : s) : null;
let NotificationService = class NotificationService {
    constructor(db) {
        this.db = db;
        this.log = new common_1.Logger('Notifications');
    }
    async me(orgId, username) {
        const [r] = await this.db.query(`SELECT u.id FROM profile_user u JOIN organization_member m ON m."userId" = u.id
       WHERE u.username = $1 AND m."organizationId" = $2 AND m."isActive"`, [username, orgId]);
        if (!r)
            throw new common_1.ForbiddenException('Not a member of this workspace');
        return r.id;
    }
    async notify(n) {
        if (!n.actorId || !n.targetId || n.actorId === n.targetId)
            return;
        const unreadOnly = n.type === 'followed' || n.type === 'space_added';
        await this.db
            .query(`INSERT INTO notification (type, "organizationId", "userId", "targetUserId", "homefeedItemId", "layerId", snippet)
       SELECT $1::varchar, $2::int, $3::int, $4::int, $5::int, $6::int, $7::varchar
       WHERE EXISTS (SELECT 1 FROM organization_member m WHERE m."organizationId" = $2 AND m."userId" = $4 AND m."isActive")
         AND ($5::int IS NULL OR EXISTS (SELECT 1 FROM homefeed h WHERE h.id = $5 AND ${(0, visibility_sql_1.cardVisibleTo)('h', '$4')}))
         AND NOT EXISTS (
           SELECT 1 FROM notification x
           WHERE x.type = $1 AND x."organizationId" = $2 AND x."userId" = $3 AND x."targetUserId" = $4
             AND x."homefeedItemId" IS NOT DISTINCT FROM $5::int AND x."layerId" IS NOT DISTINCT FROM $6::int
             AND ($8::bool IS FALSE OR x."readAt" IS NULL)
             AND (x.type NOT IN ('commented', 'replied') OR x."readAt" IS NULL))`, [
            n.type,
            n.orgId,
            n.actorId,
            n.targetId,
            n.cardId ?? null,
            n.layerId ?? null,
            clip(n.snippet),
            unreadOnly,
        ])
            .catch((e) => this.log.warn(`${n.type} not saved: ${e.message}`));
    }
    async createFollowNotification(orgId, actorId, targetId) {
        await this.notify({ type: 'followed', orgId, actorId, targetId });
    }
    async cardFacts(cardId) {
        const [c] = await this.db.query(`SELECT id, "organizationId" AS "orgId", "createdById" AS author FROM homefeed WHERE id = $1`, [cardId]);
        return c;
    }
    async onCard(type, actor, card) {
        const c = await this.cardFacts(card.id);
        if (!c?.author)
            return;
        await this.notify({
            type,
            orgId: c.orgId,
            actorId: actor.id,
            targetId: c.author,
            cardId: c.id,
        });
    }
    createLikeNotification(actor, card) {
        return this.onCard('liked', actor, card);
    }
    createRepostNotification(actor, card) {
        return this.onCard('reposted', actor, card);
    }
    async createCommentNotifications(cardId, actorUsername, text, repliedToUsername) {
        const c = await this.cardFacts(cardId);
        if (!c)
            return;
        const [actor] = await this.db.query(`SELECT id FROM profile_user WHERE username = $1`, [actorUsername]);
        if (!actor)
            return;
        const told = new Set([actor.id]);
        if (repliedToUsername) {
            const [r] = await this.db.query(`SELECT id FROM profile_user WHERE username = $1`, [repliedToUsername]);
            if (r && !told.has(r.id)) {
                told.add(r.id);
                await this.notify({
                    type: 'replied',
                    orgId: c.orgId,
                    actorId: actor.id,
                    targetId: r.id,
                    cardId,
                    snippet: text,
                });
            }
        }
        if (c.author && !told.has(c.author)) {
            told.add(c.author);
            await this.notify({
                type: 'commented',
                orgId: c.orgId,
                actorId: actor.id,
                targetId: c.author,
                cardId,
                snippet: text,
            });
        }
        await this.mention(c.orgId, actor.id, cardId, text, told);
    }
    async createMentionNotifications(actor, item) {
        const [h] = await this.db.query(`SELECT id, "organizationId" AS "orgId", title, description, text FROM homefeed WHERE id = $1`, [item.id]);
        if (!h?.orgId)
            return;
        const source = [h.title, h.description, h.text].filter(Boolean).join(' ');
        await this.mention(h.orgId, actor.id, h.id, source, new Set([actor.id]), h.title);
    }
    async mention(orgId, actorId, cardId, text, skip, snippet) {
        const tokens = [
            ...new Set(Array.from(text.matchAll(MENTION_RE), (m) => m[1].replace(/\.+$/, ''))),
        ];
        if (!tokens.length)
            return;
        const names = tokens.filter((t) => !/^\d+$/.test(t));
        const cardIds = tokens.filter((t) => /^\d+$/.test(t)).map(Number);
        const rows = await this.db.query(`SELECT id FROM profile_user WHERE username = ANY($1)
       UNION
       SELECT "createdById" FROM homefeed WHERE id = ANY($2) AND "organizationId" = $3 AND "createdById" IS NOT NULL`, [names, cardIds, orgId]);
        for (const { id } of rows) {
            if (skip.has(id))
                continue;
            skip.add(id);
            await this.notify({
                type: 'mentioned',
                orgId,
                actorId,
                targetId: id,
                cardId,
                snippet: snippet ?? text,
            });
        }
    }
    async createSpaceAddedNotification(orgId, layerId, actorId, targetId) {
        await this.notify({
            type: 'space_added',
            orgId,
            actorId,
            targetId,
            layerId,
        });
    }
    async list(orgId, username, before) {
        const uid = await this.me(orgId, username);
        const rows = await this.db.query(`SELECT n.id, n.type, n."createdAt", n."readAt", n.snippet,
         a.username AS "actorUsername", a.name AS "actorName", a.image AS "actorImage",
         h.id AS "cardId", h.title AS "cardTitle", h.image AS "cardImage",
         COALESCE(n."layerId", h."layerId") AS "layerId", l.topic AS "layerTopic",
         (SELECT min(x.id) FROM homefeed x WHERE x."layerId" = n."layerId") AS "layerCardId"
       FROM notification n
       LEFT JOIN profile_user a ON a.id = n."userId"
       LEFT JOIN homefeed h ON h.id = n."homefeedItemId"
       LEFT JOIN linked_card_layer l ON l.id = COALESCE(n."layerId", h."layerId")
       WHERE n."organizationId" = $1 AND n."targetUserId" = $2
         AND ($3::int IS NULL OR n.id < $3)
         AND (n."homefeedItemId" IS NULL OR ${(0, visibility_sql_1.cardVisibleTo)('h', '$2')})
         AND (n."layerId" IS NULL OR EXISTS (SELECT 1 FROM layer_member lm WHERE lm."layerId" = n."layerId" AND lm."userId" = $2 AND lm."isActive"))
       ORDER BY n.id DESC
       LIMIT 30`, [orgId, uid, before ?? null]);
        return rows.map((r) => ({
            id: r.id,
            type: r.type,
            createdAt: r.createdAt,
            read: !!r.readAt,
            snippet: r.snippet,
            actor: r.actorUsername
                ? { username: r.actorUsername, name: r.actorName, image: r.actorImage }
                : null,
            card: r.cardId
                ? { id: r.cardId, title: r.cardTitle, image: r.cardImage }
                : null,
            space: r.layerId
                ? {
                    id: r.layerId,
                    topic: r.layerTopic,
                    cardId: r.layerCardId ?? r.cardId,
                }
                : null,
        }));
    }
    async getUnreadCount(orgId, username) {
        const uid = await this.me(orgId, username);
        const [r] = await this.db.query(`SELECT count(*)::int AS n FROM notification n
       LEFT JOIN homefeed h ON h.id = n."homefeedItemId"
       WHERE n."organizationId" = $1 AND n."targetUserId" = $2 AND n."readAt" IS NULL
         AND (n."homefeedItemId" IS NULL OR ${(0, visibility_sql_1.cardVisibleTo)('h', '$2')})`, [orgId, uid]);
        return r.n;
    }
    async markAllRead(orgId, username) {
        const uid = await this.me(orgId, username);
        const r = await this.db.query(`UPDATE notification SET "readAt" = now()
       WHERE "organizationId" = $1 AND "targetUserId" = $2 AND "readAt" IS NULL`, [orgId, uid]);
        return Array.isArray(r) ? (r[1] ?? 0) : 0;
    }
    async markOneRead(orgId, username, id) {
        const uid = await this.me(orgId, username);
        await this.db.query(`UPDATE notification SET "readAt" = now()
       WHERE id = $1 AND "organizationId" = $2 AND "targetUserId" = $3 AND "readAt" IS NULL`, [id, orgId, uid]);
    }
};
exports.NotificationService = NotificationService;
exports.NotificationService = NotificationService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectDataSource)()),
    __metadata("design:paramtypes", [typeorm_2.DataSource])
], NotificationService);
//# sourceMappingURL=notification.service.js.map