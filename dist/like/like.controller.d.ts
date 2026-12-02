import { CardInteractionsService } from '../homefeed/card-interactions.service';
export declare class LikeController {
    private readonly interactions;
    constructor(interactions: CardInteractionsService);
    add(username: string, cardId: number): Promise<{
        hasLiked: boolean;
        stats: import("../homefeed/card-interactions.service").CardStats;
    }>;
    state(username: string, cardId: number): Promise<{
        hasLiked: boolean;
    }>;
    remove(username: string, cardId: number): Promise<{
        hasLiked: boolean;
        stats: import("../homefeed/card-interactions.service").CardStats;
    }>;
}
