import { normalizeBlocks, blocksText, firstImage } from 'src/homefeed/blocks';
// src/profilefeed/profilefeed.service.ts
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ProfileFeedItem } from './profilefeed-item.entity';
import { ProfileUser } from '../profileusers/profileuser.entity';
import { CreateProfileFeedItemDto } from '../dto/create-profilefeed-item.dto';
import { ProfileFeedItemDto } from '../dto/profilefeed-item.dto';
import { Organization } from 'src/organization/organization.entity';
import { OrganizationMember } from 'src/organization/organization-member.entity';
import { LinkedCardLayer } from 'src/homefeed/linked-card-layer.entity';
import { LayerMember } from 'src/homefeed/layer-member.entity';
import { OrgRole } from 'src/organization/organization-member.entity';
import { Homefeed } from 'src/homefeed/homefeed.entity';
import { livePhase } from 'src/common/enums/content-metadata.enum';
import { HomefeedService } from '../homefeed/homefeed.service';
import { CardInteractionsService } from '../homefeed/card-interactions.service';

type FeedType = 'created' | 'liked' | 'reposted' | 'saved';

const FEED_RELATION_MAP: Record<FeedType, keyof ProfileFeedItem> = {
  created: 'userCreated',
  liked: 'userLiked',
  reposted: 'userReposted',
  saved: 'userSaved',
};

@Injectable()
export class ProfileFeedService {
  constructor(
    @InjectRepository(ProfileFeedItem)
    private profileFeedRepository: Repository<ProfileFeedItem>,
    @InjectRepository(ProfileUser)
    private userRepository: Repository<ProfileUser>,
    @InjectRepository(Organization)
    private orgRepository: Repository<Organization>,
    @InjectRepository(OrganizationMember)
    private orgMemberRepo: Repository<OrganizationMember>,
    @InjectRepository(LinkedCardLayer)
    private layerRepo: Repository<LinkedCardLayer>,
    @InjectRepository(LayerMember)
    private layerMemberRepo: Repository<LayerMember>,
    @InjectRepository(Homefeed) private homeRepo: Repository<Homefeed>,
    private readonly homefeed: HomefeedService,
    private readonly interactions: CardInteractionsService,
  ) {}

  // ---------- helpers ----------
  private assertValidFeedType(feedType: string): asserts feedType is FeedType {
    if (!['created', 'liked', 'reposted', 'saved'].includes(feedType)) {
      throw new BadRequestException(
        'Invalid feedType. Use one of: created|liked|reposted|saved',
      );
    }
  }
  private async getUser(username: string) {
    const user = await this.userRepository.findOne({ where: { username } });
    if (!user) throw new NotFoundException('ProfileUser not found');
    return user;
  }
  private async assertOrgExists(orgId: number) {
    const org = await this.orgRepository.findOne({ where: { id: orgId } });
    if (!org) throw new NotFoundException('Organization not found');
    return org;
  }
  // Optional: require the subject user to be a member of the org
  private async assertSubjectIsOrgMember(orgId: number, userId: number) {
    const m = await this.orgMemberRepo.findOne({
      where: {
        organization: { id: orgId },
        user: { id: userId },
        isActive: true,
      },
    });
    if (!m)
      throw new ForbiddenException('User is not a member of this organization');
  }

  private async getOrgMembership(orgId: number, userId: number) {
    const m = await this.orgMemberRepo.findOne({
      where: {
        organization: { id: orgId },
        user: { id: userId },
        isActive: true,
      },
    });
    if (!m)
      throw new ForbiddenException('User is not a member of this organization');
    return m;
  }

  private async filterByLayerLock(
    orgId: number,
    viewerId: number,
    items: ProfileFeedItem[],
    opts?: { viewerIsGuest?: boolean },
  ): Promise<ProfileFeedItem[]> {
    const keys = Array.from(
      new Set(
        items.map((i) => i.layerKey).filter((k): k is number => k != null),
      ),
    );
    if (!keys.length) return opts?.viewerIsGuest ? [] : items;

    const layers = await this.layerRepo.find({
      where: { organization: { id: orgId }, key: In(keys) },
    });
    if (!layers.length) return opts?.viewerIsGuest ? [] : items;

    const layerByKey = new Map(layers.map((l) => [l.key, l]));

    const memberships = await this.layerMemberRepo.find({
      where: {
        layer: { id: In(layers.map((l) => l.id)) },
        user: { id: viewerId },
        isActive: true,
      },
      relations: ['layer'],
    });
    const allowedLayerIds = new Set(memberships.map((m) => m.layer.id));

    // If guest: must be member of the layer AND item must belong to a layer
    if (opts?.viewerIsGuest) {
      return items.filter((i) => {
        const layer =
          i.layerKey != null ? layerByKey.get(i.layerKey) : undefined;
        if (!layer) return false;
        return allowedLayerIds.has(layer.id);
      });
    }

    // Non-guest: respect locked layers (members only), otherwise ok
    return items.filter((i) => {
      const layer = i.layerKey != null ? layerByKey.get(i.layerKey) : undefined;
      if (!layer) return true;
      if (!layer.isLocked) return true;
      // locked: active members only, the author included
      return allowedLayerIds.has(layer.id);
    });
  }

