import { OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { NotificationService } from '../notification/notification.service';
import { HomefeedService } from './homefeed.service';
export type Kind = 'like' | 'save' | 'repost';
export type CardStats = {
    id: number;
    likes: number;
    reposts: number;
    comments: number;
    liked: boolean;
    saved: boolean;
    reposted: boolean;
};
export declare class CardInteractionsService implements OnModuleInit {
    private readonly db;
    private readonly cards;
    private readonly notifications;
    private readonly log;
    constructor(db: DataSource, cards: HomefeedService, notifications: NotificationService);
    onModuleInit(): Promise<void>;
    private userId;
    set(kind: Kind, cardId: number, username: string, on: boolean): Promise<CardStats>;
    has(kind: Kind, cardId: number, username: string): Promise<boolean>;
    stats(orgId: number, username: string, ids: number[]): Promise<CardStats[]>;
    people(kind: 'like' | 'repost', cardId: number, username: string): Promise<any>;
    cardIdsFor(kind: Kind, orgId: number, username: string): Promise<number[]>;
}
