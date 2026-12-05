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
exports.CategoriesController = void 0;
const common_1 = require("@nestjs/common");
const feed_service_1 = require("../feed.service");
const categories_service_1 = require("./categories.service");
let CategoriesController = class CategoriesController {
    constructor(categories, feed) {
        this.categories = categories;
        this.feed = feed;
    }
    async list(orgId, archived, req) {
        const [list, stats] = await Promise.all([
            this.categories.list(orgId, {
                includeArchived: archived === '1' || archived === 'true',
            }),
            this.feed.categoryStats(orgId, req.user.username),
        ]);
        return {
            role: req.orgRole ?? null,
            categories: list.map((c) => ({
                ...c,
                cards: stats.get(c.id)?.cards ?? 0,
                spaces: stats.get(c.id)?.spaces ?? 0,
            })),
            uncategorized: stats.get('uncategorized') ?? { cards: 0, spaces: 0 },
        };
    }
    create(orgId, body, req) {
        return this.categories.create(orgId, req.user.username, body ?? {});
    }
    reorder(orgId, body, req) {
        return this.categories.reorder(orgId, req.user.username, body?.slugs);
    }
    update(orgId, slug, body, req) {
        return this.categories.update(orgId, req.user.username, slug, body ?? {});
    }
    remove(orgId, slug, req) {
        return this.categories.remove(orgId, req.user.username, slug);
    }
    merge(orgId, slug, body, req) {
        return this.categories.merge(orgId, req.user.username, slug, String(body?.into ?? ''));
    }
    ofSpace(orgId, layerId) {
        return this.categories
            .ofSpace(orgId, layerId)
            .then((category) => ({ category }));
    }
    moveSpace(orgId, layerId, body, req) {
        return this.categories.moveSpace(orgId, req.user.username, layerId, String(body?.category ?? ''));
    }
};
exports.CategoriesController = CategoriesController;
__decorate([
    (0, common_1.Get)('categories'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Query)('archived')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", Promise)
], CategoriesController.prototype, "list", null);
__decorate([
    (0, common_1.Post)('categories'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", void 0)
], CategoriesController.prototype, "create", null);
__decorate([
    (0, common_1.Put)('categories/order'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", void 0)
], CategoriesController.prototype, "reorder", null);
__decorate([
    (0, common_1.Patch)('categories/:slug'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('slug')),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object, Object]),
    __metadata("design:returntype", void 0)
], CategoriesController.prototype, "update", null);
__decorate([
    (0, common_1.Delete)('categories/:slug'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('slug')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", void 0)
], CategoriesController.prototype, "remove", null);
__decorate([
    (0, common_1.Post)('categories/:slug/merge'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('slug')),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object, Object]),
    __metadata("design:returntype", void 0)
], CategoriesController.prototype, "merge", null);
__decorate([
    (0, common_1.Get)('homefeed/layers/:layerId/category'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('layerId', common_1.ParseIntPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number]),
    __metadata("design:returntype", void 0)
], CategoriesController.prototype, "ofSpace", null);
__decorate([
    (0, common_1.Put)('homefeed/layers/:layerId/category'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('layerId', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, Object, Object]),
    __metadata("design:returntype", void 0)
], CategoriesController.prototype, "moveSpace", null);
exports.CategoriesController = CategoriesController = __decorate([
    (0, common_1.Controller)('orgs/:orgId'),
    __metadata("design:paramtypes", [categories_service_1.CategoriesService,
        feed_service_1.FeedService])
], CategoriesController);
//# sourceMappingURL=categories.controller.js.map