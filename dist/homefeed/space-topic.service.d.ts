import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
export declare class SpaceTopicService implements OnModuleInit, OnModuleDestroy {
    private readonly db;
    private readonly log;
    private timer?;
    private first?;
    private sweeping;
    constructor(db: DataSource);
    onModuleInit(): void;
    onModuleDestroy(): void;
    fingerprint(layerId: number): Promise<string | null>;
    fromSummary(layerId: number, topic: unknown, tagline: unknown): Promise<void>;
    sweep(): Promise<void>;
    private refresh;
}
