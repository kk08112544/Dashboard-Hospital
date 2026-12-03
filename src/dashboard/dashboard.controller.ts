import { Controller, Get, Query } from '@nestjs/common';
import { DashboardService } from './dashboard.service.js';
import { SearchDashboardDto } from './dto/search-dashboard.dto.js';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('opd')
  findOpd(@Query() dto: SearchDashboardDto) {
    return this.dashboardService.findOpd(dto);
  }

  @Get('er')
  findEr(@Query() dto: SearchDashboardDto) {
    return this.dashboardService.findEr(dto);
  }

  @Get('ipd')
  findIpd(@Query() dto: SearchDashboardDto) {
    return this.dashboardService.findIPD(dto);
  }

  @Get('bedSummary')
  findBedSummary() {
    return this.dashboardService.findBedSummary();
  }

  @Get('OpdServiceTime')
  findOpdServiceTime(@Query() dto: SearchDashboardDto) {
    return this.dashboardService.findOpdServiceTime(dto);
  }

  @Get('FinanceDashboard')
  findFinanceDashboard(@Query() dto: SearchDashboardDto) {
    return this.dashboardService.findFinanceDashboard(dto);
  }

  @Get('ReadmitRate28Days')
  findReadmitRate28Days(@Query() dto: SearchDashboardDto) {
    return this.dashboardService.findReadmitRate28Days(dto);
  }

  @Get('MonthlyStats')
  async findMonthlyStats(@Query() dto: SearchDashboardDto) {
    return this.dashboardService.findMonthlyStats(dto);
  }

  @Get('TopDepartments30d')
  async findTopDepartments30d(@Query() dto: SearchDashboardDto) {
    return this.dashboardService.findTopDepartments30d(dto);
  }
}
