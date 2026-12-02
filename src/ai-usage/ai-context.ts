// src/ai-usage/ai-context.ts
//
// Who an AI call is for. Set once where AI work starts (a task, a job, a
// sweep) and read by the Gemini wrappers deep below, so every call is
// metered against the right org and feature without threading arguments
// through the prompt code.
import { AsyncLocalStorage } from 'async_hooks';

export type AiCtx = {
  orgId: number | null;
  username: string | null;
  /** e.g. "compose", "summary", "space-topic". */
  feature: string;
  layerId?: number | null;
  /** Billed to the org. Everything done for an org is; false only for our own work. */
  billable: boolean;
};

const store = new AsyncLocalStorage<AiCtx>();

/** Run `fn` (and everything it starts) as AI work for `ctx`. */
export const withAi = <T>(ctx: AiCtx, fn: () => T): T => store.run(ctx, fn);

export const aiCtx = (): AiCtx | undefined => store.getStore();

/** What gemini.ts reports after each call; filled in by AiUsageService. */
export type UsageReport = {
  model: string;
  tag: string;
  inputTokens: number;
  /** Text output, thinking included. */
  outputTokens: number;
  thinkingTokens: number;
  imageTokens: number;
  images: number;
  groundedSearches: number;
  ok: boolean;
};

type Hooks = {
  record: (ctx: AiCtx | undefined, r: UsageReport) => void;
  /** Throws when the org may not make AI calls right now (allowance used up). */
  guard: (ctx: AiCtx | undefined) => Promise<void>;
};
let hooks: Hooks | null = null;
export const setUsageHooks = (h: Hooks) => {
  hooks = h;
};

/** Called by gemini.ts before each request. */
export const beforeAiCall = async () => {
  await hooks?.guard(aiCtx());
};

/** Called by gemini.ts with the response's usageMetadata. Never throws. */
export const afterAiCall = (
  model: string,
  tag: string,
  json: any,
  extra: { ok: boolean; search?: boolean },
) => {
  try {
    const u = json?.usageMetadata ?? {};
    const details: { modality?: string; tokenCount?: number }[] =
      u.candidatesTokensDetails ?? [];
    const imageTokens = details
      .filter((d) => d.modality === 'IMAGE')
      .reduce((s, d) => s + (d.tokenCount ?? 0), 0);
    const candidates = Number(u.candidatesTokenCount ?? 0);
    const thinking = Number(u.thoughtsTokenCount ?? 0);
    const parts: any[] = json?.candidates?.[0]?.content?.parts ?? [];
    const grounded = !!json?.candidates?.[0]?.groundingMetadata;
    hooks?.record(aiCtx(), {
      model,
      tag,
      inputTokens: Number(u.promptTokenCount ?? 0),
      outputTokens: Math.max(0, candidates - imageTokens) + thinking,
      thinkingTokens: thinking,
      imageTokens,
      images: parts.filter((p) => p?.inlineData?.data).length,
      groundedSearches: extra.search && grounded ? 1 : 0,
      ok: extra.ok,
    });
  } catch {
    /* metering must never break an AI call */
  }
};
