import { SpaceTopicService } from './space-topic.service';
import { Repository } from 'typeorm';
import { Homefeed } from './homefeed.entity';
import { HomefeedService } from './homefeed.service';
export type FeedQuery = {
    cursor?: string;
    limit?: string;
    category?: string;
    phases?: string;
    roles?: string;
    q?: string;
    from?: string;
    to?: string;
    content?: string;
    author?: string;
    sort?: string;
};
export type SpaceInfo = {
    layerId: number;
    topic: string | null;
    tagline: string | null;
    firstTitle: string | null;
    cardCount: number;
    openCardId: number;
    lastActivity: Date;
    phases: Record<string, number>;
    people: string[];
};
export type FeedPage = {
    items: Homefeed[];
    nextCursor: number | null;
    total: number | null;
};
export declare class FeedService {
    private readonly homefeed;
    private readonly cards;
    private readonly topics;
    constructor(homefeed: HomefeedService, cards: Repository<Homefeed>, topics: SpaceTopicService);
    private rawCategories;
    private applyFilters;
    page(orgId: number, username: string, f: FeedQuery): Promise<FeedPage>;
    spaces(orgId: number, username: string, f: FeedQuery): Promise<{
        spaces: SpaceInfo[];
        topicsPending?: number;
    }>;
    categoryStats(orgId: number, username: string): Promise<Map<string, {
        cards: number;
        spaces: number;
    }>>;
    categories(orgId: number, username: string): Promise<{
        total: number;
        categories: {
            id: string;
            name: string;
            count: number;
        }[];
    }>;
    lookup(orgId: number, username: string, f: {
        profileItemId?: string;
        title?: string;
        description?: string;
        author?: string;
    }): Promise<{
        id: number;
        layerId: number;
    }>;
}
