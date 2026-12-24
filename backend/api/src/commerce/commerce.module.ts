import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CommerceController } from './commerce.controller';
import { SupplyController } from './supply.controller';
import { SupplyService } from './supply.service';

@Module({
  imports: [PrismaModule],
  controllers: [CommerceController, SupplyController],
  providers: [SupplyService],
})
export class CommerceModule {}
