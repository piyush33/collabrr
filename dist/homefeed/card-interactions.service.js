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
exports.CardInteractionsService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const notification_service_1 = require("../notification/notification.service");
const homefeed_service_1 = require("./homefeed.service");
const TABLE = {
    like: '"like"',
    save: 'save',
    repost: 'repost',
};
let CardInteractionsService = class CardInteractionsService {
    constructor(db, cards, notifications) {
        this.db = db;
        this.cards = cards;
        this.notifications = notifications;
        this.log = new common_1.Logger('Interactions');
    }
    async onModuleInit() {
        for (const k of Object.keys(TABLE)) {
            try {
                await this.db.query(`
          INSERT INTO ${TABLE[k]} ("userId", "homefeedItemId", "organizationId")
          SELECT DISTINCT x."userId", p."homefeedItemId", h."organizationId"
          FROM ${TABLE[k]} x
          JOIN profile_feed_item p ON p.id = x."feedItemId"
          JOIN homefeed h ON h.id = p."homefeedItemId"
          WHERE x."homefeedItemId" IS NULL AND x."userId" IS NOT NULL
          ON CONFLICT DO NOTHING`);
            }
            catch (e) {
                this.log.warn(`${k}: copying old rows skipped: ${e.message}`);
            }
        }
    }
    async userId(username) {
        const [u] = await this.db.query(`SELECT id FROM profile_user WHERE username = $1`, [username]);
        return u?.id;
    }
    async set(kind, cardId, username, on) {
        const card = await this.cards.assertCanSeeCard(cardId, username);
        const uid = await this.userId(username);
        if (on) {
            const inserted = await this.db.query(`INSERT INTO ${TABLE[kind]} ("userId", "homefeedItemId", "organizationId", "createdAt")
         VALUES ($1, $2, $3, now()) ON CONFLICT DO NOTHING RETURNING id`, [uid, cardId, card.organization.id]);
            const isNew = (Array.isArray(inserted[0]) ? inserted[0] : inserted)
                .length > 0;
            if (isNew && kind !== 'save') {
                const actor = { id: uid, username };
                await (kind === 'like'
                    ? this.notifications.createLikeNotification(actor, card)
                    : this.notifications.createRepostNotification(actor, card)).catch(() => undefined);
            }
        }
        else {
            await this.db.query(`DELETE FROM ${TABLE[kind]} WHERE "userId" = $1 AND "homefeedItemId" = $2`, [uid, cardId]);
        }
        return (await this.stats(card.organization.id, username, [cardId]))[0];
    }
    async has(kind, cardId, username) {
        await this.cards.assertCanSeeCard(cardId, username);
        const [r] = await this.db.query(`SELECT 1 FROM ${TABLE[kind]} x JOIN profile_user u ON u.id = x."userId"
       WHERE u.username = $1 AND x."homefeedItemId" = $2`, [username, cardId]);
        return !!r;
    }
    async stats(orgId, username, ids) {
        const visible = [
            ...(await this.cards.visibleCardIds(orgId, username, ids)),
        ];
        if (!visible.length)
            return [];
        const rows = await this.db.query(`SELECT h.id,
         (SELECT count(*) FROM "like" l WHERE l."homefeedItemId" = h.id)::int AS likes,
         (SELECT count(*) FROM repost r WHERE r."homefeedItemId" = h.id)::int AS reposts,
         ((SELECT count(*) FROM comment c WHERE c."homefeedItemId" = h.id)
           + (SELECT count(*) FROM reply rp JOIN comment c ON c.id = rp."commentId" WHERE c."homefeedItemId" = h.id))::int AS comments,
         EXISTS (SELECT 1 FROM "like" l WHERE l."homefeedItemId" = h.id AND l."userId" = me.id) AS liked,
         EXISTS (SELECT 1 FROM save s WHERE s."homefeedItemId" = h.id AND s."userId" = me.id) AS saved,
         EXISTS (SELECT 1 FROM repost r WHERE r."homefeedItemId" = h.id AND r."userId" = me.id) AS reposted
       FROM homefeed h, (SELECT id FROM profile_user WHERE username = $2) me
       WHERE h.id = ANY($1)`, [visible, username]);
        return rows.map((r) => ({
            ...r,
            liked: !!r.liked,
            saved: !!r.saved,
            reposted: !!r.reposted,
        }));
    }
    async people(kind, cardId, username) {
        await this.cards.assertCanSeeCard(cardId, username);
        return this.db.query(`SELECT u.username, u.name, u.image FROM ${TABLE[kind]} x
       JOIN profile_user u ON u.id = x."userId"
       WHERE x."homefeedItemId" = $1 ORDER BY x.id DESC LIMIT 200`, [cardId]);
    }
    async cardIdsFor(kind, orgId, username) {
        const rows = await this.db.query(`SELECT x."homefeedItemId" AS id FROM ${TABLE[kind]} x
       JOIN profile_user u ON u.id = x."userId"
       JOIN homefeed h ON h.id = x."homefeedItemId"
       WHERE u.username = $1 AND h."organizationId" = $2
       ORDER BY x.id DESC`, [username, orgId]);
        return rows.map((r) => Number(r.id));
    }
};
exports.CardInteractionsService = CardInteractionsService;
exports.CardInteractionsService = CardInteractionsService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectDataSource)()),
    __metadata("design:paramtypes", [typeorm_2.DataSource,
        homefeed_service_1.HomefeedService,
        notification_service_1.NotificationService])
], CardInteractionsService);
//# sourceMappingURL=card-interactions.service.js.map