  // ---------- CRUD ----------
  async findAll(orgId: number): Promise<ProfileFeedItem[]> {
    await this.assertOrgExists(orgId);
    return this.profileFeedRepository.find({
      where: { organization: { id: orgId } },
      order: { id: 'DESC' },
    });
  }

  async findOne(orgId: number, id: number): Promise<ProfileFeedItem> {
    await this.assertOrgExists(orgId);
    const item = await this.profileFeedRepository.findOne({
      where: { id, organization: { id: orgId } },
    });
    if (!item) throw new NotFoundException('ProfileFeed item not found');
    return item;
  }

  async findAllByFeedType(
    orgId: number,
    subjectUsername: string,
    feedType: string,
    viewerUsername: string,
    page?: { limit?: number; offset?: number },
  ): Promise<ProfileFeedItemDto[]> {
    this.assertValidFeedType(feedType);
    // What someone saved is theirs alone. What they liked is shown to others
    // in the org (only cards the viewer can see, filtered below).
    if (feedType === 'saved' && subjectUsername !== viewerUsername) return [];
    const subject = await this.getUser(subjectUsername);
    const viewer = await this.getUser(viewerUsername);
    await this.assertOrgExists(orgId);

    // viewer & subject must both be org members
    await this.assertSubjectIsOrgMember(orgId, viewer.id);
    await this.assertSubjectIsOrgMember(orgId, subject.id);
    const viewerMem = await this.getOrgMembership(orgId, viewer.id);

    let items: ProfileFeedItem[] = [];

    switch (feedType as FeedType) {
      case 'created': {
        items = await this.profileFeedRepository.find({
          where: {
            organization: { id: orgId },
            userCreated: { id: subject.id } as any,
          },
          order: { id: 'DESC' },
        });
        break;
      }
      case 'liked':
      case 'saved':
      case 'reposted': {
        // From the card rows (one per person per card), newest first; each
        // card shown through its profile copy, as the Created tab does.
        const kind =
          feedType === 'liked'
            ? 'like'
            : feedType === 'saved'
              ? 'save'
              : 'repost';
        const cardIds = await this.interactions.cardIdsFor(
          kind,
          orgId,
          subjectUsername,
        );
        if (cardIds.length) {
          const rows: { id: number; card: number }[] =
            await this.profileFeedRepository.query(
              `SELECT p.id, p."homefeedItemId" AS card FROM profile_feed_item p WHERE p."homefeedItemId" = ANY($1)`,
              [cardIds],
            );
          const byCard = new Map(
            rows.map((r) => [Number(r.card), Number(r.id)]),
          );
          const pids = cardIds
            .map((c) => byCard.get(c))
            .filter((x): x is number => x != null);
          const found = pids.length
            ? await this.profileFeedRepository.find({ where: { id: In(pids) } })
            : [];
          const byId = new Map(found.map((f) => [f.id, f]));
          items = pids
            .map((id) => byId.get(id))
            .filter((x): x is ProfileFeedItem => !!x);
        }
        break;
      }
    }

    // Layer lock filtering still applies
    const filtered = await this.filterByLayerLock(orgId, viewer.id, items, {
      viewerIsGuest: viewerMem.role === OrgRole.GUEST,
    });

    // Only cards the viewer may see (locked spaces, teams, private cards).
    const links: { id: number; card: number | null }[] = filtered.length
      ? await this.profileFeedRepository.query(
          `SELECT id, "homefeedItemId" AS card FROM profile_feed_item WHERE id = ANY($1)`,
          [filtered.map((i) => i.id)],
        )
      : [];
    const cardOf = new Map(
      links.map((l) => [Number(l.id), l.card == null ? null : Number(l.card)]),
    );
    const visible = await this.homefeed.visibleCardIds(
      orgId,
      viewerUsername,
      [...cardOf.values()].filter((c): c is number => c != null),
    );
    const shown = filtered.filter((i) => {
      const card = cardOf.get(i.id);
      return card == null
        ? subjectUsername === viewerUsername
        : visible.has(card);
    });

    // A page of what the viewer may see (newest first), when asked for one.
    const offset = Math.max(0, Math.floor(page?.offset ?? 0));
    const limit = page?.limit
      ? Math.min(Math.max(1, Math.floor(page.limit)), 100)
      : undefined;
    const slice = limit ? shown.slice(offset, offset + limit) : shown;

    const spaces = await this.spacesByKey(orgId, slice);
    const acted = await this.actedAt(
      feedType as FeedType,
      subjectUsername,
      slice.map((i) => cardOf.get(i.id)).filter((c): c is number => c != null),
    );
    return slice.map((i) => {
      const card = cardOf.get(i.id);
      return {
        ...this.toDto(i),
        actedAt: card != null ? (acted.get(card) ?? null) : null,
        space: i.layerKey != null ? (spaces.get(i.layerKey) ?? null) : null,
      };
    });
  }

