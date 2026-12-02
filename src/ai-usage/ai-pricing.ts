// src/ai-usage/ai-pricing.ts
//
// What each Gemini call costs us, in micro-dollars (1e-6 USD), from list
// prices per 1M tokens. Prices can change on a date (Google doubled the 3.x
// Flash rates from 2027-01-01), so each model has dated steps. Override or
// add models via AI_PRICES_JSON without a code change, e.g.
//   {"gemini-3.7-flash":{"input":0.75,"output":3.75}}
//
// Source: ai.google.dev/gemini-api/docs/pricing (paid tier, standard), read
// 2026-12-02. Models marked `estimated` weren't listed there; their rates are
// assumptions to check against the Google Cloud bill.
import type { UsageReport } from './ai-context';

export type ModelPrice = {
  /** USD per 1M input tokens. */
  input: number;
  /** USD per 1M text output tokens (thinking included). */
  output: number;
  /** USD per 1M image output tokens. */
  imageOutput?: number;
  /** USD per grounded (Google Search) prompt, at list price (free tiers ignored). */
  searchPerPrompt?: number;
  /** Not on Google's price list: an assumption. */
  estimated?: boolean;
};
/** A price, and from when it applies (ISO date, UTC). */
type Step = ModelPrice & { from?: string };

const G3_SEARCH = 0.014; // $14 per 1,000 after 5,000 free a month
const G25_SEARCH = 0.035; // $35 per 1,000 after 1,500 free a day
const flash3x = (estimated = false): Step[] => [
  { input: 0.75, output: 3.75, searchPerPrompt: G3_SEARCH, estimated },
  {
    from: '2027-01-01',
    input: 1.5,
    output: 7.5,
    searchPerPrompt: G3_SEARCH,
    estimated,
  },
];

const BUILT_IN: Record<string, Step[]> = {
  'gemini-3.8-flash': flash3x(),
  'gemini-3.7-flash': flash3x(true), // not listed; assumed same as 3.6 and 3.8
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
  // No longer listed; the long-standing list price.
  'gemini-2.5-flash': [
    { input: 0.3, output: 2.5, searchPerPrompt: G25_SEARCH, estimated: true },
  ],
};
const FALLBACK: ModelPrice = { input: 1.5, output: 7.5, estimated: true };

function table(): Record<string, Step[]> {
  try {
    const extra = JSON.parse(process.env.AI_PRICES_JSON || '{}') as Record<
      string,
      ModelPrice | Step[]
    >;
    const t = { ...BUILT_IN };
    for (const [k, v] of Object.entries(extra))
      t[k] = Array.isArray(v) ? v : [v];
    return t;
  } catch {
    return BUILT_IN;
  }
}

/** The price of a model at a time: exact id, else the longest known prefix. */
export function priceFor(
  model: string,
  at = new Date(),
): { price: ModelPrice; known: boolean } {
  const t = table();
  const key = t[model]
    ? model
    : Object.keys(t)
        .filter((k) => model.startsWith(k))
        .sort((a, b) => b.length - a.length)[0];
  if (!key) return { price: FALLBACK, known: false };
  const day = at.toISOString().slice(0, 10);
  const step =
    t[key].filter((s) => !s.from || s.from <= day).pop() ?? t[key][0];
  return { price: step, known: !step.estimated };
}

/** Our cost of one call, in micro-dollars. `known` is false for estimates. */
export function costMicros(
  r: UsageReport,
  at = new Date(),
): { micros: number; known: boolean } {
  const { price, known } = priceFor(r.model, at);
  const usd =
    (r.inputTokens * price.input +
      r.outputTokens * price.output +
      r.imageTokens * (price.imageOutput ?? price.output)) /
      1e6 +
    r.groundedSearches * (price.searchPerPrompt ?? 0);
  return { micros: Math.round(usd * 1e6), known };
}
