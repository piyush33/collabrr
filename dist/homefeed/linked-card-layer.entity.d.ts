import { Organization } from 'src/organization/organization.entity';
import { ProfileUser } from 'src/profileusers/profileuser.entity';
import { Homefeed } from './homefeed.entity';
import { LayerMember } from './layer-member.entity';
export declare class LinkedCardLayer {
    id: number;
    organization: Organization;
    createdBy?: ProfileUser;
    key: number;
    title?: string;
    description?: string;
    topic?: string | null;
    tagline?: string | null;
    topicSource?: string | null;
    topicSig?: string | null;
    topicAt?: Date | null;
    topicClaimAt?: Date | null;
    cards: Homefeed[];
    isLocked: boolean;
    category?: string | null;
    members: LayerMember[];
    createdAt: Date;
}
