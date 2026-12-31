import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { memoryStorage } from 'multer';
import { CurrentCustomer } from '../auth/current-customer.decorator';
import { CustomerJwtGuard, type AuthenticatedCustomer } from '../auth/customer-jwt.guard';
import { GALLERY_VERSION } from './community.gallery';
import { isPhotoVariant, MAX_PHOTO_BYTES } from './community.rules';
import { CommunityService } from './community.service';
import { MyItemsDto, MyPhotosDto, SubmitPhotoDto } from './dto/community.dto';
import { confirmPhoto, sendPhoto } from './send-photo';
import { UploadAccessGuard } from './upload-access.guard';

@Controller('community')
export class CommunityController {
  constructor(private readonly community: CommunityService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  gallery(@Query('v') version?: string) {
    return version === GALLERY_VERSION
      ? this.community.gallery()
      : this.community.verifiedGallery();
  }

  /**
   * O aparelho pode guardar a foto, mas precisa perguntar antes de cada uso (`no-cache`), e
   * nenhum intermediário pode guardá-la (`private`). Retirada a foto, a pergunta recebe 404.
   */
  @Get('photos/:id/:variant')
  async photo(
    @Param('id') id: string,
    @Param('variant') variant: string,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    if (!isPhotoVariant(variant)) throw new NotFoundException('Foto indisponível');
    const etag = `"${id}-${variant}"`;
    // O conteúdo de uma foto nunca muda: basta confirmar que ela continua publicada.
    const known = request.headers['if-none-match']?.includes(etag) ?? false;
    if (known && !(await this.community.publicPhotoExists(id))) {
      throw new NotFoundException('Foto indisponível');
    }
    const bytes = known ? null : await this.community.readPublic(id, variant);
    response.set({ 'Cache-Control': 'private, no-cache', 'X-Accel-Expires': '0', ETag: etag });
    if (bytes) sendPhoto(response, bytes);
    else confirmPhoto(response);
  }

  @Get('mine')
  @UseGuards(CustomerJwtGuard)
  @Header('Cache-Control', 'no-store')
  mine(@CurrentCustomer() customer: AuthenticatedCustomer) {
    return this.community.mine(customer.id);
  }

  @Get('mine/items')
  @UseGuards(CustomerJwtGuard)
  @Header('Cache-Control', 'no-store')
  myItems(@Query() query: MyItemsDto, @CurrentCustomer() customer: AuthenticatedCustomer) {
    return this.community.myItems(customer.id, query);
  }

  @Get('mine/photos')
  @UseGuards(CustomerJwtGuard)
  @Header('Cache-Control', 'no-store')
  myPhotos(@Query() query: MyPhotosDto, @CurrentCustomer() customer: AuthenticatedCustomer) {
    return this.community.myPhotos(customer.id, query);
  }

  @Get('mine/:id/:variant')
  @UseGuards(CustomerJwtGuard)
  async myPhoto(
    @Param('id') id: string,
    @Param('variant') variant: string,
    @CurrentCustomer() customer: AuthenticatedCustomer,
    @Res() response: Response,
  ) {
    if (!isPhotoVariant(variant)) throw new NotFoundException('Foto indisponível');
    const bytes = await this.community.readMine(customer.id, id, variant);
    response.set('Cache-Control', 'private, no-store');
    sendPhoto(response, bytes);
  }

  @Post('items/:itemId/photo')
  @UseGuards(CustomerJwtGuard, UploadAccessGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 8, fieldSize: 1024 },
    }),
  )
  submit(
    @Param('itemId') itemId: string,
    @Body() body: SubmitPhotoDto,
    @CurrentCustomer() customer: AuthenticatedCustomer,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file?.size) throw new BadRequestException('Escolha uma foto para enviar.');
    return this.community.submit(customer.id, itemId, body, file.buffer);
  }

  @Delete('mine/:id')
  @UseGuards(CustomerJwtGuard)
  withdraw(@Param('id') id: string, @CurrentCustomer() customer: AuthenticatedCustomer) {
    return this.community.withdraw(customer.id, id);
  }
}
