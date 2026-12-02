import { ProfileUser } from './profileuser.entity';
import { Organization } from '../organization/organization.entity';
export declare class Follow {
    id: number;
    organization: Organization;
    follower: ProfileUser;
    followee: ProfileUser;
    createdAt: Date;
}
