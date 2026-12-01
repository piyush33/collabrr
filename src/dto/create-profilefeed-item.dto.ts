import type { Block } from 'src/homefeed/blocks';
import { Phase, RoleType } from 'src/common/enums/content-metadata.enum';

export class CreateProfileFeedItemDto {
  // existing fields...
  id?: number;
  username?: string;
  title?: string;
  description?: string;
  image?: string;
  picture?: string;
  text?: string;
  blocks?: Block[] | null;
  layerKey?: number;

  /** When feedType is liked|reposted|saved, point to an existing item */
  feedItemId?: number;
  homefeedItemId?: number;

  phase?: Phase | null;
  roleTypes: RoleType[];
}
