"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var DecisionInfluenceService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.DecisionInfluenceService = exports.decisionSignature = exports.CARD_DECISIONS = exports.INFLUENCE_PROMPT_VERSION = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
const crypto_1 = require("crypto");
const ai_context_1 = require("../ai-usage/ai-context");
const gemini_1 = require("../homefeed/ai/gemini");
const think_prompts_1 = require("../homefeed/think/think-prompts");
const blocks_1 = require("../homefeed/blocks");
exports.INFLUENCE_PROMPT_VERSION = 'v1';
exports.CARD_DECISIONS = 'cards';
const CARD_PROMPT_VERSION = 'c1';
const MAX_DECISION_CARDS = 40;
const STALE_MS = 3 * 60_000;
const RETRY_MS = 30 * 60_000;
const PER_REQUEST = 4;
const MAX_CARDS = 150;
const decisionSignature = (d) => (0, crypto_1.createHash)('sha256')
    .update(`${exports.INFLUENCE_PROMPT_VERSION}|${d.position ?? 'defer'}|${d.reason}|${new Date(d.decidedAt).toISOString()}`)
    .digest('hex')
    .slice(0, 32);
exports.decisionSignature = decisionSignature;
let DecisionInfluenceService = DecisionInfluenceService_1 = class DecisionInfluenceService {
    constructor(db) {
        this.db = db;
        this.log = new common_1.Logger(DecisionInfluenceService_1.name);
        this.running = new Set();
    }
    async readings(orgId, decisions) {
        const out = new Map();
        if (!decisions.length)
            return out;
        const rows = await this.db.query(`SELECT "layerId", "pointId", signature, status, influences, "updatedAt"
       FROM decision_influence WHERE "layerId" = ANY($1::int[]) AND "pointId" <> $2`, [[...new Set(decisions.map((d) => d.layerId))], exports.CARD_DECISIONS]);
        const have = new Map(rows.map((r) => [`${r.layerId}:${r.pointId}`, r]));
        const todo = [];
        for (const d of decisions) {
            const key = `${d.layerId}:${d.pointId}`;
            const sig = (0, exports.decisionSignature)(d);
            const r = have.get(key);
            if (this.fresh(r, sig)) {
                out.set(key, r);
                continue;
            }
            if ((0, gemini_1.geminiConfig)().apiKey && !this.running.has(key))
                todo.push(d);
            out.set(key, { layerId: d.layerId, pointId: d.pointId, signature: sig, status: 'pending', influences: [], updatedAt: new Date() });
        }
        for (const d of todo.slice(0, PER_REQUEST))
            void this.read(orgId, d);
        return out;
    }
    save(layerId, pointId, signature, status, influences = []) {
        return this.db.query(`INSERT INTO decision_influence ("layerId", "pointId", signature, status, influences, "updatedAt")
       VALUES ($1, $2, $3, $4, $5::jsonb, now())
       ON CONFLICT ("layerId", "pointId") DO UPDATE
         SET signature = EXCLUDED.signature, status = EXCLUDED.status,
             influences = EXCLUDED.influences, "updatedAt" = now()`, [layerId, pointId, signature, status, JSON.stringify(influences)]);
    }
    fresh(r, sig) {
        if (!r || r.signature !== sig)
            return false;
        const age = Date.now() - new Date(r.updatedAt).getTime();
        return !((r.status === 'pending' && age > STALE_MS) || (r.status === 'error' && age > RETRY_MS));
    }
    async cardReadings(orgId, layerIds) {
        const out = new Map();
        if (!layerIds.length)
            return out;
        const dec = await this.db.query(`SELECT h.id, h."layerId", COALESCE(h."editedAt", h."createdAt"::timestamptz) AS at
       FROM homefeed h
       WHERE h."layerId" = ANY($1::int[])
         AND (h.phase::text = 'decision' OR 'decision-rationale' = ANY(h."roleTypes"::text[]))`, [layerIds]);
        const bySpace = new Map();
        for (const d of dec) {
            const l = Number(d.layerId);
            bySpace.set(l, [...(bySpace.get(l) ?? []), `${d.id}:${new Date(d.at).getTime()}`]);
        }
        if (!bySpace.size)
            return out;
        const rows = await this.db.query(`SELECT "layerId", "pointId", signature, status, influences, "updatedAt"
       FROM decision_influence WHERE "layerId" = ANY($1::int[]) AND "pointId" = $2`, [[...bySpace.keys()], exports.CARD_DECISIONS]);
        const have = new Map(rows.map((r) => [Number(r.layerId), r]));
        const todo = [];
        for (const [layerId, parts] of bySpace) {
            const sig = (0, crypto_1.createHash)('sha256')
                .update(`${CARD_PROMPT_VERSION}|${parts.sort().join(',')}`)
                .digest('hex')
                .slice(0, 32);
            const r = have.get(layerId);
            if (this.fresh(r, sig)) {
                out.set(layerId, r);
                continue;
            }
            const key = `${layerId}:${exports.CARD_DECISIONS}`;
            if ((0, gemini_1.geminiConfig)().apiKey && !this.running.has(key))
                todo.push({ layerId, sig });
            out.set(layerId, { layerId, pointId: exports.CARD_DECISIONS, signature: sig, status: 'pending', influences: [], updatedAt: new Date() });
        }
        for (const t of todo.slice(0, PER_REQUEST))
            void this.readCards(orgId, t.layerId, t.sig);
        return out;
    }
    async readCards(orgId, layerId, signature) {
        const key = `${layerId}:${exports.CARD_DECISIONS}`;
        this.running.add(key);
        try {
            await this.save(layerId, exports.CARD_DECISIONS, signature, 'pending');
            await (0, ai_context_1.withAi)({ orgId, username: null, feature: 'decision-influence', layerId, billable: true }, async () => {
                await this.save(layerId, exports.CARD_DECISIONS, signature, 'done', await this.askCards(layerId));
            });
        }
        catch (e) {
            this.log.warn(`card decisions ${key}: ${e?.message ?? e}`);
            await this.save(layerId, exports.CARD_DECISIONS, signature, 'error').catch(() => undefined);
        }
        finally {
            this.running.delete(key);
        }
    }
    async askCards(layerId) {
        const rows = await this.db.query(`SELECT h.id, h.title, h.description, h.text, h.blocks, h.username, h.phase::text AS phase,
              h."roleTypes"::text[] AS "roleTypes"
       FROM homefeed h WHERE h."layerId" = $1 ORDER BY h."createdAt" ASC`, [layerId]);
        const isDecision = (r) => r.phase === 'decision' || (r.roleTypes ?? []).includes('decision-rationale');
        const toIn = (r) => ({
            id: r.id,
            title: r.title ?? '',
            description: r.description ?? '',
            text: [r.text, (0, blocks_1.blocksText)(r.blocks)].filter(Boolean).join(' '),
            username: r.username ?? '',
            phase: r.phase ?? undefined,
            roleTypes: r.roleTypes ?? [],
        });
        const decisions = rows.filter(isDecision).slice(-MAX_DECISION_CARDS).map(toIn);
        if (!decisions.length)
            return [];
        const decIds = new Set(decisions.map((c) => c.id));
        const cards = [...decisions, ...rows.filter((r) => !decIds.has(r.id)).map(toIn)].slice(0, MAX_CARDS);
        const prompt = `A team discusses in linked cards (each card has an @id, a phase and a type such as claim, counter-claim, evidence, risk, mitigation, question). Some cards record decisions: they are in the Decision phase or are Decision Rationale cards. Judge all of them together, on their merit.

The decision cards:
${(0, think_prompts_1.cardLines)(decisions)}

All the space's cards (the decision cards included):
${(0, think_prompts_1.cardLines)(cards)}

1. Work out the decisions these cards record. Several cards may record one decision (e.g. the choice and its rationale); group them. Keep only real decisions: a choice that was made and settles something. Leave out cards that only propose, ask or discuss without settling anything.
2. For each decision, say which cards really shaped it and how. Credit thinking, not just agreement: a counter-claim that changed the question, a risk the decision had to answer, evidence that was weighed, or a question that reframed the options can shape a decision even if its side lost. A decision card can shape a later decision, but not its own.
Levels: 3 = decisive (the decision or its reasoning rests on it, or it changed the outcome); 2 = shaped the debate (changed the framing, or raised something the decision had to weigh or answer); 1 = informed it (relevant and considered, but did not move it).
Leave out cards that did not matter. At most 10 decisions and 10 cards per decision. "decision" is the decision in under 90 characters. "how" is one plain sentence under 140 characters about what that card contributed, without people's names and without quoting other cards.`;
        const { apiKey, model } = (0, gemini_1.geminiConfig)();
        const r = await (0, gemini_1.geminiJson)({
            apiKey: apiKey,
            model,
            prompt,
            temperature: 0.2,
            thinkingBudget: 1024,
            tag: 'decision-influence-cards',
            schema: {
                type: 'object',
                properties: {
                    decisions: {
                        type: 'array',
                        items: {
                            type: 'object',
                            properties: {
                                decision: { type: 'string' },
                                decisionCardIds: { type: 'array', items: { type: 'integer' } },
                                influences: {
                                    type: 'array',
                                    items: {
                                        type: 'object',
                                        properties: { cardId: { type: 'integer' }, level: { type: 'integer' }, how: { type: 'string' } },
                                        required: ['cardId', 'level', 'how'],
                                    },
                                },
                            },
                            required: ['decision', 'decisionCardIds', 'influences'],
                        },
                    },
                },
                required: ['decisions'],
            },
        });
        const ids = new Set(cards.map((c) => c.id));
        const out = [];
        for (const d of (r?.decisions ?? []).slice(0, 10)) {
            const own = [...new Set((d.decisionCardIds ?? []).map(Number).filter((x) => decIds.has(x)))];
            if (!own.length)
                continue;
            const seen = new Set(own);
            for (const f of (d.influences ?? []).slice(0, 10)) {
                const id = Number(f.cardId);
                if (!ids.has(id) || seen.has(id))
                    continue;
                seen.add(id);
                out.push({
                    cardId: id,
                    level: Math.min(3, Math.max(1, Math.round(Number(f.level) || 1))),
                    how: (0, think_prompts_1.clip)(f.how, 160),
                    decision: (0, think_prompts_1.clip)(d.decision, 120),
                    decisionIds: own,
                });
            }
        }
        return out;
    }
    async read(orgId, d) {
        const key = `${d.layerId}:${d.pointId}`;
        this.running.add(key);
        const signature = (0, exports.decisionSignature)(d);
        const save = (status, influences = []) => this.save(d.layerId, d.pointId, signature, status, influences);
        try {
            await save('pending');
            await (0, ai_context_1.withAi)({ orgId, username: d.decidedBy, feature: 'decision-influence', layerId: d.layerId, billable: true }, async () => {
                const influences = await this.ask(d);
                await save('done', influences);
            });
        }
        catch (e) {
            this.log.warn(`influence ${key}: ${e?.message ?? e}`);
            await save('error').catch(() => undefined);
        }
        finally {
            this.running.delete(key);
        }
    }
    async ask(d) {
        const [reading] = await this.db.query(`SELECT points FROM converge_reading WHERE "layerId" = $1`, [d.layerId]);
        const point = (reading?.points ?? []).find((p) => p.id === d.pointId);
        if (!point)
            return [];
        const positions = point.positions ?? [];
        const cited = new Set(positions.flatMap((p) => p.cardIds ?? []));
        const rows = await this.db.query(`SELECT h.id, h.title, h.description, h.text, h.blocks, h.username, h.phase::text AS phase,
              h."roleTypes"::text[] AS "roleTypes"
       FROM homefeed h WHERE h."layerId" = $1 ORDER BY h."createdAt" ASC`, [d.layerId]);
        const ordered = [...rows.filter((r) => cited.has(r.id)), ...rows.filter((r) => !cited.has(r.id))].slice(0, MAX_CARDS);
        const cards = ordered.map((r) => ({
            id: r.id,
            title: r.title ?? '',
            description: r.description ?? '',
            text: [r.text, (0, blocks_1.blocksText)(r.blocks)].filter(Boolean).join(' '),
            username: r.username ?? '',
            phase: r.phase ?? undefined,
            roleTypes: r.roleTypes ?? [],
        }));
        if (!cards.length)
            return [];
        const call = d.position === null
            ? 'Deferred: none of the positions was chosen for now.'
            : `Chose position ${d.position + 1}: ${(0, think_prompts_1.clip)(positions[d.position]?.stance, 200)}`;
        const prompt = `A team discussed a question in linked cards (each card has an @id, a phase and a type such as claim, counter-claim, evidence, risk, mitigation, question) and then someone accountable made the call.

Question: ${(0, think_prompts_1.clip)(point.question, 300)}
Positions:
${positions.map((p, i) => `${i + 1}. ${(0, think_prompts_1.clip)(p.stance, 200)}${p.summary ? ` - ${(0, think_prompts_1.clip)(p.summary, 300)}` : ''}${p.cardIds?.length ? ` (cards ${p.cardIds.map((x) => `@${x}`).join(', ')})` : ''}`).join('\n')}
The call: ${call}
Reason given: ${(0, think_prompts_1.clip)(d.reason, 500)}

The space's cards:
${(0, think_prompts_1.cardLines)(cards)}

Say which cards really shaped this decision and how. Credit thinking, not just agreement: a counter-claim that changed the question, a risk the call had to answer, evidence that was weighed, or a question that reframed the options can shape a decision even if its side lost.
Levels: 3 = decisive (the call or its reason rests on it, or it changed the outcome); 2 = shaped the debate (changed the framing, or raised something the call had to weigh or answer); 1 = informed it (relevant and considered, but did not move it).
Leave out cards that did not matter. At most 12 cards. For each, "how" is one plain sentence under 140 characters about what this card contributed, without people's names and without quoting other cards.`;
        const { apiKey, model } = (0, gemini_1.geminiConfig)();
        const r = await (0, gemini_1.geminiJson)({
            apiKey: apiKey,
            model,
            prompt,
            temperature: 0.2,
            thinkingBudget: 512,
            tag: 'decision-influence',
            schema: {
                type: 'object',
                properties: {
                    cards: {
                        type: 'array',
                        items: {
                            type: 'object',
                            properties: {
                                cardId: { type: 'integer' },
                                level: { type: 'integer' },
                                how: { type: 'string' },
                            },
                            required: ['cardId', 'level', 'how'],
                        },
                    },
                },
                required: ['cards'],
            },
        });
        const ids = new Set(cards.map((c) => c.id));
        const seen = new Set();
        return (r?.cards ?? [])
            .filter((c) => ids.has(Number(c.cardId)) && !seen.has(Number(c.cardId)) && seen.add(Number(c.cardId)))
            .map((c) => ({
            cardId: Number(c.cardId),
            level: Math.min(3, Math.max(1, Math.round(Number(c.level) || 1))),
            how: (0, think_prompts_1.clip)(c.how, 160),
        }))
            .slice(0, 12);
    }
};
exports.DecisionInfluenceService = DecisionInfluenceService;
exports.DecisionInfluenceService = DecisionInfluenceService = DecisionInfluenceService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource])
], DecisionInfluenceService);
//# sourceMappingURL=decision-influence.service.js.map