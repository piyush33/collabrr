import { DataSource } from 'typeorm';
import { ProfileUser } from '../profileusers/profileuser.entity';
import { Homefeed } from '../homefeed/homefeed.entity';
export type NotificationType = 'liked' | 'reposted' | 'commented' | 'replied' | 'mentioned' | 'followed' | 'space_added' | 'converge_decided';
type New = {
    type: NotificationType;
    orgId: number;
    actorId: number;
    targetId: number;
    cardId?: number | null;
    layerId?: number | null;
    snippet?: string | null;
};
export declare class NotificationService {
    private readonly db;
    private readonly log;
    constructor(db: DataSource);
    private me;
    notify(n: New): Promise<void>;
    createFollowNotification(orgId: number, actorId: number, targetId: number): Promise<void>;
    private cardFacts;
    private onCard;
    createLikeNotification(actor: ProfileUser, card: Homefeed): Promise<void>;
    createRepostNotification(actor: ProfileUser, card: Homefeed): Promise<void>;
    createCommentNotifications(cardId: number, actorUsername: string, text: string, repliedToUsername?: string | null): Promise<void>;
    createMentionNotifications(actor: ProfileUser, item: Homefeed): Promise<void>;
    private mention;
    createSpaceAddedNotification(orgId: number, layerId: number, actorId: number, targetId: number): Promise<void>;
    list(orgId: number, username: string, before?: number): Promise<any>;
    getUnreadCount(orgId: number, username: string): Promise<number>;
    markAllRead(orgId: number, username: string): Promise<number>;
    markOneRead(orgId: number, username: string, id: number): Promise<void>;
}
export {};
