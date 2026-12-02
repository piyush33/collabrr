import { OrganizationService } from './organization.service';
import { CreateOrgDto } from './dto/create-org.dto';
import { OrgMembersService } from './org-members.service';
export declare class OrganizationController {
    private readonly orgService;
    private readonly members;
    constructor(orgService: OrganizationService, members: OrgMembersService);
    getBySlug(slug: string): Promise<{
        id: number;
        name: string;
        slug: string;
    }>;
    getMemberships(username: string): Promise<{
        organization: {
            id: number;
            name: string;
            slug: string;
        };
        role: import("./organization-member.entity").OrgRole;
    }[]>;
    createOrg(dto: CreateOrgDto, req: any): Promise<{
        id: number;
        name: string;
        slug: string;
    }>;
    discoverByEmail(req: any): Promise<{
        id: number;
        name: string;
        slug: string;
    }[]>;
    joinOrg(orgId: number, req: any): Promise<{
        ok: boolean;
    }>;
    listMembers(orgId: number, q: string, req: any): Promise<any>;
    setRole(orgId: number, username: string, role: string, req: any): Promise<{
        username: string;
        role: import("./org-members.service").Role;
    }>;
    removeMember(orgId: number, username: string, req: any): Promise<{
        username: string;
        removed: boolean;
    }>;
    leave(orgId: number, req: any): Promise<{
        left: boolean;
    }>;
    settings(orgId: number): Promise<any>;
    updateSettings(orgId: number, body: Record<string, unknown>, req: any): Promise<any>;
}
