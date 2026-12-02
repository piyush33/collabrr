// src/ai-usage/ai-usage.entities.ts
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** One Gemini call: who it was for, what it used, what it cost us. */
@Entity()
@Index('idx_ai_usage_org_time', ['orgId', 'createdAt'])
export class AiUsageEvent {
  @PrimaryGeneratedColumn('increment', { type: 'bigint' })
  id: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  /** Null when no org context was set (shows up as "unattributed"). */
  @Column({ type: 'int', nullable: true })
  orgId: number | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  username: string | null;

  @Column({ type: 'varchar', length: 40 })
  feature: string;

  @Column({ type: 'int', nullable: true })
  layerId: number | null;

  @Column({ type: 'varchar', length: 80 })
  model: string;

  @Column({ type: 'int', default: 0 })
  inputTokens: number;

  /** Text output, thinking included. */
  @Column({ type: 'int', default: 0 })
  outputTokens: number;

  @Column({ type: 'int', default: 0 })
  thinkingTokens: number;

  @Column({ type: 'int', default: 0 })
  imageTokens: number;

  @Column({ type: 'int', default: 0 })
  images: number;

  @Column({ type: 'int', default: 0 })
  groundedSearches: number;

  /** Our cost in micro-dollars (1e-6 USD), at the list price of the day. */
  @Column({ type: 'bigint', default: 0 })
  costMicros: string;

  /** False when the model had no known price (cost is an estimate). */
  @Column({ default: true })
  priceKnown: boolean;

  /** Billed to the org (all work done for it, background upkeep included). */
  @Column({ default: true })
  billable: boolean;

  /** False when the call failed after Google counted tokens. */
  @Column({ default: true })
  ok: boolean;
}

/** How an org is billed for AI. Missing row = defaults (see AiUsageService). */
@Entity()
export class AiOrgPlan {
  @PrimaryColumn({ type: 'int' })
  orgId: number;

  /** Billed = our cost × markup. */
  @Column({ type: 'numeric', precision: 8, scale: 3, default: 1 })
  markup: string;

  /** Included AI spend per calendar month (UTC), in billed USD; null = no allowance set. */
  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  monthlyAllowanceUsd: string | null;

  /** Stop AI calls once the allowance is used (else allow and bill overage). */
  @Column({ default: false })
  hardCap: boolean;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
