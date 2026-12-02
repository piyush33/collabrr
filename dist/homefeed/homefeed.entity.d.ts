import { Like } from '../like/like.entity';
import { Repost } from '../repost/repost.entity';
import { Save } from '../save/save.entity';
import { Comment } from '../comment/comment.entity';
import { ProfileUser } from 'src/profileusers/profileuser.entity';
import { UserInteraction } from './user-interaction.entity';
import { Notification } from 'src/notification/notification.entity';
import { Organization } from 'src/organization/organization.entity';
import { LinkedCardLayer } from './linked-card-layer.entity';
import { Team } from 'src/organization/team.entity';
import { ProfileFeedItem } from 'src/profilefeed/profilefeed-item.entity';
import { Phase, RoleType } from 'src/common/enums/content-metadata.enum';
import type { Block } from './blocks';
export declare enum Visibility {
    ORG = "org",
    LAYER = "layer",
    PRIVATE = "private",
    TEAM = "team"
}
export declare class Homefeed {
    id: number;
    username: string;
    title: string;
    description: string;
    image: string;
    picture: string;
    text: string;
    blocks?: Block[] | null;
    shareToken?: string | null;
    team?: Team;
    organization: Organization;
    layer?: LinkedCardLayer;
    visibility: Visibility;
    category: string;
    weblink: string;
    lock: boolean;
    privacy: boolean;
    createdAt: Date;
    editedAt?: Date | null;
    likes: Like[];
    reposts: Repost[];
    saves: Save[];
    comments: Comment[];
    interactions: UserInteraction[];
    createdBy: ProfileUser;
    notifications: Notification[];
    profileFeedItem?: ProfileFeedItem;
    profileFeedItemId?: number;
    phase?: Phase | null;
    roleTypes: RoleType[];
}
