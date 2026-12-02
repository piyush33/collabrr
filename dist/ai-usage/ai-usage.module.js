"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiUsageModule = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const ai_usage_entities_1 = require("./ai-usage.entities");
const ai_usage_controller_1 = require("./ai-usage.controller");
const ai_usage_service_1 = require("./ai-usage.service");
let AiUsageModule = class AiUsageModule {
};
exports.AiUsageModule = AiUsageModule;
exports.AiUsageModule = AiUsageModule = __decorate([
    (0, common_1.Global)(),
    (0, common_1.Module)({
        imports: [typeorm_1.TypeOrmModule.forFeature([ai_usage_entities_1.AiUsageEvent, ai_usage_entities_1.AiOrgPlan])],
        controllers: [ai_usage_controller_1.AiUsageController],
        providers: [ai_usage_service_1.AiUsageService],
        exports: [ai_usage_service_1.AiUsageService],
    })
], AiUsageModule);
//# sourceMappingURL=ai-usage.module.js.map