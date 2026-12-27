import {
  BadRequestException,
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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { adminActor } from '../admin/admin-password-reset.controller';
import { AdminJwtGuard } from '../admin/guards/admin-jwt.guard';
import { CommunityAdminService } from './community-admin.service';
import { isPhotoVariant, MAX_PHOTO_BYTES } from './community.rules';
import { CommunityService } from './community.service';
import {
  CommunitySettingsDto,
  EditPhotoDto,
  FeaturePhotoDto,
  ListPhotosDto,
  ModeratePhotoDto,
  MovePhotoDto,
  PublishPhotoDto,
  ShowPhotoDto,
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

  @Post('photos')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 10, fieldSize: 1024 },
    }),
  )
  publish(@Body() body: PublishPhotoDto, @UploadedFile() file?: Express.Multer.File) {
    if (!file?.size) throw new BadRequestException('Escolha uma foto para publicar.');
    return this.admin.publish(body, file.buffer, adminActor());
  }

  @Patch('photos/:id')
  edit(@Param('id') id: string, @Body() body: EditPhotoDto) {
    return this.admin.edit(id, body, adminActor());
  }

  @Post('photos/:id/revocation')
  revoke(@Param('id') id: string) {
    return this.admin.revoke(id, adminActor());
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

  @Post('photos/:id/home')
  show(@Param('id') id: string, @Body() body: ShowPhotoDto) {
    return this.admin.show(id, body.leaving, adminActor());
  }

  @Put('settings')
  settings(@Body() body: CommunitySettingsDto) {
    return this.admin.setEnabled(body.enabled, adminActor());
  }
}
