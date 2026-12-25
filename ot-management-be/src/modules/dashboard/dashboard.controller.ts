import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '@/decorators';
import type { JwtPayload } from '@/common';
import { DashboardService } from './dashboard.service';
import { DashboardResponseDto } from './dashboard.response';
import { QueryDashboardDto } from './dto';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  getStats(@CurrentUser() user: JwtPayload, @Query() query: QueryDashboardDto): Promise<DashboardResponseDto> {
    return this.dashboardService.getStats(user, query);
  }
}
