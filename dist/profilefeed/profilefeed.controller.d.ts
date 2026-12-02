import { ProfileFeedService } from './profilefeed.service';
import { ProfileFeedItemDto } from '../dto/profilefeed-item.dto';
import { CreateProfileFeedItemDto } from '../dto/create-profilefeed-item.dto';
export declare class ProfileFeedController {
    private readonly profileFeedService;
    constructor(profileFeedService: ProfileFeedService);
    findAllByFeedType(orgId: number, subjectUsername: string, feedType: string, req: any, limit?: string, offset?: string): Promise<ProfileFeedItemDto[]>;
    create(orgId: number, username: string, feedType: string, createFeedItemDto: CreateProfileFeedItemDto): Promise<ProfileFeedItemDto>;
    deleteProfileFeedItem(orgId: number, username: string, feedType: string, id: number): Promise<void>;
}
