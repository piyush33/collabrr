export declare const MAX_IMAGE_BYTES: number;
type Kind = {
    ext: string;
    mime: string;
};
export declare function sniffImage(b: Buffer): Kind | null;
export declare class S3Service {
    private readonly bucket;
    private readonly s3;
    uploadImage(file: Express.Multer.File, folder: 'feed-items' | 'profile-images' | string): Promise<string>;
}
export {};
