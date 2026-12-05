export type InlineImage = {
    mimeType: string;
    data: string;
};
export declare const MAX_IMAGE_BYTES: number;
export declare const MAX_INLINE_IMAGES = 6;
export declare function isOurImageUrl(raw: string): boolean;
export declare function fetchInlineImages(urls: string[]): Promise<(InlineImage | null)[]>;
