import { DataSource } from 'typeorm';
export declare class SpaceMembersService {
    private readonly db;
    constructor(db: DataSource);
    private ctx;
    access(orgId: number, layerId: number, username: string): Promise<{
        isLocked: boolean;
        isMember: boolean;
        canManage: boolean;
        canInvite: boolean;
    }>;
    list(orgId: number, layerId: number, viewer: string): Promise<any>;
    private setMember;
    add(orgId: number, layerId: number, actor: string, target: string): Promise<any>;
    remove(orgId: number, layerId: number, actor: string, target: string): Promise<{
        username: string;
        removed: boolean;
    }>;
    setLocked(orgId: number, layerId: number, actor: string, locked: unknown): Promise<{
        isLocked: boolean;
        isMember: boolean;
        canManage: boolean;
        canInvite: boolean;
    }>;
}
