import { Body, Controller, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AdminJwtGuard } from '../admin/guards/admin-jwt.guard';
import { AllocateSupplyDto, SupplyStatusDto } from './dto';
import { SupplyService } from './supply.service';

/** O painel tem um único perfil administrativo. */
const ACTOR = 'admin';

@Controller('admin/supply')
@UseGuards(AdminJwtGuard)
export class SupplyController {
  constructor(private readonly supply: SupplyService) {}

  @Get()
  pending() {
    return this.supply.pending();
  }

  @Post('allocate')
  @HttpCode(200)
  allocate(@Body() body: AllocateSupplyDto) {
    return this.supply.allocate(ACTOR, body.orderId);
  }

  @Patch('items/:id')
  update(@Param('id') id: string, @Body() body: SupplyStatusDto) {
    return this.supply.setStatus(id, body.status, body.note, ACTOR);
  }
}
