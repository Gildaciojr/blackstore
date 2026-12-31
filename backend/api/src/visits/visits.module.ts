import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { RateLimiter } from '../security/rate-limiter';
import { VisitsAdminController } from './visits-admin.controller';
import { VisitsController } from './visits.controller';
import { VisitsService } from './visits.service';

@Module({
  imports: [PrismaModule],
  controllers: [VisitsController, VisitsAdminController],
  // Limitador próprio: um pico de visitas não pode esvaziar a contagem das tentativas de login.
  providers: [VisitsService, RateLimiter],
})
export class VisitsModule {}
