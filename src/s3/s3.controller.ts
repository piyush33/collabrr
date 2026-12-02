// src/s3/s3.controller.ts
//
// Image uploads for cards and profile pictures. Login required (global
// AccessGuard). Only real images (checked by their bytes, not the name or
// the browser's claimed type), at most 10 MB, stored under a random name.
import {
  BadRequestException,
  Controller,
  PayloadTooLargeException,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { S3Service, MAX_IMAGE_BYTES } from './s3.service';

const imageOnly = FileInterceptor('file', {
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
});

@Controller('uploads')
export class UploadController {
  constructor(private readonly s3Service: S3Service) {}

  private async store(file: Express.Multer.File | undefined, folder: string) {
    if (!file) throw new BadRequestException('Choose an image to upload');
    if (file.size > MAX_IMAGE_BYTES)
      throw new PayloadTooLargeException('Images can be at most 10 MB');
    const imageUrl = await this.s3Service.uploadImage(file, folder);
    return { imageUrl };
  }

  @Post('feed-item')
  @UseInterceptors(imageOnly)
  uploadFeedItemImage(@UploadedFile() file: Express.Multer.File) {
    return this.store(file, 'feed-items');
  }

  @Post('profile')
  @UseInterceptors(imageOnly)
  uploadProfileImage(@UploadedFile() file: Express.Multer.File) {
    return this.store(file, 'profile-images');
  }
}
