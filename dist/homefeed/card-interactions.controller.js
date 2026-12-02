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
exports.CardInteractionsController = void 0;
const common_1 = require("@nestjs/common");
const card_interactions_service_1 = require("./card-interactions.service");
let CardInteractionsController = class CardInteractionsController {
    constructor(interactions) {
        this.interactions = interactions;
    }
    stats(orgId, ids, req) {
        const list = String(ids ?? '')
            .split(',')
            .map((s) => Number(s))
            .filter((n) => Number.isInteger(n) && n > 0)
            .slice(0, 200);
        return this.interactions.stats(orgId, req.user.username, list);
    }
    people(id, kind, req) {
        if (kind !== 'like' && kind !== 'repost')
            throw new common_1.BadRequestException('kind must be like or repost');
        return this.interactions.people(kind, id, req.user.username);
    }
};
exports.CardInteractionsController = CardInteractionsController;
__decorate([
    (0, common_1.Get)('items/stats'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Query)('ids')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", void 0)
], CardInteractionsController.prototype, "stats", null);
__decorate([
    (0, common_1.Get)('item/:id/people/:kind'),
    __param(0, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('kind')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", void 0)
], CardInteractionsController.prototype, "people", null);
exports.CardInteractionsController = CardInteractionsController = __decorate([
    (0, common_1.Controller)('orgs/:orgId/homefeed'),
    __metadata("design:paramtypes", [card_interactions_service_1.CardInteractionsService])
], CardInteractionsController);
//# sourceMappingURL=card-interactions.controller.js.map