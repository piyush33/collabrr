export type AiCtx = {
    orgId: number | null;
    username: string | null;
    feature: string;
    layerId?: number | null;
    billable: boolean;
};
export declare const withAi: <T>(ctx: AiCtx, fn: () => T) => T;
export declare const aiCtx: () => AiCtx | undefined;
export type UsageReport = {
    model: string;
    tag: string;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    imageTokens: number;
    images: number;
    groundedSearches: number;
    ok: boolean;
};
type Hooks = {
    record: (ctx: AiCtx | undefined, r: UsageReport) => void;
    guard: (ctx: AiCtx | undefined) => Promise<void>;
};
export declare const setUsageHooks: (h: Hooks) => void;
export declare const beforeAiCall: () => Promise<void>;
export declare const afterAiCall: (model: string, tag: string, json: any, extra: {
    ok: boolean;
    search?: boolean;
}) => void;
export {};
