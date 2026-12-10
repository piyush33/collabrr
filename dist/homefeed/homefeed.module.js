"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HomefeedModule = void 0;
const open_spaces_controller_1 = require("./open-spaces.controller");
const open_spaces_service_1 = require("./open-spaces.service");
const artifact_share_controller_1 = require("./artifact-share.controller");
const search_controller_1 = require("./search.controller");
const search_service_1 = require("./search.service");
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const homefeed_entity_1 = require("./homefeed.entity");
const user_interaction_entity_1 = require("./user-interaction.entity");
const homefeed_service_1 = require("./homefeed.service");
const homefeed_controller_1 = require("./homefeed.controller");
const profileuser_entity_1 = require("../profileusers/profileuser.entity");
const organization_entity_1 = require("../organization/organization.entity");
const organization_member_entity_1 = require("../organization/organization-member.entity");
const team_entity_1 = require("../organization/team.entity");
const team_member_entity_1 = require("../organization/team-member.entity");
const team_card_access_entity_1 = require("../organization/team-card-access.entity");
const linked_card_layer_entity_1 = require("./linked-card-layer.entity");
const layer_member_entity_1 = require("./layer-member.entity");
const layer_summary_entity_1 = require("./layer-summary.entity");
const layer_summary_service_1 = require("./layer-summary.service");
const layer_summary_controller_1 = require("./layer-summary.controller");
const ai_job_entity_1 = require("./ai/ai-job.entity");
const ai_service_1 = require("./ai/ai.service");
const ai_controller_1 = require("./ai/ai.controller");
const org_ai_result_entity_1 = require("./ai/org-ai-result.entity");
const space_ideas_service_1 = require("./ai/space-ideas.service");
const space_ideas_controller_1 = require("./ai/space-ideas.controller");
const feed_service_1 = require("./feed.service");
const space_topic_service_1 = require("./space-topic.service");
const feed_controller_1 = require("./feed.controller");
const notification_module_1 = require("../notification/notification.module");
const think_entities_1 = require("./think/think.entities");
const think_service_1 = require("./think/think.service");
const converge_service_1 = require("./think/converge.service");
const think_controller_1 = require("./think/think.controller");
const card_interactions_service_1 = require("./card-interactions.service");
const card_interactions_controller_1 = require("./card-interactions.controller");
const space_members_service_1 = require("./space-members.service");
const space_members_controller_1 = require("./space-members.controller");
const org_category_entity_1 = require("./categories/org-category.entity");
const categories_service_1 = require("./categories/categories.service");
const categories_controller_1 = require("./categories/categories.controller");
let HomefeedModule = class HomefeedModule {
};
exports.HomefeedModule = HomefeedModule;
exports.HomefeedModule = HomefeedModule = __decorate([
    (0, common_1.Module)({
        imports: [
            typeorm_1.TypeOrmModule.forFeature([
                homefeed_entity_1.Homefeed,
                user_interaction_entity_1.UserInteraction,
                profileuser_entity_1.ProfileUser,
                organization_entity_1.Organization,
                organization_member_entity_1.OrganizationMember,
                team_entity_1.Team,
                team_member_entity_1.TeamMember,
                team_card_access_entity_1.TeamCardAccess,
                linked_card_layer_entity_1.LinkedCardLayer,
                layer_member_entity_1.LayerMember,
                layer_summary_entity_1.LayerSummary,
                ai_job_entity_1.AiJob,
                org_ai_result_entity_1.OrgAiResult,
                think_entities_1.ThinkTask,
                think_entities_1.ConvergeReading,
                think_entities_1.ConvergeVote,
                think_entities_1.ConvergeTimer,
                think_entities_1.ConvergeDecision,
                org_category_entity_1.OrgCategory,
            ]),
            notification_module_1.NotificationModule,
        ],
        controllers: [
            homefeed_controller_1.HomefeedController,
            open_spaces_controller_1.OpenSpacesController,
            layer_summary_controller_1.LayerSummaryController,
            ai_controller_1.AiController,
            space_ideas_controller_1.SpaceIdeasController,
            feed_controller_1.FeedController,
            think_controller_1.ThinkController,
            artifact_share_controller_1.ArtifactShareController,
            search_controller_1.SearchController,
            card_interactions_controller_1.CardInteractionsController,
            space_members_controller_1.SpaceMembersController,
            categories_controller_1.CategoriesController,
        ],
        providers: [
            homefeed_service_1.HomefeedService,
            open_spaces_service_1.OpenSpacesService,
            card_interactions_service_1.CardInteractionsService,
            space_members_service_1.SpaceMembersService,
            search_service_1.SearchService,
            layer_summary_service_1.LayerSummaryService,
            ai_service_1.AiService,
            space_ideas_service_1.SpaceIdeasService,
            feed_service_1.FeedService,
            think_service_1.ThinkService,
            converge_service_1.ConvergeService,
            space_topic_service_1.SpaceTopicService,
            categories_service_1.CategoriesService,
        ],
        exports: [homefeed_service_1.HomefeedService, card_interactions_service_1.CardInteractionsService, categories_service_1.CategoriesService],
    })
], HomefeedModule);
//# sourceMappingURL=homefeed.module.js.map