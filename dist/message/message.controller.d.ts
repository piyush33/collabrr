import { MessageService } from './message.service';
export declare class MessageController {
    private readonly messages;
    constructor(messages: MessageService);
    inbox(orgId: number, req: any): Promise<any>;
    unread(orgId: number, req: any): Promise<{
        count: any;
    }>;
    thread(orgId: number, username: string, before: string | undefined, req: any): Promise<{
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
    send(orgId: number, username: string, content: unknown, req: any): Promise<{
        id: any;
        content: any;
        createdAt: any;
        fromMe: boolean;
    }>;
}
