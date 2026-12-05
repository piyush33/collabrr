import { Organization } from '../../organization/organization.entity';
import { ProfileUser } from '../../profileusers/profileuser.entity';
export type PhaseModel = 'phases' | 'roadmap';
export declare class OrgCategory {
    id: number;
    organization: Organization;
    slug: string;
    name: string;
    description?: string | null;
    icon: string;
    color: string;
    phaseModel: PhaseModel;
    position: number;
    archived: boolean;
    createdBy?: ProfileUser | null;
    createdAt: Date;
    updatedAt: Date;
}
