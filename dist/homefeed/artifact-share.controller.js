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
exports.ArtifactShareController = void 0;
const common_1 = require("@nestjs/common");
const jwt_auth_guard_1 = require("../auth/jwt-auth.guard");
const homefeed_service_1 = require("./homefeed.service");
const access_decorators_1 = require("../common/auth/access.decorators");
let ArtifactShareController = class ArtifactShareController {
    constructor(homefeed) {
        this.homefeed = homefeed;
    }
    username(req) {
        const u = req?.user?.username;
        if (!u)
            throw new common_1.UnauthorizedException();
        return u;
    }
    edit(orgId, id, body, req) {
        return this.homefeed.edit(orgId, id, this.username(req), body ?? {});
    }
    share(orgId, id, req) {
        return this.homefeed.share(orgId, id, this.username(req));
    }
    unshare(orgId, id, req) {
        return this.homefeed.unshare(orgId, id, this.username(req));
    }
    shared(token) {
        return this.homefeed.findShared(token);
    }
};
exports.ArtifactShareController = ArtifactShareController;
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, common_1.Patch)('orgs/:orgId/homefeed/item/:id'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, Object, Object]),
    __metadata("design:returntype", void 0)
], ArtifactShareController.prototype, "edit", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, common_1.Post)('orgs/:orgId/homefeed/item/:id/share'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, Object]),
    __metadata("design:returntype", void 0)
], ArtifactShareController.prototype, "share", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, common_1.Delete)('orgs/:orgId/homefeed/item/:id/share'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('id', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, Object]),
    __metadata("design:returntype", void 0)
], ArtifactShareController.prototype, "unshare", null);
__decorate([
    (0, access_decorators_1.Public)(),
    (0, common_1.Get)('public/artifacts/:token'),
    __param(0, (0, common_1.Param)('token')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], ArtifactShareController.prototype, "shared", null);
exports.ArtifactShareController = ArtifactShareController = __decorate([
    (0, common_1.Controller)(),
    __metadata("design:paramtypes", [homefeed_service_1.HomefeedService])
], ArtifactShareController);
//# sourceMappingURL=artifact-share.controller.js.map