import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommentService } from './comment.service';
import { CommentController } from './comment.controller';
import { Comment } from './comment.entity';
import { Reply } from './reply.entity';
import { Homefeed } from '../homefeed/homefeed.entity';
import { ProfileUser } from '../profileusers/profileuser.entity';
import { HomefeedModule } from '../homefeed/homefeed.module';
import { NotificationModule } from '../notification/notification.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Comment, Reply, Homefeed, ProfileUser]),
    HomefeedModule,
    NotificationModule,
  ],
  providers: [CommentService],
  controllers: [CommentController],
})
export class CommentModule {}
