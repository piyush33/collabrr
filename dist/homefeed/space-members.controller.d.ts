import { SpaceMembersService } from './space-members.service';
export declare class SpaceMembersController {
    private readonly spaces;
    constructor(spaces: SpaceMembersService);
    access(orgId: number, layerId: number, req: any): Promise<{
        isLocked: boolean;
        isMember: boolean;
        canManage: boolean;
        canInvite: boolean;
    }>;
    list(orgId: number, layerId: number, req: any): Promise<any>;
    add(orgId: number, layerId: number, username: string, req: any): Promise<any>;
    setDecider(orgId: number, layerId: number, username: string, canDecide: unknown, req: any): Promise<any>;
    remove(orgId: number, layerId: number, username: string, req: any): Promise<{
        username: string;
        removed: boolean;
    }>;
    lock(orgId: number, layerId: number, locked: unknown, req: any): Promise<{
        isLocked: boolean;
        isMember: boolean;
        canManage: boolean;
        canInvite: boolean;
    }>;
}
