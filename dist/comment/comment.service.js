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
exports.CommentService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const comment_entity_1 = require("./comment.entity");
const reply_entity_1 = require("./reply.entity");
const homefeed_entity_1 = require("../homefeed/homefeed.entity");
const profileuser_entity_1 = require("../profileusers/profileuser.entity");
const notification_service_1 = require("../notification/notification.service");
const MAX = 4000;
const clean = (s) => {
    const t = typeof s === 'string' ? s.trim() : '';
    if (!t)
        throw new common_1.BadRequestException('Write something first');
    if (t.length > MAX)
        throw new common_1.BadRequestException(`Keep it under ${MAX} characters`);
    return t;
};
let CommentService = class CommentService {
    constructor(commentRepository, replyRepository, homefeedRepository, profiles, notifications) {
        this.commentRepository = commentRepository;
        this.replyRepository = replyRepository;
        this.homefeedRepository = homefeedRepository;
        this.profiles = profiles;
        this.notifications = notifications;
    }
    async picture(username) {
        const p = await this.profiles.findOne({ where: { username } });
        return p?.image ?? null;
    }
    async addComment(card, username, text) {
        const comment = this.commentRepository.create({
            username,
            image: await this.picture(username),
            comment: clean(text),
            homefeedItem: card,
            organization: card.organization,
        });
        const saved = await this.commentRepository.save(comment);
        await this.notifications
            .createCommentNotifications(card.id, username, saved.comment)
            .catch(() => undefined);
        return { ...saved, homefeedItem: undefined, replies: [] };
    }
    async cardOfComment(commentId) {
        const c = await this.commentRepository.findOne({
            where: { id: commentId },
            relations: ['homefeedItem'],
        });
        if (!c?.homefeedItem)
            throw new common_1.NotFoundException('Comment not found');
        return c.homefeedItem.id;
    }
    async addReply(commentId, username, text) {
        const comment = await this.commentRepository.findOne({
            where: { id: commentId },
            relations: ['homefeedItem'],
        });
        if (!comment)
            throw new common_1.NotFoundException('Comment not found');
        const reply = this.replyRepository.create({
            username,
            image: await this.picture(username),
            reply: clean(text),
            comment,
        });
        const saved = await this.replyRepository.save(reply);
        if (comment.homefeedItem)
            await this.notifications
                .createCommentNotifications(comment.homefeedItem.id, username, saved.reply, comment.username)
                .catch(() => undefined);
        return { ...saved, comment: undefined };
    }
    async getComments(cardId) {
        return this.commentRepository.find({
            where: { homefeedItem: { id: cardId } },
            relations: ['replies'],
            order: {
                createdAt: 'ASC',
                id: 'ASC',
                replies: { createdAt: 'ASC', id: 'ASC' },
            },
        });
    }
    async deleteComment(commentId, username) {
        const c = await this.commentRepository.findOne({
            where: { id: commentId },
            relations: ['homefeedItem', 'homefeedItem.createdBy'],
        });
        if (!c)
            throw new common_1.NotFoundException('Comment not found');
        const cardAuthor = c.homefeedItem?.createdBy?.username ?? c.homefeedItem?.username;
        if (c.username !== username && cardAuthor !== username)
            throw new common_1.ForbiddenException('Only its author can delete this comment');
        await this.commentRepository.delete(c.id);
        return { id: c.id, deleted: true };
    }
    async deleteReply(replyId, username) {
        const r = await this.replyRepository.findOne({
            where: { id: replyId },
            relations: [
                'comment',
                'comment.homefeedItem',
                'comment.homefeedItem.createdBy',
            ],
        });
        if (!r)
            throw new common_1.NotFoundException('Reply not found');
        const card = r.comment?.homefeedItem;
        const cardAuthor = card?.createdBy?.username ?? card?.username;
        if (r.username !== username && cardAuthor !== username)
            throw new common_1.ForbiddenException('Only its author can delete this reply');
        await this.replyRepository.delete(r.id);
        return { id: r.id, deleted: true };
    }
};
exports.CommentService = CommentService;
exports.CommentService = CommentService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(comment_entity_1.Comment)),
    __param(1, (0, typeorm_1.InjectRepository)(reply_entity_1.Reply)),
    __param(2, (0, typeorm_1.InjectRepository)(homefeed_entity_1.Homefeed)),
    __param(3, (0, typeorm_1.InjectRepository)(profileuser_entity_1.ProfileUser)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        notification_service_1.NotificationService])
], CommentService);
//# sourceMappingURL=comment.service.js.map