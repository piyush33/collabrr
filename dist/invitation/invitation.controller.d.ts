import { InvitationService } from './invitation.service';
import { CreateLayerInviteDto, CreateOrgInviteDto, AcceptInviteDto } from './invitation.dtos';
export declare class InvitationController {
    private readonly service;
    constructor(service: InvitationService);
    createOrgInvite(orgId: number, dto: CreateOrgInviteDto, req: any): Promise<import("./invitation.entity").Invitation>;
    listOrgInvites(orgId: number, req: any): Promise<import("./invitation.entity").Invitation[]>;
    createLayerInvite(layerId: number, dto: CreateLayerInviteDto, req: any): Promise<import("./invitation.entity").Invitation>;
    listLayerInvites(layerId: number, req: any): Promise<import("./invitation.entity").Invitation[]>;
    revoke(id: number, req: any): Promise<import("./invitation.entity").Invitation>;
    resend(id: number, req: any, hours?: string): Promise<import("./invitation.entity").Invitation>;
    preview(token: string): Promise<import("./invitation.entity").Invitation>;
    accept(body: AcceptInviteDto, req: any): Promise<{
        ok: boolean;
    }>;
}