  /** When each card landed on this list, so lists can be merged newest first
   *  (the Opinion tab mixes Created and Reposted). Cards store createdAt
   *  without a zone, written in the session's time zone, so the cast back to
   *  timestamptz (same session zone) recovers the real moment. */
  private async actedAt(
    feedType: FeedType,
    username: string,
    cardIds: number[],
  ): Promise<Map<number, string>> {
    const out = new Map<number, string>();
    if (!cardIds.length) return out;
    const table =
      feedType === 'liked'
        ? '"like"'
        : feedType === 'saved'
          ? 'save'
          : feedType === 'reposted'
            ? 'repost'
            : null;
    const rows: { id: number; at: Date | string | null }[] = table
      ? await this.profileFeedRepository.query(
          `SELECT h.id, COALESCE(x."createdAt", h."createdAt"::timestamptz) AS at
           FROM homefeed h
           LEFT JOIN ${table} x ON x."homefeedItemId" = h.id
             AND x."userId" = (SELECT id FROM profile_user WHERE username = $2)
           WHERE h.id = ANY($1)`,
          [cardIds, username],
        )
      : await this.profileFeedRepository.query(
          `SELECT h.id, h."createdAt"::timestamptz AS at FROM homefeed h WHERE h.id = ANY($1)`,
          [cardIds],
        );
    for (const r of rows)
      if (r.at) out.set(Number(r.id), new Date(r.at).toISOString());
    return out;
  }

  /** Each item's space (by layer key) with its topic, for labels. */
  private async spacesByKey(orgId: number, items: ProfileFeedItem[]) {
    const keys = [
      ...new Set(
        items.map((i) => i.layerKey).filter((k): k is number => k != null),
      ),
    ];
    const out = new Map<
      number,
      { layerId: number; topic: string | null; tagline: string | null }
    >();
    if (!keys.length) return out;
    const layers = await this.layerRepo.find({
      where: { organization: { id: orgId }, key: In(keys) },
      select: { id: true, key: true, topic: true, tagline: true },
    });
    for (const l of layers)
      out.set(l.key, {
        layerId: l.id,
        topic: l.topic ?? null,
        tagline: l.tagline ?? null,
      });
    return out;
  }

  async create(
    orgId: number,
    username: string,
    dto: CreateProfileFeedItemDto,
    feedType: string,
  ): Promise<ProfileFeedItemDto> {
    this.assertValidFeedType(feedType);
    const user = await this.getUser(username);
    const org = await this.assertOrgExists(orgId);
    await this.assertSubjectIsOrgMember(orgId, user.id);

    if (feedType === 'created') {
      const blocks = normalizeBlocks(dto.blocks);
      const feedItem = this.profileFeedRepository.create({
        ...dto,
        blocks,
        text: dto.text || (blocks ? blocksText(blocks) : dto.text),
        image: dto.image || firstImage(blocks) || dto.image,
        username: dto.username ?? username,
        organization: org as Organization,
        userCreated: user,
        phase: livePhase(dto.phase),
        roleTypes: dto.roleTypes ?? [],
      });

      if (dto.homefeedItemId) {
        const hf = await this.homeRepo.findOne({
          where: { id: dto.homefeedItemId, organization: { id: orgId } },
        });
        if (!hf) throw new NotFoundException('Homefeed item not found');
        // The card's author only, and the server already made its copy.
        if (hf.username !== username)
          throw new ForbiddenException('Not your card');
        if (hf.profileFeedItemId) {
          const existing = await this.profileFeedRepository.findOne({
            where: { id: hf.profileFeedItemId },
          });
          if (existing) return this.toDto(existing);
        }
        (feedItem as any).homefeedItem = hf;

        const saved = await this.profileFeedRepository.save(feedItem);

        hf.profileFeedItemId = saved.id; // no extra join needed later
        await this.homeRepo.save(hf);

        return this.toDto(saved);
      }
    }

    // --- interactions: liked|reposted|saved ---
    // These now live on the card (likes/saves/reposts routes); a profile copy
    // is no longer written. Kept as a harmless no-op for older clients.
    if (feedType !== 'created') {
      const item = dto.feedItemId
        ? await this.profileFeedRepository.findOne({
            where: { id: dto.feedItemId, organization: { id: orgId } },
          })
        : null;
      return item ? this.toDto(item) : ({} as ProfileFeedItemDto);
    }
    if (!dto.feedItemId) {
      throw new BadRequestException('feedItemId is required for this feedType');
    }
    const target = await this.profileFeedRepository.findOne({
      where: { id: dto.feedItemId, organization: { id: orgId } },
    });
    if (!target) throw new NotFoundException('Target feed item not found');

    switch (feedType as FeedType) {
      case 'liked': {
        const likeRepo = this.layerMemberRepo.manager.getRepository('Like');
        // upsert to avoid duplicate likes
        const existing = await likeRepo.findOne({
          where: {
            user: { id: user.id },
            feedItem: { id: target.id },
            organization: { id: orgId },
          },
        });
        if (!existing) {
          await likeRepo.save(
            likeRepo.create({
              user,
              feedItem: target,
              organization: org,
            }),
          );
        }
        return this.toDto(target);
      }
      case 'reposted': {
        const repo = this.layerMemberRepo.manager.getRepository('Repost');
        const existing = await repo.findOne({
          where: {
            user: { id: user.id },
            feedItem: { id: target.id },
            organization: { id: orgId },
          },
        });
        if (!existing) {
          await repo.save(
            repo.create({
              user,
              feedItem: target,
              organization: org,
            }),
          );
        }
        return this.toDto(target);
      }
      case 'saved': {
        const saveRepo = this.layerMemberRepo.manager.getRepository('Save');
        const existing = await saveRepo.findOne({
          where: {
            user: { id: user.id },
            feedItem: { id: target.id },
            organization: { id: orgId },
          },
        });
        if (!existing) {
          await saveRepo.save(
            saveRepo.create({
              user,
              feedItem: target,
              organization: org,
            }),
          );
        }
        return this.toDto(target);
      }
    }
  }

