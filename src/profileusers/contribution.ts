// src/profileusers/contribution.ts
//
// The three contribution signals on a profile, as pure functions over rows
// the service reads. Nothing here ranks people or takes anything away: each
// signal only grows, and every number comes with the cards behind it.
//
//  - Persona: the kind of thinker someone is, from the card types and phases
//    they work in. Every persona is one a team needs; there is no best one.
//  - Velocity: how actively they've been adding to the org's thinking lately
//    (cards and comments per week), with the last 12 weeks.
//  - Ripples: how far their thinking travelled. Cards that cite theirs with
//    @id, cards that cite those, and decisions their cards fed into.

export type PersonaId =
  | 'explorer'
  | 'challenger'
  | 'investigator'
  | 'experimenter'
  | 'synthesizer'
  | 'builder'
  | 'chronicler';

export const PERSONAS: Record<PersonaId, { name: string; blurb: string }> = {
  explorer: {
    name: 'Explorer',
    blurb: 'Maps the problem: asks the questions and brings in the customer before anyone settles.',
  },
  challenger: {
    name: 'Challenger',
    blurb: 'Tests ideas: raises counter-claims, risks and blockers so the team decides with eyes open.',
  },
  investigator: {
    name: 'Investigator',
    blurb: 'Grounds the debate: brings the evidence and the numbers that settle it.',
  },
  experimenter: {
    name: 'Experimenter',
    blurb: 'Opens options: proposes hypotheses, states assumptions and tries things.',
  },
  synthesizer: {
    name: 'Synthesizer',
    blurb: 'Pulls threads together: turns a spread of views into a reasoned call.',
  },
  builder: {
    name: 'Builder',
    blurb: 'Makes it real: specs, designs, mitigations and the work that ships.',
  },
  chronicler: {
    name: 'Chronicler',
    blurb: 'Keeps the memory: status, retros and what the team learned.',
  },
};

/** What each card type says about how someone thinks (weights sum to 1). */
const ROLE_PERSONA: Record<string, Partial<Record<PersonaId, number>>> = {
  question: { explorer: 1 },
  'customer-voice': { explorer: 0.6, investigator: 0.4 },
  'counter-claim': { challenger: 1 },
  risk: { challenger: 1 },
  blocker: { challenger: 0.6, builder: 0.4 },
  evidence: { investigator: 1 },
  experiment: { experimenter: 0.6, investigator: 0.4 },
  assumption: { experimenter: 1 },
  claim: { experimenter: 0.5, synthesizer: 0.5 },
  feature: { experimenter: 0.5, builder: 0.5 },
  'decision-rationale': { synthesizer: 1 },
  mitigation: { builder: 0.6, challenger: 0.4 },
  'design-artifact': { builder: 1 },
  dependency: { builder: 1 },
  bug: { builder: 1 },
  'status-update': { chronicler: 1 },
};

/** Where in the arc someone shows up says something too, at half weight. */
const PHASE_PERSONA: Record<string, PersonaId> = {
  'seed-initial-discuss': 'explorer',
  'discovery-brainstorm': 'explorer',
  'hypothesis-options': 'experimenter',
  decision: 'synthesizer',
  'specs-solutioning': 'builder',
  artifact: 'builder',
  'documentation-narrative': 'builder',
  'task-execution': 'builder',
  'retro-learning': 'chronicler',
};

export const ROLE_TOTAL = Object.keys(ROLE_PERSONA).length; // 16
export const PHASE_TOTAL = 8; // the live phases, backlog aside

export type CardRow = {
  id: number;
  title: string | null;
  roles: string[] | null;
  phase: string | null;
  layerId: number | null;
  space: string | null;
};

/** Below this many typed cards the shape isn't telling yet. */
const MIN_FOR_PERSONA = 3;

