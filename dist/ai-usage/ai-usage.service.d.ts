import { OnModuleInit } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { AiOrgPlan, AiUsageEvent } from './ai-usage.entities';
export type Plan = {
    markup: number;
    monthlyAllowanceUsd: number | null;
    hardCap: boolean;
};
export declare const DEFAULT_PLAN: () => Plan;
export declare function monthRange(month?: string): {
    month: string;
    from: Date;
    to: Date;
};
export declare class AiUsageService implements OnModuleInit {
    private readonly events;
    private readonly plans;
    private readonly db;
    private readonly log;
    private spent;
    constructor(events: Repository<AiUsageEvent>, plans: Repository<AiOrgPlan>, db: DataSource);
    onModuleInit(): void;
    private record;
    plan(orgId: number): Promise<Plan>;
    private spentThisMonth;
    private guard;
    private role;
    isPlatformAdmin(username: string): boolean;
    orgReport(orgId: number, username: string, monthIn?: string): Promise<{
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
    platformReport(username: string, monthIn?: string): Promise<{
        month: string;
        currency: string;
        costUsd: number;
        billedUsd: number;
        orgs: any;
    }>;
    setPlan(username: string, orgId: number, body: Partial<Plan>): Promise<{
        markup: number;
        monthlyAllowanceUsd: number | null;
        hardCap: boolean;
        orgId: number;
    }>;
}
