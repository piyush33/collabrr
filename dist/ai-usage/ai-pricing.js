"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.priceFor = priceFor;
exports.costMicros = costMicros;
const G3_SEARCH = 0.014;
const G25_SEARCH = 0.035;
const flash3x = (estimated = false) => [
    { input: 0.75, output: 3.75, searchPerPrompt: G3_SEARCH, estimated },
    {
        from: '2027-01-01',
        input: 1.5,
        output: 7.5,
        searchPerPrompt: G3_SEARCH,
        estimated,
    },
];
const BUILT_IN = {
    'gemini-3.8-flash': flash3x(),
    'gemini-3.7-flash': flash3x(true),
    'gemini-3.6-flash': flash3x(),
    'gemini-3.5-flash-lite': [
        { input: 0.3, output: 2.5, searchPerPrompt: G3_SEARCH },
    ],
    'gemini-3.1-flash-lite': [
        { input: 0.25, output: 1.5, searchPerPrompt: G3_SEARCH },
    ],
    'gemini-3-flash-preview': [
        { input: 0.5, output: 3, searchPerPrompt: G3_SEARCH },
    ],
    'gemini-3.1-flash-image': [{ input: 0.5, output: 3, imageOutput: 60 }],
    'gemini-2.5-flash-lite': [
        { input: 0.1, output: 0.4, searchPerPrompt: G25_SEARCH },
    ],
    'gemini-2.5-flash-image': [{ input: 0.3, output: 2.5, imageOutput: 30 }],
    'gemini-2.5-flash': [
        { input: 0.3, output: 2.5, searchPerPrompt: G25_SEARCH, estimated: true },
    ],
};
const FALLBACK = { input: 1.5, output: 7.5, estimated: true };
function table() {
    try {
        const extra = JSON.parse(process.env.AI_PRICES_JSON || '{}');
        const t = { ...BUILT_IN };
        for (const [k, v] of Object.entries(extra))
            t[k] = Array.isArray(v) ? v : [v];
        return t;
    }
    catch {
        return BUILT_IN;
    }
}
function priceFor(model, at = new Date()) {
    const t = table();
    const key = t[model]
        ? model
        : Object.keys(t)
            .filter((k) => model.startsWith(k))
            .sort((a, b) => b.length - a.length)[0];
    if (!key)
        return { price: FALLBACK, known: false };
    const day = at.toISOString().slice(0, 10);
    const step = t[key].filter((s) => !s.from || s.from <= day).pop() ?? t[key][0];
    return { price: step, known: !step.estimated };
}
function costMicros(r, at = new Date()) {
    const { price, known } = priceFor(r.model, at);
    const usd = (r.inputTokens * price.input +
        r.outputTokens * price.output +
        r.imageTokens * (price.imageOutput ?? price.output)) /
        1e6 +
        r.groundedSearches * (price.searchPerPrompt ?? 0);
    return { micros: Math.round(usd * 1e6), known };
}
//# sourceMappingURL=ai-pricing.js.map