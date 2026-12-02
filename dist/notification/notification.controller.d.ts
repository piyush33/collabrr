import { NotificationService } from './notification.service';
export declare class NotificationController {
    private readonly notificationService;
    constructor(notificationService: NotificationService);
    getOrgUserNotifications(orgId: number, username: string, before?: string): Promise<any>;
    unreadCount(orgId: string, username: string): Promise<{
        count: number;
    }>;
    markAllRead(orgId: string, username: string): Promise<{
        ok: boolean;
    }>;
    markOneRead(orgId: string, id: string, username: string): Promise<{
        ok: boolean;
    }>;
}
