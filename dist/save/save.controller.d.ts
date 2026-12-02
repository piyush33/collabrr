import { CardInteractionsService } from '../homefeed/card-interactions.service';
export declare class SaveController {
    private readonly interactions;
    constructor(interactions: CardInteractionsService);
    add(username: string, cardId: number): Promise<{
        hasSaved: boolean;
        stats: import("../homefeed/card-interactions.service").CardStats;
    }>;
    state(username: string, cardId: number): Promise<{
        hasSaved: boolean;
    }>;
    remove(username: string, cardId: number): Promise<{
        hasSaved: boolean;
        stats: import("../homefeed/card-interactions.service").CardStats;
    }>;
}
