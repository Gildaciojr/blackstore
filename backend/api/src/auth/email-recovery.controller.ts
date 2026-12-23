import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { clientAddress, RateLimiter } from '../security/rate-limiter';
import { RequestEmailCodeDto, VerifyEmailCodeDto } from './dto/email-recovery.dto';
import { EmailRecoveryService } from './email-recovery.service';

const WINDOW_MS = 15 * 60 * 1000;

@Controller('auth/recovery/email')
export class EmailRecoveryController {
  constructor(
    private readonly recovery: EmailRecoveryService,
    private readonly limiter: RateLimiter,
  ) {}

  @Get()
  status() {
    return this.recovery.status();
  }

  @Post('request')
  @HttpCode(200)
  request(@Body() body: RequestEmailCodeDto, @Req() request: Request) {
    this.limiter.hit(`otp-send:ip:${clientAddress(request)}`, 10, WINDOW_MS);
    return this.recovery.requestCode(body.email);
  }

  @Post('verify')
  @HttpCode(200)
  verify(@Body() body: VerifyEmailCodeDto, @Req() request: Request) {
    this.limiter.hit(`otp-verify:ip:${clientAddress(request)}`, 30, WINDOW_MS);
    return this.recovery.verifyCode(body.email, body.code);
  }
}
