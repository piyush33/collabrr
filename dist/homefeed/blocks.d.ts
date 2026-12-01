export type TextBlock = {
    id: string;
    type: 'text';
    md: string;
};
export type ImageBlock = {
    id: string;
    type: 'image';
    url: string;
    caption?: string;
};
export type ChartBlock = {
    id: string;
    type: 'chart';
    kind: 'bar' | 'line' | 'pie';
    title?: string;
    labels: string[];
    series: {
        name: string;
        values: number[];
    }[];
    caption?: string;
};
export type HtmlBlock = {
    id: string;
    type: 'html';
    html: string;
    height?: number;
    caption?: string;
};
export type Block = TextBlock | ImageBlock | ChartBlock | HtmlBlock;
export declare function normalizeBlocks(input: unknown): Block[] | null;
export declare function blocksText(blocks: Block[] | null): string;
export declare const firstImage: (blocks: Block[] | null) => string;
