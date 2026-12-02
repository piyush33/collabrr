import { CommentService } from './comment.service';
import { HomefeedService } from '../homefeed/homefeed.service';
export declare class CommentController {
    private readonly comments;
    private readonly cards;
    constructor(comments: CommentService, cards: HomefeedService);
    addComment(cardId: number, body: {
        comment?: string;
    }, req: any): Promise<{
        homefeedItem: any;
        replies: any[];
        id: number;
        username: string;
        image: string;
        comment: string;
        organization: import("../organization/organization.entity").Organization;
        createdAt: Date;
    }>;
    addReply(commentId: number, body: {
        reply?: string;
    }, req: any): Promise<{
        comment: any;
        id: number;
        username: string;
        image: string;
        reply: string;
        createdAt: Date;
    }>;
    getComments(cardId: number, req: any): Promise<import("./comment.entity").Comment[]>;
    deleteReply(replyId: number, req: any): Promise<{
        id: number;
        deleted: boolean;
    }>;
    deleteComment(commentId: number, req: any): Promise<{
        id: number;
        deleted: boolean;
    }>;
}
