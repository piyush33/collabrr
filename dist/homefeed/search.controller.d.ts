import { SearchService } from './search.service';
export declare class SearchController {
    private readonly search;
    constructor(search: SearchService);
    find(orgId: number, q: string, limit: string, req: any): Promise<import("./search.service").SearchResult>;
}
