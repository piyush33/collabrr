// src/s3/s3.service.ts
//
// Stores uploaded images in the public image bucket. The bucket and its
// region come from S3_BUCKET / S3_REGION (falling back to AWS_BUCKET_NAME /
// AWS_REGION); credentials come from the instance role unless explicit keys
// are set. Only JPEG, PNG, GIF and WebP are accepted, recognised by their
// first bytes, and saved under a random name with the matching type.
import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as AWS from 'aws-sdk';
import { v4 as uuidv4 } from 'uuid';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

type Kind = { ext: string; mime: string };

/** What kind of image these bytes are, or null when they aren't one we take. */
export function sniffImage(b: Buffer): Kind | null {
  if (!b || b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)
    return { ext: 'jpg', mime: 'image/jpeg' };
  if (
    b
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return { ext: 'png', mime: 'image/png' };
  if (
    b.subarray(0, 6).toString('ascii') === 'GIF87a' ||
    b.subarray(0, 6).toString('ascii') === 'GIF89a'
  )
    return { ext: 'gif', mime: 'image/gif' };
  if (
    b.subarray(0, 4).toString('ascii') === 'RIFF' &&
    b.subarray(8, 12).toString('ascii') === 'WEBP'
  )
    return { ext: 'webp', mime: 'image/webp' };
  return null;
}

const isHeic = (b: Buffer) =>
  b.length > 12 &&
  b.subarray(4, 8).toString('ascii') === 'ftyp' &&
  /^(heic|heix|hevc|mif1|msf1)/.test(b.subarray(8, 12).toString('ascii'));

@Injectable()
export class S3Service {
  private readonly bucket =
    process.env.S3_BUCKET || process.env.AWS_BUCKET_NAME;
  private readonly s3 = new AWS.S3({
    region: process.env.S3_REGION || process.env.AWS_REGION,
    ...(process.env.AWS_ACCESS_KEY_ID
      ? {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID,
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        }
      : {}),
  });

  async uploadImage(
    file: Express.Multer.File,
    folder: 'feed-items' | 'profile-images' | string,
  ): Promise<string> {
    const kind = sniffImage(file.buffer);
    if (!kind)
      throw new BadRequestException(
        isHeic(file.buffer)
          ? 'HEIC photos aren’t supported yet. Export it as JPEG or PNG and try again.'
          : 'Only JPEG, PNG, GIF or WebP images can be uploaded',
      );
    if (!this.bucket)
      throw new ServiceUnavailableException('Image uploads are not configured');
    const data = await this.s3
      .upload({
        Bucket: this.bucket,
        Key: `${folder}/${uuidv4()}.${kind.ext}`,
        Body: file.buffer,
        ContentType: kind.mime,
        CacheControl: 'public, max-age=31536000, immutable',
      })
      .promise();
    return data.Location;
  }
}
