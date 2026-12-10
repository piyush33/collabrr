import { ProfileusersService } from './profileusers.service';
import { ProfileUser } from './profileuser.entity';
import { FollowService } from './follow.service';
import { ContributionService } from './contribution.service';
export declare class ProfileusersController {
    private readonly usersService;
    private readonly follows;
    private readonly contribution;
    constructor(usersService: ProfileusersService, follows: FollowService, contribution: ContributionService);
    personas(orgId: number, u: string | string[] | undefined, req: any): Promise<Record<string, import("./contribution.service").CardPersona>>;
    findOne(orgId: number, username: string, req: any): Promise<{
        posts: number;
        likesReceived: number;
        commentsReceived: number;
        username: string;
        followers: number;
        following: number;
        iFollow: boolean;
        followsMe: boolean;
        isMe: boolean;
        id: number;
        name: string;
        tagline: string;
        image: string;
        bio: string;
        location: string;
        website: string;
    }>;
    contributionOf(orgId: number, username: string, req: any): Promise<{
        persona: ReturnType<typeof import("./contribution").persona>;
        velocity: ReturnType<typeof import("./contribution").velocity>;
        ripples: ReturnType<typeof import("./contribution").ripples>;
    }>;
    update(orgId: number, username: string, body: Record<string, unknown>): Promise<ProfileUser>;
    follow(orgId: number, username: string, req: any): Promise<{
        username: string;
        followers: number;
        following: number;
        iFollow: boolean;
        followsMe: boolean;
        isMe: boolean;
    }>;
    unfollow(orgId: number, username: string, req: any): Promise<{
        username: string;
        followers: number;
        following: number;
        iFollow: boolean;
        followsMe: boolean;
        isMe: boolean;
    }>;
    removeFollower(orgId: number, username: string, follower: string): Promise<{
        username: string;
        followers: number;
        following: number;
        iFollow: boolean;
        followsMe: boolean;
        isMe: boolean;
    }>;
    followers(orgId: number, username: string, req: any): Promise<import("./follow.service").PersonRow[]>;
    following(orgId: number, username: string, req: any): Promise<import("./follow.service").PersonRow[]>;
}
