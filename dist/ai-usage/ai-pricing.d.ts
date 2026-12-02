import type { UsageReport } from './ai-context';
export type ModelPrice = {
    input: number;
    output: number;
    imageOutput?: number;
    searchPerPrompt?: number;
    estimated?: boolean;
};
export declare function priceFor(model: string, at?: Date): {
    price: ModelPrice;
    known: boolean;
};
export declare function costMicros(r: UsageReport, at?: Date): {
    micros: number;
    known: boolean;
};
