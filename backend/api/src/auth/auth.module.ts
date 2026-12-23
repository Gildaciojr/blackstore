import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PrismaModule } from '../prisma/prisma.module';
import { CustomerJwtGuard } from './customer-jwt.guard';
import { RecoveryController } from './recovery.controller';
import { RecoveryService } from './recovery.service';
import { RateLimiter } from '../security/rate-limiter';

@Module({
  imports: [PrismaModule],
  controllers: [AuthController, RecoveryController],
  providers: [AuthService, CustomerJwtGuard, RecoveryService, RateLimiter],
  exports: [CustomerJwtGuard, RecoveryService, RateLimiter],
})
export class AuthModule {}
