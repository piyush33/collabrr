import { Module } from '@nestjs/common';
import { LeadsModule } from './leads/leads.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { HomefeedModule } from './homefeed/homefeed.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ProfileusersModule } from './profileusers/profileusers.module';
import { ProfileFeedModule } from './profilefeed/profilefeed.module';
import { ProfileUser } from './profileusers/profileuser.entity';
import { ProfileFeedItem } from './profilefeed/profilefeed-item.entity';
import { Homefeed } from './homefeed/homefeed.entity';
import { User } from './users/user.entity';
import { Follower, Following } from './profileusers/follower.entity';
import { LikeModule } from './like/like.module';
import { RepostModule } from './repost/repost.module';
import { SaveModule } from './save/save.module';
import { Like } from './like/like.entity';
import { Repost } from './repost/repost.entity';
import { Save } from './save/save.entity';
import { Reply } from './comment/reply.entity';
import { Comment } from './comment/comment.entity';
import { CommentModule } from './comment/comment.module';
import { UserInteraction } from './homefeed/user-interaction.entity';
import { MessageModule } from './message/message.module';
import { Message } from './message/message.entity';
import { Conversation } from './message/conversation.entity';
import { NotificationModule } from './notification/notification.module';
import { Notification } from './notification/notification.entity';
import { S3Module } from './s3/s3.module';
import { OrganizationModule } from './organization/organization.module';
import { InvitationModule } from './invitation/invitation.module';
import { AiUsageModule } from './ai-usage/ai-usage.module';
import { APP_GUARD } from '@nestjs/core';
import { AccessGuard } from './common/auth/access.guard';
import { MailModule } from './common/mail/mail.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true, // makes ConfigModule global, no need to import it in other modules
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get<string>('DB_HOST'),
        port: configService.get<number>('DB_PORT'),
        username: configService.get<string>('DB_USERNAME'),
        password: configService.get<string>('DB_PASSWORD'),
        database: configService.get<string>('DB_NAME'),
        autoLoadEntities: true,
        synchronize: true,
        // DB_SSL=false for a local Postgres; RDS needs SSL (no full CA chain).
        ssl:
          configService.get<string>('DB_SSL') === 'false'
            ? false
            : { rejectUnauthorized: false },
      }),
      inject: [ConfigService],
    }),
    HomefeedModule,
    AuthModule,
    UsersModule,
    ProfileusersModule,
    ProfileFeedModule,
    LikeModule,
    RepostModule,
    SaveModule,
    CommentModule,
    MessageModule,
    NotificationModule,
    S3Module,
    OrganizationModule,
    InvitationModule,
    LeadsModule,
    AiUsageModule,
    MailModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Every request: login (unless @Public), acting user, workspace and space access.
    { provide: APP_GUARD, useClass: AccessGuard },
  ],
})
export class AppModule {}