  async update(
    orgId: number,
    id: number,
    patch: Partial<ProfileFeedItemDto>,
  ): Promise<ProfileFeedItemDto> {
    await this.assertOrgExists(orgId);
    const existing = await this.profileFeedRepository.findOne({
      where: { id, organization: { id: orgId } },
    });
    if (!existing) throw new NotFoundException('ProfileFeed item not found');

    if ('blocks' in patch)
      patch = { ...patch, blocks: normalizeBlocks(patch.blocks) };
    if ('phase' in patch) patch = { ...patch, phase: livePhase(patch.phase) };
    Object.assign(existing, patch);
    const saved = await this.profileFeedRepository.save(existing);
    return this.toDto(saved);
  }

  async delete(
    orgId: number,
    username: string,
    id: number, // treat as target feed item id for interactions
    feedType: string,
  ): Promise<void> {
    this.assertValidFeedType(feedType);
    const user = await this.getUser(username);
    await this.assertOrgExists(orgId);
    await this.assertSubjectIsOrgMember(orgId, user.id);

    if (feedType === 'created') {
      // delete the authored post (unchanged)
      const item = await this.profileFeedRepository.findOne({
        where: {
          id,
          organization: { id: orgId },
          userCreated: { id: user.id } as any,
        },
      });
      if (!item) throw new NotFoundException('Feed item not found');
      await this.profileFeedRepository.delete(item.id);
      return;
    }

    // interactions removal
    const target = await this.profileFeedRepository.findOne({
      where: { id, organization: { id: orgId } },
    });
    if (!target) throw new NotFoundException('Target feed item not found');

    if (feedType === 'liked') {
      const likeRepo = this.layerMemberRepo.manager.getRepository('Like');
      await likeRepo.delete({
        user: { id: user.id } as any,
        feedItem: { id: target.id } as any,
        organization: { id: orgId } as any,
      });
    } else if (feedType === 'reposted') {
      const repo = this.layerMemberRepo.manager.getRepository('Repost');
      await repo.delete({
        user: { id: user.id } as any,
        feedItem: { id: target.id } as any,
        organization: { id: orgId } as any,
      });
    } else if (feedType === 'saved') {
      const saveRepo = this.layerMemberRepo.manager.getRepository('Save');
      await saveRepo.delete({
        user: { id: user.id } as any,
        feedItem: { id: target.id } as any,
        organization: { id: orgId } as any,
      });
    }
  }

  // ---------- mapping ----------
  private toDto(feedItem: ProfileFeedItem): ProfileFeedItemDto {
    return {
      id: feedItem.id,
      username: feedItem.username,
      title: feedItem.title,
      description: feedItem.description,
      image: feedItem.image,
      picture: feedItem.picture,
      text: feedItem.text,
      blocks: feedItem.blocks ?? null,
      layerKey: feedItem.layerKey,
      lock: feedItem.lock,
      privacy: feedItem.privacy,
      phase: feedItem.phase ?? null,
      roleTypes: feedItem.roleTypes ?? [],
      editedAt: feedItem.editedAt ?? null,
    };
  }
}
