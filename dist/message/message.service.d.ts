import { OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
export declare class MessageService implements OnModuleInit {
    private readonly db;
    constructor(db: DataSource);
    onModuleInit(): Promise<void>;
    private member;
    private pair;
    private convo;
    private readCol;
    private shape;
    send(orgId: number, me: string, to: string, content: unknown): Promise<{
        id: any;
        content: any;
        createdAt: any;
        fromMe: boolean;
    }>;
    thread(orgId: number, me: string, other: string, before?: number): Promise<{
        with: {
            username: string;
            name: string;
            image: string;
        };
        messages: {
            id: any;
            content: any;
            createdAt: any;
            fromMe: boolean;
        }[];
        hasMore: boolean;
    }>;
    inbox(orgId: number, me: string): Promise<any>;
    unread(orgId: number, me: string): Promise<{
        count: any;
    }>;
}
