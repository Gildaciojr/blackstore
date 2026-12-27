import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { adminActor } from '../admin/admin-password-reset.controller';
import { AdminJwtGuard } from '../admin/guards/admin-jwt.guard';
import { CommunityAdminService } from './community-admin.service';
import { isPhotoVariant } from './community.rules';
import { CommunityService } from './community.service';
import {
  CommunitySettingsDto,
  FeaturePhotoDto,
  ListPhotosDto,
  ModeratePhotoDto,
  MovePhotoDto,
} from './dto/community.dto';
import { sendPhoto } from './send-photo';

@Controller('admin/community')
@UseGuards(AdminJwtGuard)
export class CommunityAdminController {
  constructor(
    private readonly admin: CommunityAdminService,
    private readonly community: CommunityService,
  ) {}

  @Get('summary')
  summary() {
    return this.admin.summary();
  }

  @Get('photos')
  list(@Query() query: ListPhotosDto) {
    return this.admin.list(query);
  }

  @Get('photos/:id/:variant')
  async photo(
    @Param('id') id: string,
    @Param('variant') variant: string,
    @Res() response: Response,
  ) {
    if (!isPhotoVariant(variant)) throw new NotFoundException('Foto indisponível');
    const bytes = await this.community.readFile(id, variant);
    response.set('Cache-Control', 'private, no-store');
    sendPhoto(response, bytes);
  }

  @Post('photos/:id/moderation')
  moderate(@Param('id') id: string, @Body() body: ModeratePhotoDto) {
    return this.admin.moderate(id, body, adminActor());
  }

  @Patch('photos/:id/featured')
  feature(@Param('id') id: string, @Body() body: FeaturePhotoDto) {
    return this.admin.setFeatured(id, body.featured, adminActor());
  }

  @Post('photos/:id/move')
  move(@Param('id') id: string, @Body() body: MovePhotoDto) {
    return this.admin.move(id, body, adminActor());
  }

  @Put('settings')
  settings(@Body() body: CommunitySettingsDto) {
    return this.admin.setEnabled(body.enabled, adminActor());
  }
}
