import { OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { NotificationService } from '../notification/notification.service';
export type PersonRow = {
    username: string;
    name: string | null;
    image: string | null;
    tagline: string | null;
    iFollow: boolean;
    followsMe: boolean;
    isMe: boolean;
};
export declare class FollowService implements OnModuleInit {
    private readonly db;
    private readonly notifications;
    private readonly log;
    constructor(db: DataSource, notifications: NotificationService);
    onModuleInit(): Promise<void>;
    private member;
    follow(orgId: number, me: string, target: string): Promise<{
        username: string;
        followers: number;
        following: number;
        iFollow: boolean;
        followsMe: boolean;
        isMe: boolean;
    }>;
    unfollow(orgId: number, me: string, target: string): Promise<{
        username: string;
        followers: number;
        following: number;
        iFollow: boolean;
        followsMe: boolean;
        isMe: boolean;
    }>;
    removeFollower(orgId: number, me: string, follower: string): Promise<{
        username: string;
        followers: number;
        following: number;
        iFollow: boolean;
        followsMe: boolean;
        isMe: boolean;
    }>;
    relationship(orgId: number, viewer: string, subject: string): Promise<{
        username: string;
        followers: number;
        following: number;
        iFollow: boolean;
        followsMe: boolean;
        isMe: boolean;
    }>;
    activity(orgId: number, viewer: string, subject: string): Promise<{
        posts: number;
        likesReceived: number;
        commentsReceived: number;
    }>;
    list(orgId: number, viewer: string, subject: string, which: 'followers' | 'following'): Promise<PersonRow[]>;
}
