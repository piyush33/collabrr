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
exports.CommentController = void 0;
const common_1 = require("@nestjs/common");
const comment_service_1 = require("./comment.service");
const homefeed_service_1 = require("../homefeed/homefeed.service");
let CommentController = class CommentController {
    constructor(comments, cards) {
        this.comments = comments;
        this.cards = cards;
    }
    async addComment(cardId, body, req) {
        const card = await this.cards.assertCanSeeCard(cardId, req.user.username);
        return this.comments.addComment(card, req.user.username, body?.comment);
    }
    async addReply(commentId, body, req) {
        const cardId = await this.comments.cardOfComment(commentId);
        await this.cards.assertCanSeeCard(cardId, req.user.username);
        return this.comments.addReply(commentId, req.user.username, body?.reply);
    }
    async getComments(cardId, req) {
        await this.cards.assertCanSeeCard(cardId, req.user.username);
        return this.comments.getComments(cardId);
    }
    deleteReply(replyId, req) {
        return this.comments.deleteReply(replyId, req.user.username);
    }
    async deleteComment(commentId, req) {
        const cardId = await this.comments.cardOfComment(commentId);
        await this.cards.assertCanSeeCard(cardId, req.user.username);
        return this.comments.deleteComment(commentId, req.user.username);
    }
};
exports.CommentController = CommentController;
__decorate([
    (0, common_1.Post)(':homefeedId'),
    __param(0, (0, common_1.Param)('homefeedId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", Promise)
], CommentController.prototype, "addComment", null);
__decorate([
    (0, common_1.Post)(':commentId/replies'),
    __param(0, (0, common_1.Param)('commentId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", Promise)
], CommentController.prototype, "addReply", null);
__decorate([
    (0, common_1.Get)(':homefeedId'),
    __param(0, (0, common_1.Param)('homefeedId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], CommentController.prototype, "getComments", null);
__decorate([
    (0, common_1.Delete)('replies/:replyId'),
    __param(0, (0, common_1.Param)('replyId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", void 0)
], CommentController.prototype, "deleteReply", null);
__decorate([
    (0, common_1.Delete)(':commentId'),
    __param(0, (0, common_1.Param)('commentId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], CommentController.prototype, "deleteComment", null);
exports.CommentController = CommentController = __decorate([
    (0, common_1.Controller)('comments'),
    __metadata("design:paramtypes", [comment_service_1.CommentService,
        homefeed_service_1.HomefeedService])
], CommentController);
//# sourceMappingURL=comment.controller.js.map