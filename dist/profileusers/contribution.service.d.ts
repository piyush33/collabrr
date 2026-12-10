import { DataSource } from 'typeorm';
import { persona, ripples, velocity } from './contribution';
import { DecisionInfluenceService } from './decision-influence.service';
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
    constructor(db: DataSource, influence: DecisionInfluenceService);
    forProfile(orgId: number, viewer: string, subject: string): Promise<Contribution>;
    private cardSignature;
    private decisionSignature;
    private visibleCitations;
    private decisions;
    private activity;
}
export {};
