// A workspace's category: a named shelf for spaces and their cards. Cards
// and spaces store the category's slug; this row holds how it looks and
// behaves (name, icon, colour, phase model) and its order in pickers.
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Organization } from '../../organization/organization.entity';
import { ProfileUser } from '../../profileusers/profileuser.entity';

export type PhaseModel = 'phases' | 'roadmap';

@Entity()
@Unique(['organization', 'slug'])
export class OrgCategory {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @ManyToOne(() => Organization, { onDelete: 'CASCADE', nullable: false })
  organization: Organization;

  /** Stable id stored on cards and spaces. Never changes after creation. */
  @Column({ type: 'varchar', length: 64 })
  slug: string;

  @Column({ type: 'varchar', length: 40 })
  name: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description?: string | null;

  /** One of CATEGORY_ICONS. */
  @Column({ type: 'varchar', length: 32, default: 'folder' })
  icon: string;

  /** One of CATEGORY_COLORS. */
  @Column({ type: 'varchar', length: 16, default: 'slate' })
  color: string;

  /** How cards in this category are staged: thinking phases or roadmap buckets. */
  @Column({ type: 'varchar', length: 16, default: 'phases' })
  phaseModel: PhaseModel;

  @Column({ type: 'int', default: 0 })
  position: number;

  /** Hidden from pickers; its spaces and cards stay where they are. */
  @Column({ default: false })
  archived: boolean;

  @ManyToOne(() => ProfileUser, { nullable: true, onDelete: 'SET NULL' })
  createdBy?: ProfileUser | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
