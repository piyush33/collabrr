import { HomefeedService } from './homefeed.service';
export declare class ArtifactShareController {
    private readonly homefeed;
    constructor(homefeed: HomefeedService);
    private username;
    share(orgId: number, id: number, req: any): Promise<{
        shareToken: string;
    }>;
    unshare(orgId: number, id: number, req: any): Promise<{
        shareToken: any;
    }>;
    shared(token: string): Promise<{
        id: number;
        title: string;
        description: string;
        text: string;
        image: string;
        blocks: import("./blocks").Block[];
        username: string;
        picture: string;
        createdAt: Date;
        roleTypes: import("../common/enums/content-metadata.enum").RoleType[];
        organization: string;
    }>;
}
