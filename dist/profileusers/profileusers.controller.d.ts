import { ProfileusersService } from './profileusers.service';
import { ProfileUser } from './profileuser.entity';
import { FollowService } from './follow.service';
import { ContributionService } from './contribution.service';
export declare class ProfileusersController {
    private readonly usersService;
    private readonly follows;
    private readonly contribution;
    constructor(usersService: ProfileusersService, follows: FollowService, contribution: ContributionService);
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
        persona: {
            id: import("./contribution").PersonaId;
            name: string;
            blurb: string;
            secondary: {
                id: import("./contribution").PersonaId;
                name: string;
            };
            shape: {
                id: import("./contribution").PersonaId;
                name: string;
                share: number;
            }[];
            range: {
                roles: number;
                rolesTotal: number;
                phases: number;
                phasesTotal: number;
            };
            typedCards: number;
            minCards: number;
        };
        velocity: {
            perWeek: number;
            trend: string;
            weeks: number[];
            last4: number;
            total12: number;
        };
        ripples: {
            total: number;
            direct: number;
            intoDecision: number;
            further: number;
            decisions: {
                chosen: number;
                weighed: number;
                shaped: {
                    question: string;
                    chosen: boolean;
                }[];
            };
            top: {
                id: number;
                title: string;
                space: string;
                layerId: number;
                cited: number;
                decisions: number;
            }[];
            weights: {
                direct: number;
                intoDecision: number;
                further: number;
                decisionChosen: number;
                decisionWeighed: number;
            };
        };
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
