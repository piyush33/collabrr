import { Repository } from 'typeorm';
import { Comment } from './comment.entity';
import { Reply } from './reply.entity';
import { Homefeed } from '../homefeed/homefeed.entity';
import { ProfileUser } from '../profileusers/profileuser.entity';
import { NotificationService } from '../notification/notification.service';
export declare class CommentService {
    private commentRepository;
    private replyRepository;
    private homefeedRepository;
    private profiles;
    private readonly notifications;
    constructor(commentRepository: Repository<Comment>, replyRepository: Repository<Reply>, homefeedRepository: Repository<Homefeed>, profiles: Repository<ProfileUser>, notifications: NotificationService);
    private picture;
    addComment(card: Homefeed, username: string, text: unknown): Promise<{
        homefeedItem: any;
        replies: any[];
        id: number;
        username: string;
        image: string;
        comment: string;
        organization: import("../organization/organization.entity").Organization;
        createdAt: Date;
    }>;
    cardOfComment(commentId: number): Promise<number>;
    addReply(commentId: number, username: string, text: unknown): Promise<{
        comment: any;
        id: number;
        username: string;
        image: string;
        reply: string;
        createdAt: Date;
    }>;
    getComments(cardId: number): Promise<Comment[]>;
    deleteComment(commentId: number, username: string): Promise<{
        id: number;
        deleted: boolean;
    }>;
    deleteReply(replyId: number, username: string): Promise<{
        id: number;
        deleted: boolean;
    }>;
}
