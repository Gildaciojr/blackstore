import { Body, Controller, Get, Param, Put, UseGuards } from '@nestjs/common';
import { adminActor } from '../admin/admin-password-reset.controller';
import { AdminJwtGuard } from '../admin/guards/admin-jwt.guard';
import { CollectionsService } from './collections.service';
import { SetCollectionProductsDto, SetProductCollectionsDto } from './dto/set-collections.dto';

/** Somente associações: nenhuma rota daqui altera o produto. */
@Controller('admin')
@UseGuards(AdminJwtGuard)
export class CollectionsController {
  constructor(private readonly service: CollectionsService) {}

  @Get('collections')
  findAll() {
    return this.service.findAll();
  }

  @Put('collections/:id/products')
  setProducts(@Param('id') id: string, @Body() dto: SetCollectionProductsDto) {
    return this.service.setProducts(id, dto, adminActor());
  }

  @Put('products/:id/collections')
  setProductCollections(@Param('id') id: string, @Body() dto: SetProductCollectionsDto) {
    return this.service.setProductCollections(id, dto, adminActor());
  }
}
