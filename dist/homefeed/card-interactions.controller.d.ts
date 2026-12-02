import { CardInteractionsService } from './card-interactions.service';
export declare class CardInteractionsController {
    private readonly interactions;
    constructor(interactions: CardInteractionsService);
    stats(orgId: number, ids: string, req: any): Promise<import("./card-interactions.service").CardStats[]>;
    people(id: number, kind: string, req: any): Promise<any>;
}
