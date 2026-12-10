import { Module } from '@nestjs/common';
import { ProfileusersService } from './profileusers.service';
import { ProfileusersController } from './profileusers.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProfileUser } from './profileuser.entity';
import { ProfileFeedItem } from '../profilefeed/profilefeed-item.entity';
import { Follower } from './follower.entity';
import { Following } from './follower.entity';
import { OrganizationMember } from 'src/organization/organization-member.entity';
import { Organization } from 'src/organization/organization.entity';
import { Follow } from './follow.entity';
import { FollowService } from './follow.service';
import { ContributionService } from './contribution.service';
import { DecisionInfluence } from './decision-influence.entity';
import { DecisionInfluenceService } from './decision-influence.service';
import { NotificationModule } from '../notification/notification.module';

@Module({
  imports: [
    NotificationModule,
    TypeOrmModule.forFeature([
      ProfileUser,
      ProfileFeedItem,
      Follower,
      Follow,
      Following,
      OrganizationMember,
      Organization,
      DecisionInfluence,
    ]),
  ],
  providers: [ProfileusersService, FollowService, ContributionService, DecisionInfluenceService],
  controllers: [ProfileusersController],
  exports: [ProfileusersService],
})
export class ProfileusersModule {}
