import { DataSource } from 'typeorm';
import { persona, ripples, velocity } from './contribution';
import { DecisionInfluenceService } from './decision-influence.service';
export type CardPersona = Pick<ReturnType<typeof persona>, 'id' | 'name' | 'secondary' | 'shape'>;
type Contribution = {
    persona: ReturnType<typeof persona>;
    velocity: ReturnType<typeof velocity>;
    ripples: ReturnType<typeof ripples>;
};
export declare class ContributionService {
    private readonly db;
    private readonly influence;
    private readonly edgeCache;
    private readonly profileCache;
    private readonly personaCache;
    private readonly orgCache;
    constructor(db: DataSource, influence: DecisionInfluenceService);
    forProfile(orgId: number, viewer: string, subject: string): Promise<Contribution>;
    personas(orgId: number, viewer: string, usernames: string[]): Promise<Record<string, CardPersona>>;
    private cardSignature;
    private decisionSignature;
    private orgStanding;
    private allCitations;
    private visibleCitations;
    private decisions;
    private activity;
}
export {};
