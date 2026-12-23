import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PrismaModule } from '../prisma/prisma.module';
import { CustomerJwtGuard } from './customer-jwt.guard';
import { RecoveryController } from './recovery.controller';
import { RecoveryService } from './recovery.service';
import { EmailRecoveryController } from './email-recovery.controller';
import { EmailRecoveryService } from './email-recovery.service';
import { RecoveryMailer } from './recovery-mailer';
import { RateLimiter } from '../security/rate-limiter';

@Module({
  imports: [PrismaModule],
  controllers: [AuthController, RecoveryController, EmailRecoveryController],
  providers: [
    AuthService,
    CustomerJwtGuard,
    RecoveryService,
    EmailRecoveryService,
    RecoveryMailer,
    RateLimiter,
  ],
  exports: [CustomerJwtGuard, RecoveryService, RateLimiter],
})
export class AuthModule {}
