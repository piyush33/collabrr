import { Visibility } from '../homefeed.entity';
import { Phase, RoleType } from 'src/common/enums/content-metadata.enum';
export declare class CreateHomefeedDto {
    title?: string;
    description?: string;
    image?: string;
    picture?: string;
    text?: string;
    weblink?: string;
    category?: string;
    categoryName?: string;
    visibility?: Visibility;
    layerId?: number;
    layerKey?: number;
    newSpace?: boolean;
    teamId?: number;
    allowedMemberIds?: number[];
    lock?: boolean;
    privacy?: boolean;
    phase?: Phase;
    roleTypes?: RoleType[];
}
