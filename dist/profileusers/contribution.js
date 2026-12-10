"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LEVEL_NAME = exports.RIPPLE_WEIGHTS = exports.PHASE_TOTAL = exports.ROLE_TOTAL = exports.PERSONAS = void 0;
exports.persona = persona;
exports.velocity = velocity;
exports.ripples = ripples;
exports.PERSONAS = {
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
const ROLE_PERSONA = {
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
const PHASE_PERSONA = {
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
exports.ROLE_TOTAL = Object.keys(ROLE_PERSONA).length;
exports.PHASE_TOTAL = 8;
const MIN_FOR_PERSONA = 3;
function persona(cards) {
    const score = Object.fromEntries(Object.keys(exports.PERSONAS).map((k) => [k, 0]));
    const roles = new Set();
    const phases = new Set();
    let typed = 0;
    for (const c of cards) {
        const rs = (c.roles ?? []).filter((r) => ROLE_PERSONA[r]);
        const ph = c.phase && c.phase !== 'backlog' ? (c.phase === 'documentation-narrative' ? 'artifact' : c.phase) : null;
        if (rs.length || (ph && PHASE_PERSONA[ph]))
            typed++;
        for (const r of rs) {
            roles.add(r);
            for (const [p, w] of Object.entries(ROLE_PERSONA[r]))
                score[p] += w / rs.length;
        }
        if (ph && PHASE_PERSONA[ph]) {
            phases.add(ph);
            score[PHASE_PERSONA[ph]] += 0.5;
        }
    }
    const sum = Object.values(score).reduce((a, b) => a + b, 0);
    const shape = Object.keys(exports.PERSONAS).map((id) => ({
        id,
        name: exports.PERSONAS[id].name,
        share: sum ? Math.round((score[id] / sum) * 100) / 100 : 0,
    }));
    const ranked = [...shape].sort((a, b) => b.share - a.share);
    const forming = typed < MIN_FOR_PERSONA || !sum;
    const top = forming ? null : ranked[0];
    const second = top && ranked[1].share > 0 && ranked[1].share >= top.share * 0.6 && ranked[1].share > ranked[2].share ? ranked[1] : null;
    return {
        id: top?.id ?? null,
        name: top ? exports.PERSONAS[top.id].name : null,
        blurb: top ? exports.PERSONAS[top.id].blurb : null,
        secondary: second ? { id: second.id, name: second.name } : null,
        shape,
        range: { roles: roles.size, rolesTotal: exports.ROLE_TOTAL, phases: phases.size, phasesTotal: exports.PHASE_TOTAL },
        typedCards: typed,
        minCards: MIN_FOR_PERSONA,
    };
}
function velocity(byWeekAgo) {
    const weeks = Array(12).fill(0);
    for (const { wk, n } of byWeekAgo)
        if (wk >= 0 && wk < 12)
            weeks[11 - wk] += Number(n);
    const last4 = weeks.slice(8).reduce((a, b) => a + b, 0);
    const prev4 = weeks.slice(4, 8).reduce((a, b) => a + b, 0);
    const perWeek = Math.round((last4 / 4) * 10) / 10;
    const trend = last4 === 0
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
exports.RIPPLE_WEIGHTS = {
    direct: 1,
    intoDecision: 2,
    further: 0.5,
    decisive: 3,
    shaped: 2,
    informed: 1,
};
const LEVEL_WEIGHT = { 3: exports.RIPPLE_WEIGHTS.decisive, 2: exports.RIPPLE_WEIGHTS.shaped, 1: exports.RIPPLE_WEIGHTS.informed };
exports.LEVEL_NAME = { 3: 'decisive', 2: 'shaped', 1: 'informed' };
const reachesDecision = (e) => e.fromPhase === 'decision' || (e.fromRoles ?? []).includes('decision-rationale');
function ripples(mine, subjectId, edges, decisions) {
    const ids = new Set(mine.map((c) => c.id));
    const ring1 = new Map();
    const perCard = new Map();
    const at = (id) => {
        let v = perCard.get(id);
        if (!v)
            perCard.set(id, (v = { direct: new Set(), decisions: 0, weight: 0, how: null }));
        return v;
    };
    for (const e of edges) {
        if (!ids.has(e.toId) || e.fromUser === subjectId || ids.has(e.fromId) || e.fromId === e.toId)
            continue;
        at(e.toId).direct.add(e.fromId);
        if (!ring1.has(e.fromId) || reachesDecision(e))
            ring1.set(e.fromId, e);
    }
    const ring2 = new Set();
    for (const e of edges) {
        if (!ring1.has(e.toId) || ring1.has(e.fromId) || ids.has(e.fromId) || e.fromUser === subjectId)
            continue;
        ring2.add(e.fromId);
    }
    const levels = { 3: 0, 2: 0, 1: 0 };
    let reading = 0;
    const shaped = [];
    for (const d of decisions) {
        const p = (d.points ?? []).find((x) => x.id === d.pointId);
        if (!p)
            continue;
        const hits = [];
        const ai = d.influence?.status === 'done';
        if (ai) {
            for (const f of d.influence.influences ?? [])
                if (ids.has(f.cardId))
                    hits.push(f);
        }
        else {
            (p.positions ?? []).forEach((pos, i) => {
                for (const id of pos.cardIds ?? [])
                    if (ids.has(id))
                        hits.push({ cardId: id, level: d.position === i ? 3 : 2, how: null });
            });
            if (hits.length && d.influence?.status === 'pending')
                reading++;
        }
        if (!hits.length)
            continue;
        const best = hits.reduce((a, b) => (b.level > a.level ? b : a));
        levels[best.level]++;
        for (const h of hits) {
            const v = at(h.cardId);
            v.decisions++;
            v.weight += LEVEL_WEIGHT[h.level];
            if (h.how && !v.how)
                v.how = h.how;
        }
        shaped.push({ question: p.question ?? '', level: best.level, how: best.how, cardId: best.cardId, byAi: ai });
    }
    const W = exports.RIPPLE_WEIGHTS;
    const intoDecision = [...ring1.values()].filter(reachesDecision).length;
    const direct = ring1.size;
    const total = Math.round((direct - intoDecision) * W.direct +
        intoDecision * W.intoDecision +
        ring2.size * W.further +
        levels[3] * W.decisive +
        levels[2] * W.shaped +
        levels[1] * W.informed);
    const byId = new Map(mine.map((c) => [c.id, c]));
    const top = [...perCard.entries()]
        .map(([id, v]) => ({
        id,
        title: byId.get(id)?.title ?? null,
        space: byId.get(id)?.space ?? null,
        layerId: byId.get(id)?.layerId ?? null,
        cited: v.direct.size,
        decisions: v.decisions,
        how: v.how,
        score: v.direct.size * W.direct + v.weight,
    }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || b.id - a.id)
        .slice(0, 3)
        .map(({ score: _s, ...x }) => x);
    shaped.sort((a, b) => b.level - a.level);
    return {
        total,
        direct,
        intoDecision,
        further: ring2.size,
        decisions: {
            count: shaped.length,
            decisive: levels[3],
            shaped: levels[2],
            informed: levels[1],
            reading,
            list: shaped.slice(0, 4),
        },
        top,
        weights: W,
    };
}
//# sourceMappingURL=contribution.js.map