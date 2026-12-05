// src/homefeed/linked-card-layer.entity.ts
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  Unique,
  Index,
} from 'typeorm';
import { Organization } from 'src/organization/organization.entity';
import { ProfileUser } from 'src/profileusers/profileuser.entity';
import { Homefeed } from './homefeed.entity';
import { LayerMember } from './layer-member.entity'; // if you already have one
import { IDX_LAYER_TOPIC_TRGM } from './search.sql';

@Entity()
@Unique(['organization', 'key'])
// Made by SearchService at startup; declared so schema sync leaves it alone.
@Index(IDX_LAYER_TOPIC_TRGM, { synchronize: false })
export class LinkedCardLayer {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @ManyToOne(() => Organization, (o) => o.layers, {
    eager: true,
    nullable: false,
  })
  organization: Organization;

  @ManyToOne(() => ProfileUser, { eager: true, nullable: true })
  createdBy?: ProfileUser;

  // stable identifier (what your UI can keep using)
  @Index()
  @Column()
  key: number;

  @Column({ nullable: true })
  title?: string;

  @Column({ nullable: true })
  description?: string;

  /**
   * What the space is about. Set only by SpaceTopicService's timed sweep:
   * the space's saved AI summary topic when there is one, otherwise one
   * generated from its cards.
   */
  @Column({ type: 'varchar', length: 120, nullable: true })
  topic?: string | null;

  @Column({ type: 'varchar', length: 240, nullable: true })
  tagline?: string | null;

  /** 'summary' or 'auto'. */
  @Column({ type: 'varchar', length: 16, nullable: true, select: false })
  topicSource?: string | null;

  /** Fingerprint of the cards the topic was made from. */
  @Column({ type: 'varchar', length: 32, nullable: true, select: false })
  topicSig?: string | null;

  @Column({ type: 'timestamptz', nullable: true, select: false })
  topicAt?: Date | null;

  /** Set while an instance is generating the topic. */
  @Column({ type: 'timestamptz', nullable: true, select: false })
  topicClaimAt?: Date | null;

  @OneToMany(() => Homefeed, (c) => c.layer)
  cards: Homefeed[];

  @Column({ default: false })
  isLocked: boolean;

  /** The workspace category (OrgCategory slug) the space and its cards sit in. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  category?: string | null;

  @OneToMany(() => LayerMember, (m) => m.layer)
  members: LayerMember[];

  @Column({ type: 'timestamptz', default: () => 'CURRENT_TIMESTAMP' })
  createdAt: Date;
}
