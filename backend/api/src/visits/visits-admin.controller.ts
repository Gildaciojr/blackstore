import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { AdminJwtGuard } from '../admin/guards/admin-jwt.guard';
import { VisitSeriesDto } from './visits.dto';
import { VisitsService } from './visits.service';

@Controller('admin/visits')
@UseGuards(AdminJwtGuard)
export class VisitsAdminController {
  constructor(private readonly visits: VisitsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  summary() {
    return this.visits.summary();
  }

  @Get('online')
  @Header('Cache-Control', 'no-store')
  online() {
    return this.visits.online();
  }

  @Get('series')
  @Header('Cache-Control', 'no-store')
  series(@Query() { range }: VisitSeriesDto) {
    return this.visits.series(range);
  }

  @Get('origins')
  @Header('Cache-Control', 'no-store')
  origins(@Query() { range }: VisitSeriesDto) {
    return this.visits.origins(range);
  }
}
