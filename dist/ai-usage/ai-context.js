"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.afterAiCall = exports.beforeAiCall = exports.setUsageHooks = exports.aiCtx = exports.withAi = void 0;
const async_hooks_1 = require("async_hooks");
const store = new async_hooks_1.AsyncLocalStorage();
const withAi = (ctx, fn) => store.run(ctx, fn);
exports.withAi = withAi;
const aiCtx = () => store.getStore();
exports.aiCtx = aiCtx;
let hooks = null;
const setUsageHooks = (h) => {
    hooks = h;
};
exports.setUsageHooks = setUsageHooks;
const beforeAiCall = async () => {
    await hooks?.guard((0, exports.aiCtx)());
};
exports.beforeAiCall = beforeAiCall;
const afterAiCall = (model, tag, json, extra) => {
    try {
        const u = json?.usageMetadata ?? {};
        const details = u.candidatesTokensDetails ?? [];
        const imageTokens = details
            .filter((d) => d.modality === 'IMAGE')
            .reduce((s, d) => s + (d.tokenCount ?? 0), 0);
        const candidates = Number(u.candidatesTokenCount ?? 0);
        const thinking = Number(u.thoughtsTokenCount ?? 0);
        const parts = json?.candidates?.[0]?.content?.parts ?? [];
        const grounded = !!json?.candidates?.[0]?.groundingMetadata;
        hooks?.record((0, exports.aiCtx)(), {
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
    }
    catch {
    }
};
exports.afterAiCall = afterAiCall;
//# sourceMappingURL=ai-context.js.map