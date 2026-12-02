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
exports.MessageService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const MAX = 4000;
let MessageService = class MessageService {
    constructor(db) {
        this.db = db;
    }
    async onModuleInit() {
        await this.db
            .query(`UPDATE conversation SET "user1ReadAt" = COALESCE("lastMessageAt", now()), "user2ReadAt" = COALESCE("lastMessageAt", now())
         WHERE "user1ReadAt" IS NULL AND "user2ReadAt" IS NULL`)
            .catch((e) => new common_1.Logger('Messages').warn(`marking old conversations read skipped: ${e.message}`));
    }
    async member(orgId, username) {
        const [p] = await this.db.query(`SELECT u.id, u.username, u.name, u.image, m.role FROM profile_user u
       JOIN organization_member m ON m."userId" = u.id AND m."organizationId" = $1 AND m."isActive"
       WHERE u.username = $2`, [orgId, username]);
        return p;
    }
    async pair(orgId, me, other) {
        if (me === other)
            throw new common_1.BadRequestException("You can't message yourself");
        const [a, b] = await Promise.all([this.member(orgId, me), this.member(orgId, other)]);
        if (!a)
            throw new common_1.ForbiddenException('Not a member of this workspace');
        if (!b)
            throw new common_1.NotFoundException('That person is not in this workspace');
        if (a.role === 'guest' || b.role === 'guest') {
            const [shared] = await this.db.query(`SELECT 1 FROM layer_member x JOIN layer_member y ON y."layerId" = x."layerId"
         JOIN linked_card_layer l ON l.id = x."layerId" AND l."organizationId" = $3
         WHERE x."userId" = $1 AND y."userId" = $2 AND x."isActive" AND y."isActive" LIMIT 1`, [a.id, b.id, orgId]);
            if (!shared)
                throw new common_1.ForbiddenException('Guests can only message people in their spaces');
        }
        return { me: a, other: b };
    }
    async convo(orgId, a, b) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        const [c] = await this.db.query(`SELECT id, "user1Id" AS u1 FROM conversation
       WHERE "organizationId" = $1 AND "layerId" IS NULL
         AND (("user1Id" = $2 AND "user2Id" = $3) OR ("user1Id" = $3 AND "user2Id" = $2))
       ORDER BY id LIMIT 1`, [orgId, lo, hi]);
        return c;
    }
    readCol(c, uid) {
        return c.u1 === uid ? '"user1ReadAt"' : '"user2ReadAt"';
    }
    shape(rows, uid) {
        return rows.map((r) => ({ id: r.id, content: r.content, createdAt: r.createdAt, fromMe: r.senderId === uid }));
    }
    async send(orgId, me, to, content) {
        const text = typeof content === 'string' ? content.trim() : '';
        if (!text)
            throw new common_1.BadRequestException('Write a message first');
        if (text.length > MAX)
            throw new common_1.BadRequestException(`Keep it under ${MAX} characters`);
        const { me: a, other: b } = await this.pair(orgId, me, to);
        let c = await this.convo(orgId, a.id, b.id);
        if (!c) {
            const [lo, hi] = a.id < b.id ? [a.id, b.id] : [b.id, a.id];
            const [n] = await this.db.query(`INSERT INTO conversation ("organizationId", "user1Id", "user2Id") VALUES ($1, $2, $3) RETURNING id`, [orgId, lo, hi]);
            c = { id: n.id, u1: lo };
        }
        const [m] = await this.db.query(`INSERT INTO message ("senderId", "conversationId", content) VALUES ($1, $2, $3)
       RETURNING id, content, "createdAt", "senderId"`, [a.id, c.id, text]);
        await this.db.query(`UPDATE conversation SET "lastMessageAt" = $2, ${this.readCol(c, a.id)} = $2 WHERE id = $1`, [c.id, m.createdAt]);
        return this.shape([m], a.id)[0];
    }
    async thread(orgId, me, other, before) {
        const { me: a, other: b } = await this.pair(orgId, me, other);
        const person = { username: b.username, name: b.name, image: b.image };
        const c = await this.convo(orgId, a.id, b.id);
        if (!c)
            return { with: person, messages: [], hasMore: false };
        const rows = await this.db.query(`SELECT id, content, "createdAt", "senderId" FROM message
       WHERE "conversationId" = $1 AND ($2::int IS NULL OR id < $2)
       ORDER BY id DESC LIMIT 51`, [c.id, before ?? null]);
        if (!before)
            await this.db.query(`UPDATE conversation SET ${this.readCol(c, a.id)} = now() WHERE id = $1`, [c.id]);
        return { with: person, messages: this.shape(rows.slice(0, 50).reverse(), a.id), hasMore: rows.length > 50 };
    }
    async inbox(orgId, me) {
        const a = await this.member(orgId, me);
        if (!a)
            throw new common_1.ForbiddenException('Not a member of this workspace');
        const rows = await this.db.query(`SELECT c.id, o.username, o.name, o.image, c."lastMessageAt",
         lm.content AS "lastContent", lm."senderId" = $2 AS "lastFromMe",
         (SELECT count(*) FROM message x WHERE x."conversationId" = c.id AND x."senderId" <> $2
            AND x."createdAt" > COALESCE(CASE WHEN c."user1Id" = $2 THEN c."user1ReadAt" ELSE c."user2ReadAt" END, 'epoch'))::int AS unread
       FROM conversation c
       JOIN profile_user o ON o.id = CASE WHEN c."user1Id" = $2 THEN c."user2Id" ELSE c."user1Id" END
       JOIN organization_member om ON om."userId" = o.id AND om."organizationId" = c."organizationId"
       LEFT JOIN LATERAL (SELECT content, "senderId" FROM message m WHERE m."conversationId" = c.id ORDER BY m.id DESC LIMIT 1) lm ON true
       WHERE c."organizationId" = $1 AND c."layerId" IS NULL AND $2 IN (c."user1Id", c."user2Id") AND lm.content IS NOT NULL
       ORDER BY c."lastMessageAt" DESC NULLS LAST
       LIMIT 100`, [orgId, a.id]);
        return rows.map((r) => ({
            with: { username: r.username, name: r.name, image: r.image },
            lastMessage: { content: r.lastContent, fromMe: !!r.lastFromMe, at: r.lastMessageAt },
            unread: r.unread,
        }));
    }
    async unread(orgId, me) {
        const list = await this.inbox(orgId, me);
        return { count: list.filter((c) => c.unread > 0).length };
    }
};
exports.MessageService = MessageService;
exports.MessageService = MessageService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectDataSource)()),
    __metadata("design:paramtypes", [typeorm_2.DataSource])
], MessageService);
//# sourceMappingURL=message.service.js.map