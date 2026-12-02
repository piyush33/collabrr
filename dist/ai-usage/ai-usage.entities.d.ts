export declare class AiUsageEvent {
    id: string;
    createdAt: Date;
    orgId: number | null;
    username: string | null;
    feature: string;
    layerId: number | null;
    model: string;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    imageTokens: number;
    images: number;
    groundedSearches: number;
    costMicros: string;
    priceKnown: boolean;
    billable: boolean;
    ok: boolean;
}
export declare class AiOrgPlan {
    orgId: number;
    markup: string;
    monthlyAllowanceUsd: string | null;
    hardCap: boolean;
    updatedAt: Date;
}
