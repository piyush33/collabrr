import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  ManyToOne,
  Unique,
  JoinColumn,
} from 'typeorm';
import { ProfileUser } from '../profileusers/profileuser.entity';
import { ProfileFeedItem } from '../profilefeed/profilefeed-item.entity';
import { Homefeed } from '../homefeed/homefeed.entity';
import { Organization } from 'src/organization/organization.entity';

@Entity()
@Unique(['user', 'homefeedItem'])
export class Repost {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => ProfileUser, (user) => user.reposts)
  user: ProfileUser;

  @ManyToOne(() => ProfileFeedItem, (feedItem) => feedItem.reposts)
  feedItem: ProfileFeedItem;

  @ManyToOne(() => Homefeed, (homefeedItem) => homefeedItem.reposts, {
    onDelete: 'CASCADE',
  })
  homefeedItem: Homefeed;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'organizationId' })
  organization?: Organization;

  /** When the person did it. Null for rows from before this was recorded. */
  @Column({ type: 'timestamptz', nullable: true })
  createdAt?: Date | null;
}
