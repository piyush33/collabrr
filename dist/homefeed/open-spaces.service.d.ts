import { DataSource } from 'typeorm';
export type OpenSpace = {
    layerId: number;
    cardId: number;
    topic: string | null;
    phase: string | null;
    cards: number;
    people: number;
    yours: number;
    lastActivity: string;
};
export declare class OpenSpacesService {
    private readonly db;
    constructor(db: DataSource);
    forUser(orgId: number, username: string): Promise<OpenSpace[]>;
}
