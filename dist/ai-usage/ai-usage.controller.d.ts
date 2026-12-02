import { AiUsageService, type Plan } from './ai-usage.service';
export declare class AiUsageController {
    private readonly usage;
    constructor(usage: AiUsageService);
    private username;
    org(orgId: number, month: string, req: any): Promise<{
        month: string;
        currency: string;
        plan: {
            monthlyAllowanceUsd: number;
            hardCap: boolean;
        };
        totals: {
            calls: number;
            tokens: number;
            images: number;
            billedUsd: number;
        };
        allowance: {
            usedUsd: number;
            remainingUsd: number;
            pct: number;
            overageUsd: number;
        };
        byFeature: any;
        byMember: any;
        byDay: any;
    }>;
    platform(month: string, req: any): Promise<{
        month: string;
        currency: string;
        costUsd: number;
        billedUsd: number;
        orgs: any;
    }>;
    setPlan(orgId: number, body: Partial<Plan>, req: any): Promise<{
        markup: number;
        monthlyAllowanceUsd: number | null;
        hardCap: boolean;
        orgId: number;
    }>;
}
