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
exports.ProfileusersController = void 0;
const common_1 = require("@nestjs/common");
const profileusers_service_1 = require("./profileusers.service");
const follow_service_1 = require("./follow.service");
const access_decorators_1 = require("../common/auth/access.decorators");
const contribution_service_1 = require("./contribution.service");
let ProfileusersController = class ProfileusersController {
    constructor(usersService, follows, contribution) {
        this.usersService = usersService;
        this.follows = follows;
        this.contribution = contribution;
    }
    personas(orgId, u, req) {
        const list = (Array.isArray(u) ? u.join(',') : (u ?? '')).split(',');
        return this.contribution.personas(orgId, req.user.username, list);
    }
    async findOne(orgId, username, req) {
        const p = await this.usersService.findOne(orgId, username);
        const [rel, activity] = await Promise.all([
            this.follows.relationship(orgId, req.user.username, username),
            this.follows.activity(orgId, req.user.username, username),
        ]);
        return {
            id: p.id,
            username: p.username,
            name: p.name,
            tagline: p.tagline,
            image: p.image,
            bio: p.bio ?? null,
            location: p.location ?? null,
            website: p.website ?? null,
            ...rel,
            ...activity,
        };
    }
    contributionOf(orgId, username, req) {
        return this.contribution.forProfile(orgId, req.user.username, username);
    }
    update(orgId, username, body) {
        return this.usersService.updateProfile(orgId, username, body ?? {});
    }
    follow(orgId, username, req) {
        return this.follows.follow(orgId, req.user.username, username);
    }
    unfollow(orgId, username, req) {
        return this.follows.unfollow(orgId, req.user.username, username);
    }
    removeFollower(orgId, username, follower) {
        return this.follows.removeFollower(orgId, username, follower);
    }
    followers(orgId, username, req) {
        return this.follows.list(orgId, req.user.username, username, 'followers');
    }
    following(orgId, username, req) {
        return this.follows.list(orgId, req.user.username, username, 'following');
    }
};
exports.ProfileusersController = ProfileusersController;
__decorate([
    (0, common_1.Get)('personas'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Query)('u')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", void 0)
], ProfileusersController.prototype, "personas", null);
__decorate([
    (0, common_1.Get)(':username'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('username')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", Promise)
], ProfileusersController.prototype, "findOne", null);
__decorate([
    (0, common_1.Get)(':username/contribution'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('username')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", void 0)
], ProfileusersController.prototype, "contributionOf", null);
__decorate([
    (0, access_decorators_1.ActsAs)('username'),
    (0, common_1.Put)(':username'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('username')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", Promise)
], ProfileusersController.prototype, "update", null);
__decorate([
    (0, common_1.Post)(':username/follow'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('username')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", void 0)
], ProfileusersController.prototype, "follow", null);
__decorate([
    (0, common_1.Delete)(':username/follow'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('username')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", void 0)
], ProfileusersController.prototype, "unfollow", null);
__decorate([
    (0, access_decorators_1.ActsAs)('username'),
    (0, common_1.Delete)(':username/followers/:follower'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('username')),
    __param(2, (0, common_1.Param)('follower')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, String]),
    __metadata("design:returntype", void 0)
], ProfileusersController.prototype, "removeFollower", null);
__decorate([
    (0, common_1.Get)(':username/followers'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('username')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", void 0)
], ProfileusersController.prototype, "followers", null);
__decorate([
    (0, common_1.Get)(':username/following'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('username')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", void 0)
], ProfileusersController.prototype, "following", null);
exports.ProfileusersController = ProfileusersController = __decorate([
    (0, common_1.Controller)('orgs/:orgId/profileusers'),
    __metadata("design:paramtypes", [profileusers_service_1.ProfileusersService,
        follow_service_1.FollowService,
        contribution_service_1.ContributionService])
], ProfileusersController);
//# sourceMappingURL=profileusers.controller.js.map