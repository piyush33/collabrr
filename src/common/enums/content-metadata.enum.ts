export enum Phase {
  BACKLOG = 'backlog',
  SEED_INITIAL_DISCUSS = 'seed-initial-discuss',
  DISCOVERY_BRAINSTORM = 'discovery-brainstorm',
  HYPOTHESIS_OPTIONS = 'hypothesis-options',
  SPECS_SOLUTIONING = 'specs-solutioning',
  DECISION = 'decision',
  TASK_EXECUTION = 'task-execution',
  // Retired Dec 2026: these cards became artifacts. Kept because Postgres
  // can't drop an enum value; livePhase() maps it on write.
  DOCUMENTATION_NARR = 'documentation-narrative',
  RETRO_LEARNING = 'retro-learning',
  // Added Dec 2026. Postgres enums only grow at the end, and the value must
  // exist before deploy: ALTER TYPE phase_enum ADD VALUE IF NOT EXISTS 'artifact';
  ARTIFACT = 'artifact',
}

export enum RoleType {
  FEATURE = 'feature',
  BUG = 'bug',
  QUESTION = 'question',
  CLAIM = 'claim',
  COUNTER_CLAIM = 'counter-claim',
  EVIDENCE = 'evidence',
  RISK = 'risk',
  MITIGATION = 'mitigation',
  ASSUMPTION = 'assumption',
  DECISION_RATIONALE = 'decision-rationale',
  CUSTOMER_VOICE = 'customer-voice',
  DESIGN_ARTIFACT = 'design-artifact',
  EXPERIMENT = 'experiment',
  BLOCKER = 'blocker',
  DEPENDENCY = 'dependency',
  STATUS_UPDATE = 'status-update',
}

/** Phase to store for an incoming phase: retired phases map to their successor. */
export const livePhase = (p?: Phase | null): Phase | null =>
  p === Phase.DOCUMENTATION_NARR ? Phase.ARTIFACT : (p ?? null);
