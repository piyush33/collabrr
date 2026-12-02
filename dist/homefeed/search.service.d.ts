import { OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { HomefeedService } from './homefeed.service';
export type SearchCard = {
    id: number;
    title: string | null;
    description: string | null;
    username: string;
    phase: string | null;
    category: string | null;
    image: string | null;
    createdAt: Date;
    editedAt: Date | null;
    layerId: number | null;
    topic: string | null;
    matched: ('number' | 'title' | 'description' | 'body' | 'space' | 'author')[];
    snippet: string | null;
};
export type SearchSpace = {
    layerId: number;
    topic: string;
    tagline: string | null;
    cardCount: number;
    openCardId: number;
    lastActivity: Date;
};
export type SearchPerson = {
    username: string;
    name: string | null;
    tagline: string | null;
    image: string | null;
    location: string | null;
    matched: ('username' | 'name' | 'profile')[];
    snippet: string | null;
};
export type SearchResult = {
    q: string;
    people: SearchPerson[];
    card: SearchCard | null;
    spaces: SearchSpace[];
    cards: SearchCard[];
    total: number;
};
export declare function prefixQuery(q: string): string;
export declare function cardNumber(q: string): number | null;
export declare class SearchService implements OnModuleInit {
    private readonly db;
    private readonly homefeed;
    private readonly log;
    private trgm;
    private ready?;
    constructor(db: DataSource, homefeed: HomefeedService);
    onModuleInit(): void;
    private setup;
    search(orgId: number, username: string, rawQ: string, rawLimit?: string): Promise<SearchResult>;
    private matchClause;
    private cards;
    private count;
    private byNumber;
    private people;
    private spaces;
}
