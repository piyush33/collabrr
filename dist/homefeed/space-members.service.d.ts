import { DataSource } from 'typeorm';
import { NotificationService } from '../notification/notification.service';
export declare class SpaceMembersService {
    private readonly db;
    private readonly notifications;
    constructor(db: DataSource, notifications: NotificationService);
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
    setDecider(orgId: number, layerId: number, actor: string, target: string, on: unknown): Promise<any>;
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
