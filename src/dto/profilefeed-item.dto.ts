import type { Block } from 'src/homefeed/blocks';
import { Phase, RoleType } from 'src/common/enums/content-metadata.enum';
import { User } from '../users/user.entity';

export class ProfileFeedItemDto {
  id: number;
  username: string;
  title: string;
  description: string;
  image?: string;
  picture?: string;
  text?: string;
  blocks?: Block[] | null;
  layerKey?: number;
  lock: boolean;
  privacy: boolean;
  userCreated?: User;
  userReposted?: User;
  userLiked?: User;
  userSaved?: User;
  phase?: Phase | null;
  roleTypes: RoleType[];
  /** When the author last edited the card; null if never. */
  editedAt?: Date | null;
  /** The space the item belongs to, with what it's about. */
  space?: { layerId: number; topic: string | null; tagline: string | null } | null;
}
