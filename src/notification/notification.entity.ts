import { Entity, Column, PrimaryGeneratedColumn, ManyToOne } from 'typeorm';
import { ProfileUser } from '../profileusers/profileuser.entity';
import { Homefeed } from '../homefeed/homefeed.entity';
import { Organization } from 'src/organization/organization.entity';
import { LinkedCardLayer } from 'src/homefeed/linked-card-layer.entity';

@Entity()
export class Notification {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  // liked | reposted | commented | replied | mentioned | followed | space_added
  type: string;

  @ManyToOne(() => Organization, { eager: true })
  organization: Organization;

  @ManyToOne(() => ProfileUser, (user) => user.notifications, {
    onDelete: 'CASCADE',
  })
  user: ProfileUser; // The user who performed the action (liked or reposted)

  @ManyToOne(() => Homefeed, (item) => item.notifications, {
    onDelete: 'CASCADE',
  })
  homefeedItem: Homefeed; // The item that was liked or reposted

  @ManyToOne(() => ProfileUser, (user) => user.notificationsReceived, {
    onDelete: 'CASCADE',
  })
  targetUser: ProfileUser; // The main user who receives the notification

  /** The space, for "added you to a space". */
  @ManyToOne(() => LinkedCardLayer, { nullable: true, onDelete: 'CASCADE' })
  layer?: LinkedCardLayer | null;

  /** A short preview (the comment text) shown under the title. */
  @Column({ type: 'varchar', length: 200, nullable: true })
  snippet?: string | null;

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  createdAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  readAt: Date | null;

  // convenience getter (optional)
  get isRead(): boolean {
    return !!this.readAt;
  }
}
