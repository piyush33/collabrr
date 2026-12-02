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
exports.OrganizationController = void 0;
const common_1 = require("@nestjs/common");
const jwt_auth_guard_1 = require("../auth/jwt-auth.guard");
const organization_service_1 = require("./organization.service");
const create_org_dto_1 = require("./dto/create-org.dto");
const access_decorators_1 = require("../common/auth/access.decorators");
const org_members_service_1 = require("./org-members.service");
let OrganizationController = class OrganizationController {
    constructor(orgService, members) {
        this.orgService = orgService;
        this.members = members;
    }
    async getBySlug(slug) {
        return this.orgService.getBySlug(slug);
    }
    async getMemberships(username) {
        return this.orgService.getMembershipsForUsername(username);
    }
    async createOrg(dto, req) {
        const profileUserId = req.user?.profileUserId;
        const username = req.user?.username;
        return this.orgService.createOrgAsOwner(dto, { profileUserId, username });
    }
    async discoverByEmail(req) {
        return this.orgService.discoverByEmail(req.user?.email ?? '', req.user?.userId);
    }
    async joinOrg(orgId, req) {
        return this.orgService.joinOrgByPolicy(+orgId, req.user);
    }
    listMembers(orgId, q, req) {
        return this.members.list(orgId, req.user.username, q ?? '');
    }
    setRole(orgId, username, role, req) {
        return this.members.setRole(orgId, req.user.username, username, role);
    }
    removeMember(orgId, username, req) {
        return this.members.remove(orgId, req.user.username, username);
    }
    leave(orgId, req) {
        return this.members.leave(orgId, req.user.username);
    }
    settings(orgId) {
        return this.members.settings(orgId);
    }
    updateSettings(orgId, body, req) {
        return this.members.updateSettings(orgId, req.user.username, body ?? {});
    }
};
exports.OrganizationController = OrganizationController;
__decorate([
    (0, common_1.Get)('orgs/slug/:slug'),
    __param(0, (0, common_1.Param)('slug')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], OrganizationController.prototype, "getBySlug", null);
__decorate([
    (0, access_decorators_1.ActsAs)('username'),
    (0, common_1.Get)('organizations/memberships/:username'),
    __param(0, (0, common_1.Param)('username')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], OrganizationController.prototype, "getMemberships", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, common_1.Post)('orgs'),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [create_org_dto_1.CreateOrgDto, Object]),
    __metadata("design:returntype", Promise)
], OrganizationController.prototype, "createOrg", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, common_1.Get)('orgs/discover'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], OrganizationController.prototype, "discoverByEmail", null);
__decorate([
    (0, access_decorators_1.SkipOrgCheck)(),
    (0, common_1.Post)('orgs/:orgId/join'),
    __param(0, (0, common_1.Param)('orgId')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], OrganizationController.prototype, "joinOrg", null);
__decorate([
    (0, common_1.Get)('orgs/:orgId/members'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Query)('q')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", void 0)
], OrganizationController.prototype, "listMembers", null);
__decorate([
    (0, common_1.Patch)('orgs/:orgId/members/:username'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('username')),
    __param(2, (0, common_1.Body)('role')),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, String, Object]),
    __metadata("design:returntype", void 0)
], OrganizationController.prototype, "setRole", null);
__decorate([
    (0, common_1.Delete)('orgs/:orgId/members/:username'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('username')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", void 0)
], OrganizationController.prototype, "removeMember", null);
__decorate([
    (0, common_1.Post)('orgs/:orgId/leave'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", void 0)
], OrganizationController.prototype, "leave", null);
__decorate([
    (0, common_1.Get)('orgs/:orgId/settings'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", void 0)
], OrganizationController.prototype, "settings", null);
__decorate([
    (0, common_1.Patch)('orgs/:orgId/settings'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", void 0)
], OrganizationController.prototype, "updateSettings", null);
exports.OrganizationController = OrganizationController = __decorate([
    (0, common_1.Controller)(),
    __metadata("design:paramtypes", [organization_service_1.OrganizationService,
        org_members_service_1.OrgMembersService])
], OrganizationController);
//# sourceMappingURL=organization.controller.js.map