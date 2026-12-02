import { DataSource } from 'typeorm';
export type Role = 'owner' | 'admin' | 'member' | 'guest';
export declare class OrgMembersService {
    private readonly db;
    constructor(db: DataSource);
    private row;
    private owners;
    list(orgId: number, viewer: string, q?: string): Promise<any>;
    setRole(orgId: number, actor: string, target: string, roleIn: unknown): Promise<{
        username: string;
        role: Role;
    }>;
    private deactivate;
    remove(orgId: number, actor: string, target: string): Promise<{
        username: string;
        removed: boolean;
    }>;
    leave(orgId: number, me: string): Promise<{
        left: boolean;
    }>;
    updateSettings(orgId: number, actor: string, body: Record<string, unknown>): Promise<any>;
    settings(orgId: number): Promise<any>;
}
