import { OpenSpacesService } from './open-spaces.service';
export declare class OpenSpacesController {
    private readonly spaces;
    constructor(spaces: OpenSpacesService);
    list(orgId: number, req: any): Promise<import("./open-spaces.service").OpenSpace[]>;
}
