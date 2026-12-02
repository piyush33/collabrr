// src/profilefeed/profilefeed.controller.ts
import {
  Controller,
  Get,
  Param,
  Put,
  Body,
  Post,
  Delete,
  ParseIntPipe,
  UseGuards,
  Req,
  Query,
} from '@nestjs/common';
import { ProfileFeedService } from './profilefeed.service';
import { ProfileFeedItemDto } from '../dto/profilefeed-item.dto';
import { CreateProfileFeedItemDto } from '../dto/create-profilefeed-item.dto';
import { ProfileFeedItem } from './profilefeed-item.entity';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ActsAs } from '../common/auth/access.decorators';

@UseGuards(JwtAuthGuard)
@Controller('orgs/:orgId/profilefeed')
export class ProfileFeedController {
  constructor(private readonly profileFeedService: ProfileFeedService) {}

  @Get(':username/:feedType')
  async findAllByFeedType(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') subjectUsername: string,
    @Param('feedType') feedType: string,
    @Req() req: any,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ): Promise<ProfileFeedItemDto[]> {
    const viewerUsername = req.user.username;
    return this.profileFeedService.findAllByFeedType(
      Number(orgId),
      subjectUsername,
      feedType,
      viewerUsername,
      { limit: Number(limit) || undefined, offset: Number(offset) || 0 },
    );
  }

  @ActsAs('username')
  @Post(':username/:feedType')
  async create(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
    @Param('feedType') feedType: string,
    @Body() createFeedItemDto: CreateProfileFeedItemDto,
  ): Promise<ProfileFeedItemDto> {
    return this.profileFeedService.create(
      orgId,
      username,
      createFeedItemDto,
      feedType,
    );
  }

  @ActsAs('username')
  @Delete(':username/:feedType/:id')
  async deleteProfileFeedItem(
    @Param('orgId', ParseIntPipe) orgId: number,
    @Param('username') username: string,
    @Param('feedType') feedType: string,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    await this.profileFeedService.delete(orgId, username, id, feedType);
  }
}