export function persona(cards: CardRow[]) {
  const score = Object.fromEntries(Object.keys(PERSONAS).map((k) => [k, 0])) as Record<PersonaId, number>;
  const roles = new Set<string>();
  const phases = new Set<string>();
  let typed = 0;
  for (const c of cards) {
    const rs = (c.roles ?? []).filter((r) => ROLE_PERSONA[r]);
    const ph = c.phase && c.phase !== 'backlog' ? (c.phase === 'documentation-narrative' ? 'artifact' : c.phase) : null;
    if (rs.length || (ph && PHASE_PERSONA[ph])) typed++;
    // A card with several types splits its one vote between them.
    for (const r of rs) {
      roles.add(r);
      for (const [p, w] of Object.entries(ROLE_PERSONA[r])) score[p as PersonaId] += (w as number) / rs.length;
    }
    if (ph && PHASE_PERSONA[ph]) {
      phases.add(ph);
      score[PHASE_PERSONA[ph]] += 0.5;
    }
  }
  const sum = Object.values(score).reduce((a, b) => a + b, 0);
  const shape = (Object.keys(PERSONAS) as PersonaId[]).map((id) => ({
    id,
    name: PERSONAS[id].name,
    share: sum ? Math.round((score[id] / sum) * 100) / 100 : 0,
  }));
  const ranked = [...shape].sort((a, b) => b.share - a.share);
  const forming = typed < MIN_FOR_PERSONA || !sum;
  const top = forming ? null : ranked[0];
  // A close second is part of who they are, not a footnote.
  // A tie for second says nothing about which one they lean to, so name neither.
  const second =
    top && ranked[1].share > 0 && ranked[1].share >= top.share * 0.6 && ranked[1].share > ranked[2].share ? ranked[1] : null;
  return {
    id: top?.id ?? null,
    name: top ? PERSONAS[top.id].name : null,
    blurb: top ? PERSONAS[top.id].blurb : null,
    secondary: second ? { id: second.id, name: second.name } : null,
    shape,
    range: { roles: roles.size, rolesTotal: ROLE_TOTAL, phases: phases.size, phasesTotal: PHASE_TOTAL },
    typedCards: typed,
    minCards: MIN_FOR_PERSONA,
  };
}

/** `weeks[0]` is 11 weeks ago, `weeks[11]` is this week. */
export function velocity(byWeekAgo: { wk: number; n: number }[]) {
  const weeks = Array<number>(12).fill(0);
  for (const { wk, n } of byWeekAgo) if (wk >= 0 && wk < 12) weeks[11 - wk] += Number(n);
  const last4 = weeks.slice(8).reduce((a, b) => a + b, 0);
  const prev4 = weeks.slice(4, 8).reduce((a, b) => a + b, 0);
  const perWeek = Math.round((last4 / 4) * 10) / 10;
  // Gentle words only: a quiet month is a pause, not a failing.
  const trend =
    last4 === 0
      ? 'resting'
      : prev4 === 0
        ? 'rising'
        : last4 >= prev4 * 1.25
          ? 'rising'
          : last4 <= prev4 * 0.75
            ? 'easing'
            : 'steady';
  return { perWeek, trend, weeks, last4, total12: weeks.reduce((a, b) => a + b, 0) };
}

export type EdgeRow = { fromId: number; fromUser: number; fromLayer: number | null; fromPhase: string | null; toId: number };
export type DecisionRow = {
  layerId: number;
  pointId: string;
  position: number | null;
  points: { id: string; question?: string; positions?: { stance?: string; cardIds?: number[] }[] }[] | null;
  /** The AI's reading of how cards shaped this call, once it's done. */
  influence?: { status: string; influences: { cardId: number; level: 1 | 2 | 3; how: string }[] } | null;
};

/**
 * How much each kind of ripple counts. Shown to people, so keep it simple:
 * a citation counts more the further it travelled from where the card was
 * posted, and a decision by how much their thinking shaped it.
 */
