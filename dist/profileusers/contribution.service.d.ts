import { DataSource } from 'typeorm';
export declare class ContributionService {
    private readonly db;
    constructor(db: DataSource);
    forProfile(orgId: number, viewer: string, subject: string): Promise<{
        persona: {
            id: import("./contribution").PersonaId;
            name: string;
            blurb: string;
            secondary: {
                id: import("./contribution").PersonaId;
                name: string;
            };
            shape: {
                id: import("./contribution").PersonaId;
                name: string;
                share: number;
            }[];
            range: {
                roles: number;
                rolesTotal: number;
                phases: number;
                phasesTotal: number;
            };
            typedCards: number;
            minCards: number;
        };
        velocity: {
            perWeek: number;
            trend: string;
            weeks: number[];
            last4: number;
            total12: number;
        };
        ripples: {
            total: number;
            direct: number;
            intoDecision: number;
            further: number;
            decisions: {
                chosen: number;
                weighed: number;
                shaped: {
                    question: string;
                    chosen: boolean;
                }[];
            };
            top: {
                id: number;
                title: string;
                space: string;
                layerId: number;
                cited: number;
                decisions: number;
            }[];
            weights: {
                direct: number;
                intoDecision: number;
                further: number;
                decisionChosen: number;
                decisionWeighed: number;
            };
        };
    }>;
    private citations;
    private decisions;
    private activity;
}
