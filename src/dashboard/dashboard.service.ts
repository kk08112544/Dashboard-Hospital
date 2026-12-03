import { Injectable } from '@nestjs/common';
import { SearchDashboardDto } from './dto/search-dashboard.dto.js';
import { DashboardRepositories } from './dashboard.repositories.js';

@Injectable()
export class DashboardService {
  constructor(private readonly dashboardRepositories: DashboardRepositories) {}

  async findOpd(dto: SearchDashboardDto) {
    const data = await this.dashboardRepositories.findOpd(dto);
    return {
      Opd: data,
    };
  }

  async findEr(dto: SearchDashboardDto) {
    const data = await this.dashboardRepositories.findEr(dto);
    return {
      ER: data,
    };
  }

  async findIPD(dto: SearchDashboardDto) {
    const data = await this.dashboardRepositories.findIPD(dto);
    return {
      IPD: data,
    };
  }

  async findBedSummary() {
    const data = await this.dashboardRepositories.findBedSummary();
    return {
      bedSummary: data,
    };
  }

  async findOpdServiceTime(dto: SearchDashboardDto) {
    const data = await this.dashboardRepositories.findOpdServiceTime(dto);
    return {
      OpdServiceTime: data,
    };
  }

  async findFinanceDashboard(dto: SearchDashboardDto) {
    const data = await this.dashboardRepositories.findFinanceDashboard(dto);
    return {
      FinanceDashboard: data,
    };
  }

  async findReadmitRate28Days(dto: SearchDashboardDto) {
    const data = await this.dashboardRepositories.findReadmitRate28Days(dto);
    return {
      ReadmitRate28Days: data,
    };
  }

  async findMonthlyStats(dto: SearchDashboardDto) {
    const data = await this.dashboardRepositories.findMonthlyStats(dto);
    return {
      MonthlyStats: data,
    };
  }

  async findTopDepartments30d(dto: SearchDashboardDto) {
    const data = await this.dashboardRepositories.findTopDepartments30d(dto);
    return {
      TopDepartments30d: data,
    };
  }
}
