import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { CommunityAdminController } from './community-admin.controller';
import { CommunityAdminService } from './community-admin.service';
import { CommunityController } from './community.controller';
import { CommunityService } from './community.service';
import { PhotoProcessor } from './photo-processing';
import { UploadAccessGuard } from './upload-access.guard';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [CommunityController, CommunityAdminController],
  providers: [CommunityService, CommunityAdminService, PhotoProcessor, UploadAccessGuard],
})
export class CommunityModule {}
