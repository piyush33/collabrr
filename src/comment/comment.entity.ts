import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  ManyToOne,
  OneToMany,
  CreateDateColumn,
} from 'typeorm';
import { Homefeed } from '../homefeed/homefeed.entity';
import { Reply } from './reply.entity';
import { Organization } from 'src/organization/organization.entity';

@Entity()
export class Comment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  username: string;

  @Column({ nullable: true })
  image: string;

  @Column()
  comment: string;

  @ManyToOne(() => Organization, { eager: true })
  organization: Organization;

  @ManyToOne(() => Homefeed, (homefeed) => homefeed.comments, {
    onDelete: 'CASCADE',
  })
  homefeedItem: Homefeed;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @OneToMany(() => Reply, (reply) => reply.comment, { cascade: true })
  replies: Reply[];
}
