// src/profileusers/decision-influence.entity.ts
import {
  Column,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

/** How one card shaped a call: 3 decisive, 2 shaped the debate, 1 informed it. */
export type CardInfluence = {
  cardId: number;
  level: 1 | 2 | 3;
  how: string;
  /** For decisions recorded as cards: the decision (as the AI summed it up) and its cards. */
  decision?: string;
  decisionIds?: number[];
};

/**
 * The AI's reading of how the space's cards shaped one Converge decision,
 * made once per call and kept: `signature` is the call it was read for
 * (position, reason, time), so a remade call is read again and a reopened
 * one is simply no longer joined to a decision.
 */
@Entity()
@Unique(['layerId', 'pointId'])
export class DecisionInfluence {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column()
  layerId: number;

  @Column({ length: 64 })
  pointId: string;

  @Column({ length: 64 })
  signature: string;

  /** 'pending' while being read, then 'done' or 'error'. */
  @Column({ length: 16 })
  status: string;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  influences: CardInfluence[];

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
