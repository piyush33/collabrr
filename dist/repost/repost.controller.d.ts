import { CardInteractionsService } from '../homefeed/card-interactions.service';
export declare class RepostController {
    private readonly interactions;
    constructor(interactions: CardInteractionsService);
    add(username: string, cardId: number): Promise<{
        hasReposted: boolean;
        stats: import("../homefeed/card-interactions.service").CardStats;
    }>;
    state(username: string, cardId: number): Promise<{
        hasReposted: boolean;
    }>;
    remove(username: string, cardId: number): Promise<{
        hasReposted: boolean;
        stats: import("../homefeed/card-interactions.service").CardStats;
    }>;
}
