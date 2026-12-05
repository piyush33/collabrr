import { Repository, SelectQueryBuilder } from 'typeorm';
import { Homefeed } from './homefeed.entity';
import { RoleType } from 'src/common/enums/content-metadata.enum';
import { UserInteraction } from './user-interaction.entity';
import { ProfileUser } from 'src/profileusers/profileuser.entity';
import { TeamMember } from 'src/organization/team-member.entity';
import { TeamCardAccess } from 'src/organization/team-card-access.entity';
import { Team } from 'src/organization/team.entity';
import { LinkedCardLayer } from './linked-card-layer.entity';
import { LayerMember } from './layer-member.entity';
import { Organization } from 'src/organization/organization.entity';
import { CreateHomefeedDto } from './dto/create-homefeed.dto';
import { OrganizationMember } from 'src/organization/organization-member.entity';
import { NotificationService } from 'src/notification/notification.service';
import { CategoriesService } from './categories/categories.service';
export declare class HomefeedService {
    private readonly homefeedRepository;
    private readonly userInteractionRepository;
    private readonly profileUserRepository;
    private readonly orgMemberRepo;
    private readonly teamMemberRepo;
    private readonly teamCardAccessRepo;
    private readonly teamRepo;
    private readonly layerRepo;
    private readonly layerMemberRepo;
    private readonly orgRepo;
    private readonly notifications;
    private readonly categories;
    constructor(homefeedRepository: Repository<Homefeed>, userInteractionRepository: Repository<UserInteraction>, profileUserRepository: Repository<ProfileUser>, orgMemberRepo: Repository<OrganizationMember>, teamMemberRepo: Repository<TeamMember>, teamCardAccessRepo: Repository<TeamCardAccess>, teamRepo: Repository<Team>, layerRepo: Repository<LinkedCardLayer>, layerMemberRepo: Repository<LayerMember>, orgRepo: Repository<Organization>, notifications: NotificationService, categories: CategoriesService);
    private getOrgMembership;
    private restrictGuestToMyLayers;
    private loadUser;
    private assertOrgMembership;
    private resolveOrUpsertLayer;
    private applyVisibilityClause;
    private lockLayerAndEnsureMembers;
    findAll(activeOrgId: number, username: string): Promise<Homefeed[]>;
    findOne(activeOrgId: number, id: number, username: string): Promise<Homefeed>;
    create(orgId: number, username: string, dto: CreateHomefeedDto, opts?: {
        allowedMemberIds?: number[];
    }): Promise<Homefeed>;
    update(activeOrgId: number, id: number, username: string, patch: Partial<Homefeed>): Promise<void>;
    edit(activeOrgId: number, id: number, username: string, body: Record<string, unknown>): Promise<{
        id: number;
        editedAt: Date;
        changed: string[];
    }>;
    share(activeOrgId: number, id: number, username: string): Promise<{
        shareToken: string;
    }>;
    unshare(activeOrgId: number, id: number, username: string): Promise<{
        shareToken: any;
    }>;
    findShared(token: string): Promise<{
        id: number;
        title: string;
        description: string;
        text: string;
        image: string;
        blocks: import("./blocks").Block[];
        username: string;
        picture: string;
        createdAt: Date;
        roleTypes: RoleType[];
        organization: string;
    }>;
    remove(activeOrgId: number, id: number, username: string): Promise<void>;
    getHomeFeed(activeOrgId: number, username: string, limit?: number, opts?: {
        layerIds?: number[];
        layerKeys?: string[];
        onlyLayered?: boolean;
    }): Promise<Homefeed[]>;
    private fetchRandomItemsBasedOnUserPreferences;
    visibleCardsQuery(activeOrgId: number, username: string): Promise<{
        qb: SelectQueryBuilder<Homefeed>;
        me: ProfileUser;
    }>;
    visibleCardIds(orgId: number, username: string, ids: number[]): Promise<Set<number>>;
    assertCanSeeCard(cardId: number, username: string): Promise<Homefeed>;
    assertMember(activeOrgId: number, username: string): Promise<void>;
    assertLayerAccess(activeOrgId: number, username: string, layerId: number): Promise<{
        me: ProfileUser;
        mem: OrganizationMember;
        layer: LinkedCardLayer;
    }>;
    getLayerFeed(activeOrgId: number, username: string, layerId: number, limit?: number): Promise<Homefeed[]>;
}
