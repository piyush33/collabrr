"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProfileFeedService = void 0;
const blocks_1 = require("../homefeed/blocks");
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const profilefeed_item_entity_1 = require("./profilefeed-item.entity");
const profileuser_entity_1 = require("../profileusers/profileuser.entity");
const organization_entity_1 = require("../organization/organization.entity");
const organization_member_entity_1 = require("../organization/organization-member.entity");
const linked_card_layer_entity_1 = require("../homefeed/linked-card-layer.entity");
const layer_member_entity_1 = require("../homefeed/layer-member.entity");
const organization_member_entity_2 = require("../organization/organization-member.entity");
const homefeed_entity_1 = require("../homefeed/homefeed.entity");
const content_metadata_enum_1 = require("../common/enums/content-metadata.enum");
const homefeed_service_1 = require("../homefeed/homefeed.service");
const card_interactions_service_1 = require("../homefeed/card-interactions.service");
const FEED_RELATION_MAP = {
    created: 'userCreated',
    liked: 'userLiked',
    reposted: 'userReposted',
    saved: 'userSaved',
};
let ProfileFeedService = class ProfileFeedService {
    constructor(profileFeedRepository, userRepository, orgRepository, orgMemberRepo, layerRepo, layerMemberRepo, homeRepo, homefeed, interactions) {
        this.profileFeedRepository = profileFeedRepository;
        this.userRepository = userRepository;
        this.orgRepository = orgRepository;
        this.orgMemberRepo = orgMemberRepo;
        this.layerRepo = layerRepo;
        this.layerMemberRepo = layerMemberRepo;
        this.homeRepo = homeRepo;
        this.homefeed = homefeed;
        this.interactions = interactions;
    }
    assertValidFeedType(feedType) {
        if (!['created', 'liked', 'reposted', 'saved'].includes(feedType)) {
            throw new common_1.BadRequestException('Invalid feedType. Use one of: created|liked|reposted|saved');
        }
    }
    async getUser(username) {
        const user = await this.userRepository.findOne({ where: { username } });
        if (!user)
            throw new common_1.NotFoundException('ProfileUser not found');
        return user;
    }
    async assertOrgExists(orgId) {
        const org = await this.orgRepository.findOne({ where: { id: orgId } });
        if (!org)
            throw new common_1.NotFoundException('Organization not found');
        return org;
    }
    async assertSubjectIsOrgMember(orgId, userId) {
        const m = await this.orgMemberRepo.findOne({
            where: {
                organization: { id: orgId },
                user: { id: userId },
                isActive: true,
            },
        });
        if (!m)
            throw new common_1.ForbiddenException('User is not a member of this organization');
    }
    async getOrgMembership(orgId, userId) {
        const m = await this.orgMemberRepo.findOne({
            where: {
                organization: { id: orgId },
                user: { id: userId },
                isActive: true,
            },
        });
        if (!m)
            throw new common_1.ForbiddenException('User is not a member of this organization');
        return m;
    }
    async filterByLayerLock(orgId, viewerId, items, opts) {
        const keys = Array.from(new Set(items.map((i) => i.layerKey).filter((k) => k != null)));
        if (!keys.length)
            return opts?.viewerIsGuest ? [] : items;
        const layers = await this.layerRepo.find({
            where: { organization: { id: orgId }, key: (0, typeorm_2.In)(keys) },
        });
        if (!layers.length)
            return opts?.viewerIsGuest ? [] : items;
        const layerByKey = new Map(layers.map((l) => [l.key, l]));
        const memberships = await this.layerMemberRepo.find({
            where: {
                layer: { id: (0, typeorm_2.In)(layers.map((l) => l.id)) },
                user: { id: viewerId },
                isActive: true,
            },
            relations: ['layer'],
        });
        const allowedLayerIds = new Set(memberships.map((m) => m.layer.id));
        if (opts?.viewerIsGuest) {
            return items.filter((i) => {
                const layer = i.layerKey != null ? layerByKey.get(i.layerKey) : undefined;
                if (!layer)
                    return false;
                return allowedLayerIds.has(layer.id);
            });
        }
        return items.filter((i) => {
            const layer = i.layerKey != null ? layerByKey.get(i.layerKey) : undefined;
            if (!layer)
                return true;
            if (!layer.isLocked)
                return true;
            return allowedLayerIds.has(layer.id);
        });
    }
    async findAll(orgId) {
        await this.assertOrgExists(orgId);
        return this.profileFeedRepository.find({
            where: { organization: { id: orgId } },
            order: { id: 'DESC' },
        });
    }
    async findOne(orgId, id) {
        await this.assertOrgExists(orgId);
        const item = await this.profileFeedRepository.findOne({
            where: { id, organization: { id: orgId } },
        });
        if (!item)
            throw new common_1.NotFoundException('ProfileFeed item not found');
        return item;
    }
    async findAllByFeedType(orgId, subjectUsername, feedType, viewerUsername, page) {
        this.assertValidFeedType(feedType);
        if ((feedType === 'liked' || feedType === 'saved') &&
            subjectUsername !== viewerUsername)
            return [];
        const subject = await this.getUser(subjectUsername);
        const viewer = await this.getUser(viewerUsername);
        await this.assertOrgExists(orgId);
        await this.assertSubjectIsOrgMember(orgId, viewer.id);
        await this.assertSubjectIsOrgMember(orgId, subject.id);
        const viewerMem = await this.getOrgMembership(orgId, viewer.id);
        let items = [];
        switch (feedType) {
            case 'created': {
                items = await this.profileFeedRepository.find({
                    where: {
                        organization: { id: orgId },
                        userCreated: { id: subject.id },
                    },
                    order: { id: 'DESC' },
                });
                break;
            }
            case 'liked':
            case 'saved':
            case 'reposted': {
                const kind = feedType === 'liked'
                    ? 'like'
                    : feedType === 'saved'
                        ? 'save'
                        : 'repost';
                const cardIds = await this.interactions.cardIdsFor(kind, orgId, subjectUsername);
                if (cardIds.length) {
                    const rows = await this.profileFeedRepository.query(`SELECT p.id, p."homefeedItemId" AS card FROM profile_feed_item p WHERE p."homefeedItemId" = ANY($1)`, [cardIds]);
                    const byCard = new Map(rows.map((r) => [Number(r.card), Number(r.id)]));
                    const pids = cardIds
                        .map((c) => byCard.get(c))
                        .filter((x) => x != null);
                    const found = pids.length
                        ? await this.profileFeedRepository.find({ where: { id: (0, typeorm_2.In)(pids) } })
                        : [];
                    const byId = new Map(found.map((f) => [f.id, f]));
                    items = pids
                        .map((id) => byId.get(id))
                        .filter((x) => !!x);
                }
                break;
            }
        }
        const filtered = await this.filterByLayerLock(orgId, viewer.id, items, {
            viewerIsGuest: viewerMem.role === organization_member_entity_2.OrgRole.GUEST,
        });
        const links = filtered.length
            ? await this.profileFeedRepository.query(`SELECT id, "homefeedItemId" AS card FROM profile_feed_item WHERE id = ANY($1)`, [filtered.map((i) => i.id)])
            : [];
        const cardOf = new Map(links.map((l) => [Number(l.id), l.card == null ? null : Number(l.card)]));
        const visible = await this.homefeed.visibleCardIds(orgId, viewerUsername, [...cardOf.values()].filter((c) => c != null));
        const shown = filtered.filter((i) => {
            const card = cardOf.get(i.id);
            return card == null
                ? subjectUsername === viewerUsername
                : visible.has(card);
        });
        const offset = Math.max(0, Math.floor(page?.offset ?? 0));
        const limit = page?.limit
            ? Math.min(Math.max(1, Math.floor(page.limit)), 100)
            : undefined;
        const slice = limit ? shown.slice(offset, offset + limit) : shown;
        const spaces = await this.spacesByKey(orgId, slice);
        const acted = await this.actedAt(feedType, subjectUsername, slice.map((i) => cardOf.get(i.id)).filter((c) => c != null));
        return slice.map((i) => {
            const card = cardOf.get(i.id);
            return {
                ...this.toDto(i),
                actedAt: card != null ? (acted.get(card) ?? null) : null,
                space: i.layerKey != null ? (spaces.get(i.layerKey) ?? null) : null,
            };
        });
    }
    async actedAt(feedType, username, cardIds) {
        const out = new Map();
        if (!cardIds.length)
            return out;
        const table = feedType === 'liked'
            ? '"like"'
            : feedType === 'saved'
                ? 'save'
                : feedType === 'reposted'
                    ? 'repost'
                    : null;
        const rows = table
            ? await this.profileFeedRepository.query(`SELECT h.id, COALESCE(x."createdAt", h."createdAt"::timestamptz) AS at
           FROM homefeed h
           LEFT JOIN ${table} x ON x."homefeedItemId" = h.id
             AND x."userId" = (SELECT id FROM profile_user WHERE username = $2)
           WHERE h.id = ANY($1)`, [cardIds, username])
            : await this.profileFeedRepository.query(`SELECT h.id, h."createdAt"::timestamptz AS at FROM homefeed h WHERE h.id = ANY($1)`, [cardIds]);
        for (const r of rows)
            if (r.at)
                out.set(Number(r.id), new Date(r.at).toISOString());
        return out;
    }
    async spacesByKey(orgId, items) {
        const keys = [
            ...new Set(items.map((i) => i.layerKey).filter((k) => k != null)),
        ];
        const out = new Map();
        if (!keys.length)
            return out;
        const layers = await this.layerRepo.find({
            where: { organization: { id: orgId }, key: (0, typeorm_2.In)(keys) },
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
    async create(orgId, username, dto, feedType) {
        this.assertValidFeedType(feedType);
        const user = await this.getUser(username);
        const org = await this.assertOrgExists(orgId);
        await this.assertSubjectIsOrgMember(orgId, user.id);
        if (feedType === 'created') {
            const blocks = (0, blocks_1.normalizeBlocks)(dto.blocks);
            const feedItem = this.profileFeedRepository.create({
                ...dto,
                blocks,
                text: dto.text || (blocks ? (0, blocks_1.blocksText)(blocks) : dto.text),
                image: dto.image || (0, blocks_1.firstImage)(blocks) || dto.image,
                username: dto.username ?? username,
                organization: org,
                userCreated: user,
                phase: (0, content_metadata_enum_1.livePhase)(dto.phase),
                roleTypes: dto.roleTypes ?? [],
            });
            if (dto.homefeedItemId) {
                const hf = await this.homeRepo.findOne({
                    where: { id: dto.homefeedItemId, organization: { id: orgId } },
                });
                if (!hf)
                    throw new common_1.NotFoundException('Homefeed item not found');
                if (hf.username !== username)
                    throw new common_1.ForbiddenException('Not your card');
                if (hf.profileFeedItemId) {
                    const existing = await this.profileFeedRepository.findOne({
                        where: { id: hf.profileFeedItemId },
                    });
                    if (existing)
                        return this.toDto(existing);
                }
                feedItem.homefeedItem = hf;
                const saved = await this.profileFeedRepository.save(feedItem);
                hf.profileFeedItemId = saved.id;
                await this.homeRepo.save(hf);
                return this.toDto(saved);
            }
        }
        if (feedType !== 'created') {
            const item = dto.feedItemId
                ? await this.profileFeedRepository.findOne({
                    where: { id: dto.feedItemId, organization: { id: orgId } },
                })
                : null;
            return item ? this.toDto(item) : {};
        }
        if (!dto.feedItemId) {
            throw new common_1.BadRequestException('feedItemId is required for this feedType');
        }
        const target = await this.profileFeedRepository.findOne({
            where: { id: dto.feedItemId, organization: { id: orgId } },
        });
        if (!target)
            throw new common_1.NotFoundException('Target feed item not found');
        switch (feedType) {
            case 'liked': {
                const likeRepo = this.layerMemberRepo.manager.getRepository('Like');
                const existing = await likeRepo.findOne({
                    where: {
                        user: { id: user.id },
                        feedItem: { id: target.id },
                        organization: { id: orgId },
                    },
                });
                if (!existing) {
                    await likeRepo.save(likeRepo.create({
                        user,
                        feedItem: target,
                        organization: org,
                    }));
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
                    await repo.save(repo.create({
                        user,
                        feedItem: target,
                        organization: org,
                    }));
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
                    await saveRepo.save(saveRepo.create({
                        user,
                        feedItem: target,
                        organization: org,
                    }));
                }
                return this.toDto(target);
            }
        }
    }
    async update(orgId, id, patch) {
        await this.assertOrgExists(orgId);
        const existing = await this.profileFeedRepository.findOne({
            where: { id, organization: { id: orgId } },
        });
        if (!existing)
            throw new common_1.NotFoundException('ProfileFeed item not found');
        if ('blocks' in patch)
            patch = { ...patch, blocks: (0, blocks_1.normalizeBlocks)(patch.blocks) };
        if ('phase' in patch)
            patch = { ...patch, phase: (0, content_metadata_enum_1.livePhase)(patch.phase) };
        Object.assign(existing, patch);
        const saved = await this.profileFeedRepository.save(existing);
        return this.toDto(saved);
    }
    async delete(orgId, username, id, feedType) {
        this.assertValidFeedType(feedType);
        const user = await this.getUser(username);
        await this.assertOrgExists(orgId);
        await this.assertSubjectIsOrgMember(orgId, user.id);
        if (feedType === 'created') {
            const item = await this.profileFeedRepository.findOne({
                where: {
                    id,
                    organization: { id: orgId },
                    userCreated: { id: user.id },
                },
            });
            if (!item)
                throw new common_1.NotFoundException('Feed item not found');
            await this.profileFeedRepository.delete(item.id);
            return;
        }
        const target = await this.profileFeedRepository.findOne({
            where: { id, organization: { id: orgId } },
        });
        if (!target)
            throw new common_1.NotFoundException('Target feed item not found');
        if (feedType === 'liked') {
            const likeRepo = this.layerMemberRepo.manager.getRepository('Like');
            await likeRepo.delete({
                user: { id: user.id },
                feedItem: { id: target.id },
                organization: { id: orgId },
            });
        }
        else if (feedType === 'reposted') {
            const repo = this.layerMemberRepo.manager.getRepository('Repost');
            await repo.delete({
                user: { id: user.id },
                feedItem: { id: target.id },
                organization: { id: orgId },
            });
        }
        else if (feedType === 'saved') {
            const saveRepo = this.layerMemberRepo.manager.getRepository('Save');
            await saveRepo.delete({
                user: { id: user.id },
                feedItem: { id: target.id },
                organization: { id: orgId },
            });
        }
    }
    toDto(feedItem) {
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
};
exports.ProfileFeedService = ProfileFeedService;
exports.ProfileFeedService = ProfileFeedService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(profilefeed_item_entity_1.ProfileFeedItem)),
    __param(1, (0, typeorm_1.InjectRepository)(profileuser_entity_1.ProfileUser)),
    __param(2, (0, typeorm_1.InjectRepository)(organization_entity_1.Organization)),
    __param(3, (0, typeorm_1.InjectRepository)(organization_member_entity_1.OrganizationMember)),
    __param(4, (0, typeorm_1.InjectRepository)(linked_card_layer_entity_1.LinkedCardLayer)),
    __param(5, (0, typeorm_1.InjectRepository)(layer_member_entity_1.LayerMember)),
    __param(6, (0, typeorm_1.InjectRepository)(homefeed_entity_1.Homefeed)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        homefeed_service_1.HomefeedService,
        card_interactions_service_1.CardInteractionsService])
], ProfileFeedService);
//# sourceMappingURL=profilefeed.service.js.map