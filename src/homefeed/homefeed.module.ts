// src/homefeed/homefeed.module.ts
import { OpenSpacesController } from './open-spaces.controller';
import { OpenSpacesService } from './open-spaces.service';
import { ArtifactShareController } from './artifact-share.controller';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Homefeed } from './homefeed.entity';
import { UserInteraction } from './user-interaction.entity';
import { HomefeedService } from './homefeed.service';
import { HomefeedController } from './homefeed.controller';

import { ProfileUser } from 'src/profileusers/profileuser.entity';
import { Organization } from 'src/organization/organization.entity';
import { OrganizationMember } from 'src/organization/organization-member.entity';
import { Team } from 'src/organization/team.entity';
import { TeamMember } from 'src/organization/team-member.entity';
import { TeamCardAccess } from 'src/organization/team-card-access.entity';
import { LinkedCardLayer } from './linked-card-layer.entity';
import { LayerMember } from './layer-member.entity';
import { LayerSummary } from './layer-summary.entity';
import { LayerSummaryService } from './layer-summary.service';
import { LayerSummaryController } from './layer-summary.controller';
import { AiJob } from './ai/ai-job.entity';
import { AiService } from './ai/ai.service';
import { AiController } from './ai/ai.controller';
import { OrgAiResult } from './ai/org-ai-result.entity';
import { SpaceIdeasService } from './ai/space-ideas.service';
import { SpaceIdeasController } from './ai/space-ideas.controller';
import { FeedService } from './feed.service';
import { SpaceTopicService } from './space-topic.service';
import { FeedController } from './feed.controller';
import { NotificationModule } from 'src/notification/notification.module';
import {
  ConvergeReading,
  ConvergeTimer,
  ConvergeDecision,
  ConvergeVote,
  ThinkTask,
} from './think/think.entities';
import { ThinkService } from './think/think.service';
import { ConvergeService } from './think/converge.service';
import { ThinkController } from './think/think.controller';
import { CardInteractionsService } from './card-interactions.service';
import { CardInteractionsController } from './card-interactions.controller';
import { SpaceMembersService } from './space-members.service';
import { SpaceMembersController } from './space-members.controller';
import { OrgCategory } from './categories/org-category.entity';
import { CategoriesService } from './categories/categories.service';
import { CategoriesController } from './categories/categories.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Homefeed,
      UserInteraction,
      ProfileUser,
      Organization,
      OrganizationMember,
      Team,
      TeamMember,
      TeamCardAccess,
      LinkedCardLayer,
      LayerMember,
      LayerSummary,
      AiJob,
      OrgAiResult,
      ThinkTask,
      ConvergeReading,
      ConvergeVote,
      ConvergeTimer,
      ConvergeDecision,
      OrgCategory,
    ]),
    NotificationModule,
    // If you have an OrganizationModule that exports TypeOrmModule.forFeature([...]),
    // you could import it here instead, but you must ensure OrganizationMember is exported.
    // OrganizationModule,
  ],
  controllers: [
    HomefeedController,
    OpenSpacesController,
    LayerSummaryController,
    AiController,
    SpaceIdeasController,
    FeedController,
    ThinkController,
    ArtifactShareController,
    SearchController,
    CardInteractionsController,
    SpaceMembersController,
    CategoriesController,
  ],
  providers: [
    HomefeedService,
    OpenSpacesService,
    CardInteractionsService,
    SpaceMembersService,
    SearchService,
    LayerSummaryService,
    AiService,
    SpaceIdeasService,
    FeedService,
    ThinkService,
    ConvergeService,
    SpaceTopicService,
    CategoriesService,
  ],
  exports: [HomefeedService, CardInteractionsService, CategoriesService],
})
export class HomefeedModule {}