export const RIPPLE_WEIGHTS = {
  /** Cited by a card in the same space and the same phase. */
  samePhase: 1,
  /** Cited from another phase of the same space. */
  otherPhase: 2,
  /** Cited from another space (or from the feed, for a space card and back). */
  otherSpace: 3,
  /** A decision, by how much their thinking shaped it. */
  decisive: 3,
  shaped: 2,
  informed: 1,
};
const LEVEL_WEIGHT = { 3: RIPPLE_WEIGHTS.decisive, 2: RIPPLE_WEIGHTS.shaped, 1: RIPPLE_WEIGHTS.informed } as const;
export const LEVEL_NAME = { 3: 'decisive', 2: 'shaped', 1: 'informed' } as const;

type Reach = 'samePhase' | 'otherPhase' | 'otherSpace';
const livePh = (p: string | null | undefined) => (p === 'documentation-narrative' ? 'artifact' : (p ?? null));
/** How far a citation travelled from the card it cites. */
const reach = (to: CardRow, e: EdgeRow): Reach =>
  (to.layerId ?? null) !== (e.fromLayer ?? null) ? 'otherSpace' : livePh(to.phase) !== livePh(e.fromPhase) ? 'otherPhase' : 'samePhase';

export function ripples(mine: CardRow[], subjectId: number, edges: EdgeRow[], decisions: DecisionRow[]) {
  const byId = new Map(mine.map((c) => [c.id, c]));
  const ids = new Set(byId.keys());
  const blank = () => ({ samePhase: 0, otherPhase: 0, otherSpace: 0 });
  // Citations: another person's card naming one of theirs with @id, each
  // (citing card, their card) pair once, by how far it travelled.
  const reachTotal = blank();
  const perCard = new Map<number, { reach: ReturnType<typeof blank>; decisions: number; weight: number; how: string | null }>();
  const at = (id: number) => {
    let v = perCard.get(id);
    if (!v) perCard.set(id, (v = { reach: blank(), decisions: 0, weight: 0, how: null }));
    return v;
  };
  const counted = new Set<string>();
  for (const e of edges) {
    const to = byId.get(e.toId);
    if (!to || e.fromUser === subjectId || ids.has(e.fromId) || e.fromId === e.toId) continue;
    const k = `${e.fromId}>${e.toId}`;
    if (counted.has(k)) continue;
    counted.add(k);
    const r = reach(to, e);
    reachTotal[r]++;
    at(e.toId).reach[r]++;
  }
  // Decisions. Once the AI has read a call, how much their cards shaped it
  // (a losing counter-claim can be decisive). Until then, a stand-in from the
  // positions: a card behind the chosen one counts as decisive, behind
  // another as having shaped the debate.
  const levels = { 3: 0, 2: 0, 1: 0 };
  let reading = 0;
  const shaped: { question: string; level: 1 | 2 | 3; how: string | null; cardId: number; byAi: boolean }[] = [];
  for (const d of decisions) {
    const p = (d.points ?? []).find((x) => x.id === d.pointId);
    if (!p) continue;
    const hits: { cardId: number; level: 1 | 2 | 3; how: string | null }[] = [];
    const ai = d.influence?.status === 'done';
    if (ai) {
      for (const f of d.influence!.influences ?? []) if (ids.has(f.cardId)) hits.push(f);
    } else {
      (p.positions ?? []).forEach((pos, i) => {
        for (const id of pos.cardIds ?? []) if (ids.has(id)) hits.push({ cardId: id, level: d.position === i ? 3 : 2, how: null });
      });
      if (hits.length && d.influence?.status === 'pending') reading++;
    }
    if (!hits.length) continue;
    const best = hits.reduce((a, b) => (b.level > a.level ? b : a));
    levels[best.level]++;
    for (const h of hits) {
      const v = at(h.cardId);
      v.decisions++;
      v.weight += LEVEL_WEIGHT[h.level];
      if (h.how && !v.how) v.how = h.how;
    }
    shaped.push({ question: p.question ?? '', level: best.level, how: best.how, cardId: best.cardId, byAi: ai });
  }
  const W = RIPPLE_WEIGHTS;
  const citeScore = (r: ReturnType<typeof blank>) => r.samePhase * W.samePhase + r.otherPhase * W.otherPhase + r.otherSpace * W.otherSpace;
  const total = citeScore(reachTotal) + levels[3] * W.decisive + levels[2] * W.shaped + levels[1] * W.informed;
  // Travelled furthest: their cards by ripples, so a card cited from other
  // phases and other spaces outranks one cited only where it was posted.
  const top = [...perCard.entries()]
    .map(([id, v]) => ({
      id,
      title: byId.get(id)?.title ?? null,
      space: byId.get(id)?.space ?? null,
      layerId: byId.get(id)?.layerId ?? null,
      reach: v.reach,
      decisions: v.decisions,
      how: v.how,
      ripples: citeScore(v.reach) + v.weight,
    }))
    .filter((x) => x.ripples > 0)
    .sort((a, b) => b.ripples - a.ripples || b.reach.otherSpace - a.reach.otherSpace || b.id - a.id)
    .slice(0, 3);
  shaped.sort((a, b) => b.level - a.level);
  return {
    total,
    citations: reachTotal,
    decisions: {
      count: shaped.length,
      decisive: levels[3],
      shaped: levels[2],
      informed: levels[1],
      /** Calls still being read by the AI (counted from positions for now). */
      reading,
      list: shaped.slice(0, 4),
    },
    top,
    weights: W,
  };
}

