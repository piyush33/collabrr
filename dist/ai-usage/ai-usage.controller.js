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
exports.AiUsageController = void 0;
const common_1 = require("@nestjs/common");
const jwt_auth_guard_1 = require("../auth/jwt-auth.guard");
const ai_usage_service_1 = require("./ai-usage.service");
let AiUsageController = class AiUsageController {
    constructor(usage) {
        this.usage = usage;
    }
    username(req) {
        const u = req?.user?.username;
        if (!u)
            throw new common_1.UnauthorizedException();
        return u;
    }
    org(orgId, month, req) {
        return this.usage.orgReport(orgId, this.username(req), month);
    }
    platform(month, req) {
        return this.usage.platformReport(this.username(req), month);
    }
    setPlan(orgId, body, req) {
        return this.usage.setPlan(this.username(req), orgId, body ?? {});
    }
};
exports.AiUsageController = AiUsageController;
__decorate([
    (0, common_1.Get)('orgs/:orgId/ai-usage'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Query)('month')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", void 0)
], AiUsageController.prototype, "org", null);
__decorate([
    (0, common_1.Get)('admin/ai-usage'),
    __param(0, (0, common_1.Query)('month')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], AiUsageController.prototype, "platform", null);
__decorate([
    (0, common_1.Put)('admin/orgs/:orgId/ai-plan'),
    __param(0, (0, common_1.Param)('orgId', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object, Object]),
    __metadata("design:returntype", void 0)
], AiUsageController.prototype, "setPlan", null);
exports.AiUsageController = AiUsageController = __decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, common_1.Controller)(),
    __metadata("design:paramtypes", [ai_usage_service_1.AiUsageService])
], AiUsageController);
//# sourceMappingURL=ai-usage.controller.js.map