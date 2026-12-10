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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SpaceTopicService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const gemini_1 = require("./ai/gemini");
const ai_context_1 = require("../ai-usage/ai-context");
const num = (v, d) => Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d;
const SWEEP_EVERY_MS = num(process.env.SPACE_TOPIC_SWEEP_MINUTES, 10) * 60_000;
const FIRST_SWEEP_MS = 30_000;
const TTL_SECONDS = num(process.env.SPACE_TOPIC_TTL_HOURS, 24) * 3600;
const PER_SWEEP = 8;
const ON_DEMAND = 24;
const CLAIM_SECONDS = 180;
const MAX_CARDS = 40;
const PUBLIC_CARD = `h.privacy IS NOT TRUE AND h.visibility = 'org'`;
const FINGERPRINT = `md5(string_agg(
  h.id::text || ':' || COALESCE(h.title, '') || ':' || COALESCE(h.description, '') || ':' || COALESCE(h.phase::text, ''),
  '|' ORDER BY h.id))`;
const TOPIC_SCHEMA = {
    type: 'OBJECT',
    properties: {
        topic: {
            type: 'STRING',
            description: 'The general topic of the whole space, 2-6 words, title case.',
        },
        tagline: {
            type: 'STRING',
            description: 'One crisp sentence (max ~18 words) framing what this space is about.',
        },
    },
    required: ['topic', 'tagline'],
};
const clip = (s, n) => {
    const t = typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '';
    return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const cleanTopic = (s) => {
    const t = clip(s, 120);
    return t && !/^untitled( space)?$/i.test(t) ? t : null;
};
let SpaceTopicService = class SpaceTopicService {
    constructor(db) {
        this.db = db;
        this.log = new common_1.Logger('SpaceTopic');
        this.sweeping = false;
    }
    onModuleInit() {
        if (process.env.SPACE_TOPICS === 'off')
            return;
        this.first = setTimeout(() => void this.sweep(), FIRST_SWEEP_MS);
        this.timer = setInterval(() => void this.sweep(), SWEEP_EVERY_MS);
        this.first.unref?.();
        this.timer.unref?.();
    }
    onModuleDestroy() {
        clearTimeout(this.first);
        clearInterval(this.timer);
    }
    async fingerprint(layerId) {
        const [row] = await this.db.query(`SELECT ${FINGERPRINT} AS sig FROM homefeed h
       WHERE h."layerId" = $1 AND ${PUBLIC_CARD}`, [layerId]);
        return row?.sig ?? null;
    }
    async ensureTopics(layerIds, waitMs = 8000) {
        const { apiKey, model } = (0, gemini_1.geminiConfig)();
        if (!apiKey || !layerIds.length || process.env.SPACE_TOPICS === 'off')
            return 0;
        const due = await this.db.query(`SELECT l.id, c.sig, l."organizationId" AS org FROM linked_card_layer l
       JOIN (
         SELECT h."layerId" AS id, ${FINGERPRINT} AS sig
         FROM homefeed h WHERE h."layerId" = ANY($1::int[]) AND ${PUBLIC_CARD}
         GROUP BY h."layerId"
       ) c ON c.id = l.id
       WHERE l.topic IS NULL
         AND (l."topicClaimAt" IS NULL OR l."topicClaimAt" < now() - make_interval(secs => $2))
       LIMIT $3`, [layerIds, CLAIM_SECONDS, ON_DEMAND]);
        if (!due.length)
            return 0;
        let left = due.length;
        const all = Promise.allSettled(due.map((s) => (0, ai_context_1.withAi)({ orgId: s.org, username: null, feature: 'space-topic', layerId: s.id, billable: true }, () => this.refresh(s.id, s.sig, apiKey, model))
            .catch((e) => this.log.warn(`space ${s.id}: ${e.message}`))
            .finally(() => left--)));
        let timer;
        await Promise.race([all, new Promise((r) => (timer = setTimeout(r, waitMs)))]);
        clearTimeout(timer);
        return left;
    }
    async sweep() {
        if (this.sweeping)
            return;
        this.sweeping = true;
        try {
            await this.fromSummaries();
            const { apiKey, model } = (0, gemini_1.geminiConfig)();
            if (!apiKey)
                return;
            const due = await this.db.query(`SELECT l.id, c.sig, l."organizationId" AS org FROM linked_card_layer l
         JOIN (
           SELECT h."layerId" AS id, ${FINGERPRINT} AS sig
           FROM homefeed h WHERE h."layerId" IS NOT NULL AND ${PUBLIC_CARD}
           GROUP BY h."layerId"
         ) c ON c.id = l.id
         WHERE l."topicSource" IS DISTINCT FROM 'summary'
           AND (l.topic IS NULL OR (
             l."topicSig" IS DISTINCT FROM c.sig
             AND (l."topicAt" IS NULL OR l."topicAt" < now() - make_interval(secs => $1))))
           AND (l."topicClaimAt" IS NULL OR l."topicClaimAt" < now() - make_interval(secs => $2))
         ORDER BY l.topic IS NOT NULL, l."topicAt" ASC NULLS FIRST
         LIMIT $3`, [TTL_SECONDS, CLAIM_SECONDS, PER_SWEEP]);
            for (const s of due) {
                try {
                    await (0, ai_context_1.withAi)({
                        orgId: s.org,
                        username: null,
                        feature: 'space-topic',
                        layerId: s.id,
                        billable: true,
                    }, () => this.refresh(s.id, s.sig, apiKey, model));
                }
                catch (e) {
                    this.log.warn(`space ${s.id}: ${e.message}`);
                }
            }
        }
        catch (e) {
            this.log.error(`sweep failed: ${e.message}`);
        }
        finally {
            this.sweeping = false;
        }
    }
    async fromSummaries() {
        await this.db.query(`UPDATE linked_card_layer l
       SET topic = s.topic, tagline = s.tagline, "topicSource" = 'summary',
           "topicSig" = NULL, "topicAt" = now()
       FROM (
         SELECT DISTINCT ON (ls."layerId") ls."layerId" AS id,
           left(btrim(ls.summary->>'topic'), 120) AS topic,
           NULLIF(left(btrim(COALESCE(ls.summary->>'tagline', '')), 240), '') AS tagline
         FROM layer_summary ls
         WHERE btrim(COALESCE(ls.summary->>'topic', '')) <> ''
           AND lower(btrim(ls.summary->>'topic')) NOT IN ('untitled', 'untitled space')
         ORDER BY ls."layerId", ls."updatedAt" DESC
       ) s
       WHERE l.id = s.id
         AND (l.topic IS DISTINCT FROM s.topic
           OR l.tagline IS DISTINCT FROM s.tagline
           OR l."topicSource" IS DISTINCT FROM 'summary')`);
    }
    async refresh(layerId, sig, apiKey, model) {
        const claimed = await this.db.query(`UPDATE linked_card_layer SET "topicClaimAt" = now()
       WHERE id = $1 AND ("topicClaimAt" IS NULL OR "topicClaimAt" < now() - make_interval(secs => $2))
       RETURNING id`, [layerId, CLAIM_SECONDS]);
        const ok = Array.isArray(claimed[0]) ? claimed[0].length : claimed.length;
        if (!ok)
            return;
        try {
            const cards = await this.db.query(`(SELECT h.id, h.title, h.description, h.text, h.phase::text AS phase, h.category
            FROM homefeed h WHERE h."layerId" = $1 AND ${PUBLIC_CARD} ORDER BY h.id ASC LIMIT 5)
         UNION
         (SELECT h.id, h.title, h.description, h.text, h.phase::text AS phase, h.category
            FROM homefeed h WHERE h."layerId" = $1 AND ${PUBLIC_CARD} ORDER BY h.id DESC LIMIT $2)
         ORDER BY id`, [layerId, MAX_CARDS - 5]);
            if (!cards.length)
                return;
            const lines = cards
                .map((c) => `- [${c.phase ?? 'no phase'}] ${clip(c.title, 140) || '(untitled)'}` +
                (c.description ? ` — ${clip(c.description, 200)}` : '') +
                (c.text ? `\n  ${clip(c.text, 260)}` : ''))
                .join('\n');
            const category = cards.find((c) => c.category)?.category;
            const out = await (0, gemini_1.geminiJson)({
                apiKey,
                model,
                tag: 'space-topic',
                schema: TOPIC_SCHEMA,
                temperature: 0.2,
                thinkingBudget: 0,
                prompt: `You name collaborative workspaces ("spaces") so people browsing can tell at a glance what each one is about.${category ? ` The space is in the "${category}" category.` : ''}
Name the subject the cards are working on, not the process (avoid words like "Discussion", "Brainstorm", "Notes"). Use the cards' own terms.

Cards (${cards.length}${cards.length >= MAX_CARDS ? ', first and newest' : ''}):
${lines}`,
            });
            const topic = cleanTopic(out.topic);
            if (!topic)
                return;
            await this.db.query(`UPDATE linked_card_layer
         SET topic = $2, tagline = $3, "topicSource" = 'auto', "topicSig" = $4, "topicAt" = now()
         WHERE id = $1 AND "topicSource" IS DISTINCT FROM 'summary'`, [layerId, topic, clip(out.tagline, 240) || null, sig]);
        }
        finally {
            await this.db.query(`UPDATE linked_card_layer SET "topicClaimAt" = NULL WHERE id = $1`, [layerId]);
        }
    }
};
exports.SpaceTopicService = SpaceTopicService;
exports.SpaceTopicService = SpaceTopicService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectDataSource)()),
    __metadata("design:paramtypes", [typeorm_2.DataSource])
], SpaceTopicService);
//# sourceMappingURL=space-topic.service.js.map