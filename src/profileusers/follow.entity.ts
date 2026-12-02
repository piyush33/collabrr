// src/profileusers/follow.entity.ts
//
// "follower follows followee" in a workspace: one row per pair, written
// only by the server from the follower's login. Replaces the old pair of
// Follower/Following rows the browser wrote separately (copied over once,
// see FollowService.onModuleInit).
import {
  Check,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { ProfileUser } from './profileuser.entity';
import { Organization } from '../organization/organization.entity';

@Entity()
@Unique('uq_follow_pair', ['organization', 'follower', 'followee'])
@Check('ck_follow_not_self', '"followerId" <> "followeeId"')
@Index('idx_follow_followee', ['organization', 'followee'])
export class Follow {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE', nullable: false })
  organization: Organization;

  @ManyToOne(() => ProfileUser, { onDelete: 'CASCADE', nullable: false })
  follower: ProfileUser;

  @ManyToOne(() => ProfileUser, { onDelete: 'CASCADE', nullable: false })
  followee: ProfileUser;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
