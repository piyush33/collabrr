export type CardInfluence = {
    cardId: number;
    level: 1 | 2 | 3;
    how: string;
};
export declare class DecisionInfluence {
    id: number;
    layerId: number;
    pointId: string;
    signature: string;
    status: string;
    influences: CardInfluence[];
    updatedAt: Date;
}
