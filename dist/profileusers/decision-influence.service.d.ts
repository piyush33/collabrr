import { DataSource } from 'typeorm';
import type { CardInfluence } from './decision-influence.entity';
export declare const INFLUENCE_PROMPT_VERSION = "v1";
export declare const CARD_DECISIONS = "cards";
export type DecisionRef = {
    layerId: number;
    pointId: string;
    position: number | null;
    reason: string;
    decidedBy: string;
    decidedAt: Date | string;
};
export type InfluenceRow = {
    layerId: number;
    pointId: string;
    signature: string;
    status: string;
    influences: CardInfluence[];
    updatedAt: Date;
};
export declare const decisionSignature: (d: DecisionRef) => string;
export declare class DecisionInfluenceService {
    private readonly db;
    private readonly log;
    private readonly running;
    constructor(db: DataSource);
    readings(orgId: number, decisions: DecisionRef[]): Promise<Map<string, InfluenceRow>>;
    private save;
    private fresh;
    cardReadings(orgId: number, layerIds: number[]): Promise<Map<number, InfluenceRow>>;
    private readCards;
    private askCards;
    private read;
    private ask;
}
