import { FeedService } from '../feed.service';
import { CategoriesService } from './categories.service';
export declare class CategoriesController {
    private readonly categories;
    private readonly feed;
    constructor(categories: CategoriesService, feed: FeedService);
    list(orgId: number, archived: string | undefined, req: any): Promise<{
        role: any;
        categories: {
            cards: number;
            spaces: number;
            id: string;
            name: string;
            description: string | null;
            icon: string;
            color: string;
            phaseModel: import("./org-category.entity").PhaseModel;
            position: number;
            archived: boolean;
            createdBy: string | null;
        }[];
        uncategorized: {
            cards: number;
            spaces: number;
        };
    }>;
    create(orgId: number, body: Record<string, unknown>, req: any): Promise<import("./categories.service").CategoryDto>;
    reorder(orgId: number, body: {
        slugs?: unknown;
    }, req: any): Promise<import("./categories.service").CategoryDto[]>;
    update(orgId: number, slug: string, body: Record<string, unknown>, req: any): Promise<import("./categories.service").CategoryDto>;
    remove(orgId: number, slug: string, req: any): Promise<{
        deleted: boolean;
    }>;
    merge(orgId: number, slug: string, body: {
        into?: string;
    }, req: any): Promise<import("./categories.service").CategoryDto[]>;
    ofSpace(orgId: number, layerId: number): Promise<{
        category: import("./categories.service").CategoryDto;
    }>;
    moveSpace(orgId: number, layerId: number, body: {
        category?: string;
    }, req: any): Promise<{
        layerId: number;
        category: import("./categories.service").CategoryDto;
    }>;
}
