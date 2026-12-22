import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  BadRequestException,
  UseGuards,
} from '@nestjs/common';

import { CouponsService } from './coupons.service';
import { CreateCouponDto } from './dto/create-coupon.dto';
import { UpdateCouponDto } from './dto/update-coupon.dto';
import { AdminJwtGuard } from '../admin/guards/admin-jwt.guard';

@Controller()
export class CouponsController {
  constructor(private couponsService: CouponsService) {}

  /**
   * =========================
   * ADMIN
   * =========================
   */

  @Post('admin/coupons')
  @UseGuards(AdminJwtGuard)
  create(@Body() body: CreateCouponDto) {
    return this.couponsService.create(body);
  }

  @Get('admin/coupons')
  @UseGuards(AdminJwtGuard)
  findAll() {
    return this.couponsService.findAll();
  }

  @Patch('admin/coupons/:id')
  @UseGuards(AdminJwtGuard)
  update(@Param('id') id: string, @Body() body: UpdateCouponDto) {
    return this.couponsService.update(id, body);
  }

  @Delete('admin/coupons/:id')
  @UseGuards(AdminJwtGuard)
  delete(@Param('id') id: string) {
    return this.couponsService.delete(id);
  }

  /**
   * =========================
   * PUBLIC
   * =========================
   */

  @Get('coupons/:code')
  async validate(@Param('code') code: string) {
    const coupon = await this.couponsService.findByCode(code);

    if (!coupon) {
      throw new BadRequestException('Cupom inválido');
    }

    /**
     * 🔥 VALIDAÇÃO COMPLETA (PRODUÇÃO)
     */

    if (!coupon.active) {
      throw new BadRequestException('Cupom desativado');
    }

    if (coupon.expiresAt < new Date()) {
      throw new BadRequestException('Cupom expirado');
    }

    // Reservas em aberto também ocupam usos do cupom.
    if (coupon.used + coupon.reserved >= coupon.maxUses) {
      throw new BadRequestException('Cupom esgotado');
    }

    return coupon;
  }

  /**
   * =========================
   * CUPOM EM DESTAQUE (HERO)
   * =========================
   */
  @Get('coupons-featured')
  getFeatured() {
    return this.couponsService.getFeatured();
  }
}