/**
 * Everyone's ripples in the org, scored the same way as a profile, for the
 * "how this compares" chip. Only settled inputs count: citations, and
 * decisions the AI has finished reading (no stand-ins for pending ones), so
 * the comparison is stable and fair. Cards are the ones the viewer can see.
 */
export function orgRipples(
  cards: (CardRow & { author: number })[],
  edges: EdgeRow[],
  decisions: { influences: { cardId: number; level: 1 | 2 | 3 }[] }[],
): Map<number, number> {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const totals = new Map<number, number>();
  const add = (author: number, n: number) => totals.set(author, (totals.get(author) ?? 0) + n);
  const counted = new Set<string>();
  for (const e of edges) {
    const to = byId.get(e.toId);
    if (!to || !byId.has(e.fromId) || e.fromId === e.toId || e.fromUser === to.author) continue;
    const k = `${e.fromId}>${e.toId}`;
    if (counted.has(k)) continue;
    counted.add(k);
    add(to.author, RIPPLE_WEIGHTS[reach(to, e)]);
  }
  for (const d of decisions) {
    const best = new Map<number, 1 | 2 | 3>();
    for (const f of d.influences) {
      const c = byId.get(f.cardId);
      if (c && f.level > (best.get(c.author) ?? 0)) best.set(c.author, f.level);
    }
    for (const [author, level] of best) add(author, LEVEL_WEIGHT[level]);
  }
  return totals;
}

/** Below this many people who've posted, a comparison says nothing. */
const MIN_FOR_STANDING = 3;

/**
 * Where someone's ripples stand among the people who've posted in the org.
 * Only ever appreciative: a label for the top half and above, nothing
 * otherwise, and nothing at all for no ripples or a tiny workspace.
 */
export function standing(totals: Map<number, number>, contributors: Set<number>, subjectId: number) {
  const n = contributors.size;
  const mine = totals.get(subjectId) ?? 0;
  if (n < MIN_FOR_STANDING || mine <= 0 || !contributors.has(subjectId)) return null;
  let above = 0;
  let below = 0;
  for (const id of contributors) {
    const v = totals.get(id) ?? 0;
    if (id === subjectId) continue;
    if (v > mine) above++;
    else if (v < mine) below++;
  }
  const rank = above + 1;
  const label = rank === 1 ? 'top-1' : rank <= Math.ceil(n * 0.1) ? 'top-10' : rank <= Math.ceil(n * 0.25) ? 'top-25' : rank <= Math.ceil(n * 0.5) ? 'top-50' : null;
  if (!label) return null;
  return {
    label,
    /** Share of the other people who've posted that they have more ripples than. */
    moreThan: Math.round((below / (n - 1)) * 100),
    contributors: n,
  };
}
