import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { clientAddress, RateLimiter } from '../security/rate-limiter';
import { CurrentCustomer } from './current-customer.decorator';
import { CustomerJwtGuard, type AuthenticatedCustomer } from './customer-jwt.guard';
import { CreateRecoveryCodeDto, RedeemRecoveryCodeDto, ResetPasswordDto } from './dto/recovery.dto';
import { hashSecret } from './recovery-secrets';
import { RecoveryService } from './recovery.service';

const WINDOW_MS = 15 * 60 * 1000;
/** Sem proxy confiável configurado, todos os clientes dividem o endereço do proxy. */
const IP_LIMIT = 30;

@Controller('auth')
export class RecoveryController {
  constructor(
    private readonly recovery: RecoveryService,
    private readonly limiter: RateLimiter,
  ) {}

  @Post('recovery/redeem')
  @HttpCode(200)
  redeem(@Body() body: RedeemRecoveryCodeDto, @Req() request: Request) {
    this.limiter.hit(`redeem:ip:${clientAddress(request)}`, IP_LIMIT, WINDOW_MS);
    // Vale para e-mails com ou sem conta: o limite não revela quem existe.
    this.limiter.hit(`redeem:email:${body.email.toLowerCase()}`, 5, WINDOW_MS);
    return this.recovery.redeemRecoveryCode(body.email, body.code);
  }

  @Post('recovery/reset')
  @HttpCode(200)
  reset(@Body() body: ResetPasswordDto, @Req() request: Request) {
    this.limiter.hit(`reset:ip:${clientAddress(request)}`, IP_LIMIT, WINDOW_MS);
    this.limiter.hit(`reset:token:${hashSecret(body.token)}`, 5, WINDOW_MS);
    return this.recovery.resetPassword(body.token, body.password);
  }

  @Get('recovery-code')
  @UseGuards(CustomerJwtGuard)
  status(@CurrentCustomer() customer: AuthenticatedCustomer) {
    return this.recovery.recoveryCodeStatus(customer.id);
  }

  @Post('recovery-code')
  @UseGuards(CustomerJwtGuard)
  create(@Body() body: CreateRecoveryCodeDto, @CurrentCustomer() customer: AuthenticatedCustomer) {
    this.limiter.hit(`code:${customer.id}`, 5, WINDOW_MS);
    return this.recovery.createRecoveryCode(customer.id, body.currentPassword);
  }
}
