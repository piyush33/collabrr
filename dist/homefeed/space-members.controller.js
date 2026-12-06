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
exports.SpaceMembersController = void 0;
const common_1 = require("@nestjs/common");
const space_members_service_1 = require("./space-members.service");
let SpaceMembersController = class SpaceMembersController {
    constructor(spaces) {
        this.spaces = spaces;
    }
    access(orgId, layerId, req) {
        return this.spaces.access(orgId, layerId, req.user.username);
    }
    list(orgId, layerId, req) {
        return this.spaces.list(orgId, layerId, req.user.username);
    }
    add(orgId, layerId, username, req) {
        return this.spaces.add(orgId, layerId, req.user.username, String(username ?? ''));
    }
    setDecider(orgId, layerId, username, canDecide, req) {
        return this.spaces.setDecider(orgId, layerId, req.user.username, username, canDecide);
    }
    remove(orgId, layerId, username, req) {
        return this.spaces.remove(orgId, layerId, req.user.username, username);
    }
    lock(orgId, layerId, locked, req) {
        return this.spaces.setLocked(orgId, layerId, req.user.username, locked);
    }
};
exports.SpaceMembersController = SpaceMembersController;
__decorate([
    (0, common_1.Get)('access'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('layerId', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, Object]),
    __metadata("design:returntype", void 0)
], SpaceMembersController.prototype, "access", null);
__decorate([
    (0, common_1.Get)('members'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('layerId', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, Object]),
    __metadata("design:returntype", void 0)
], SpaceMembersController.prototype, "list", null);
__decorate([
    (0, common_1.Post)('members'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('layerId', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Body)('username')),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, String, Object]),
    __metadata("design:returntype", void 0)
], SpaceMembersController.prototype, "add", null);
__decorate([
    (0, common_1.Patch)('members/:username/decider'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('layerId', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Param)('username')),
    __param(3, (0, common_1.Body)('canDecide')),
    __param(4, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, String, Object, Object]),
    __metadata("design:returntype", void 0)
], SpaceMembersController.prototype, "setDecider", null);
__decorate([
    (0, common_1.Delete)('members/:username'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('layerId', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Param)('username')),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, String, Object]),
    __metadata("design:returntype", void 0)
], SpaceMembersController.prototype, "remove", null);
__decorate([
    (0, common_1.Patch)('lock'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('layerId', common_1.ParseIntPipe)),
    __param(2, (0, common_1.Body)('locked')),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, Object, Object]),
    __metadata("design:returntype", void 0)
], SpaceMembersController.prototype, "lock", null);
exports.SpaceMembersController = SpaceMembersController = __decorate([
    (0, common_1.Controller)('orgs/:orgId/homefeed/layers/:layerId'),
    __metadata("design:paramtypes", [space_members_service_1.SpaceMembersService])
], SpaceMembersController);
//# sourceMappingURL=space-members.controller.js.map