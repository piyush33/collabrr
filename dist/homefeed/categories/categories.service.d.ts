import { DataSource, Repository } from 'typeorm';
import { OrgCategory, type PhaseModel } from './org-category.entity';
export type CategoryDto = {
    id: string;
    name: string;
    description: string | null;
    icon: string;
    color: string;
    phaseModel: PhaseModel;
    position: number;
    archived: boolean;
    createdBy: string | null;
};
export declare class CategoriesService {
    private readonly db;
    private readonly repo;
    private readonly ready;
    constructor(db: DataSource, repo: Repository<OrgCategory>);
    private me;
    private needAdmin;
    private toDto;
    private rows;
    private find;
    ensure(orgId: number): Promise<void>;
    private insert;
    private setSpace;
    list(orgId: number, opts?: {
        includeArchived?: boolean;
    }): Promise<CategoryDto[]>;
    private validLook;
    private validPhaseModel;
    create(orgId: number, actor: string, body: Record<string, unknown>): Promise<CategoryDto>;
    update(orgId: number, actor: string, slug: string, body: Record<string, unknown>): Promise<CategoryDto>;
    reorder(orgId: number, actor: string, slugs: unknown): Promise<CategoryDto[]>;
    merge(orgId: number, actor: string, from: string, into: string): Promise<CategoryDto[]>;
    remove(orgId: number, actor: string, slug: string): Promise<{
        deleted: boolean;
    }>;
    moveSpace(orgId: number, actor: string, layerId: number, slug: string): Promise<{
        layerId: number;
        category: CategoryDto;
    }>;
    ofSpace(orgId: number, layerId: number): Promise<CategoryDto>;
    forNewCard(orgId: number, actor: string, sent: {
        category?: string | null;
        categoryName?: string | null;
    }, layer?: {
        id: number;
        category?: string | null;
    } | null): Promise<string | null>;
}
