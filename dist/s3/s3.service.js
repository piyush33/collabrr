"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.S3Service = exports.MAX_IMAGE_BYTES = void 0;
exports.sniffImage = sniffImage;
const common_1 = require("@nestjs/common");
const AWS = __importStar(require("aws-sdk"));
const uuid_1 = require("uuid");
exports.MAX_IMAGE_BYTES = 10 * 1024 * 1024;
function sniffImage(b) {
    if (!b || b.length < 12)
        return null;
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)
        return { ext: 'jpg', mime: 'image/jpeg' };
    if (b
        .subarray(0, 8)
        .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
        return { ext: 'png', mime: 'image/png' };
    if (b.subarray(0, 6).toString('ascii') === 'GIF87a' ||
        b.subarray(0, 6).toString('ascii') === 'GIF89a')
        return { ext: 'gif', mime: 'image/gif' };
    if (b.subarray(0, 4).toString('ascii') === 'RIFF' &&
        b.subarray(8, 12).toString('ascii') === 'WEBP')
        return { ext: 'webp', mime: 'image/webp' };
    return null;
}
const isHeic = (b) => b.length > 12 &&
    b.subarray(4, 8).toString('ascii') === 'ftyp' &&
    /^(heic|heix|hevc|mif1|msf1)/.test(b.subarray(8, 12).toString('ascii'));
let S3Service = class S3Service {
    constructor() {
        this.bucket = process.env.S3_BUCKET || process.env.AWS_BUCKET_NAME;
        this.s3 = new AWS.S3({
            region: process.env.S3_REGION || process.env.AWS_REGION,
            ...(process.env.AWS_ACCESS_KEY_ID
                ? {
                    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
                    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
                }
                : {}),
        });
    }
    async uploadImage(file, folder) {
        const kind = sniffImage(file.buffer);
        if (!kind)
            throw new common_1.BadRequestException(isHeic(file.buffer)
                ? 'HEIC photos aren’t supported yet. Export it as JPEG or PNG and try again.'
                : 'Only JPEG, PNG, GIF or WebP images can be uploaded');
        if (!this.bucket)
            throw new common_1.ServiceUnavailableException('Image uploads are not configured');
        const data = await this.s3
            .upload({
            Bucket: this.bucket,
            Key: `${folder}/${(0, uuid_1.v4)()}.${kind.ext}`,
            Body: file.buffer,
            ContentType: kind.mime,
            CacheControl: 'public, max-age=31536000, immutable',
        })
            .promise();
        return data.Location;
    }
};
exports.S3Service = S3Service;
exports.S3Service = S3Service = __decorate([
    (0, common_1.Injectable)()
], S3Service);
//# sourceMappingURL=s3.service.js.map