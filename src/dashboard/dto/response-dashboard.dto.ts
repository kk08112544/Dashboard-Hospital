export class OpdDepartmentCountDto {
  name!: string;
  count!: number;
}

export class OpdStatusCountDto {
  stage!: string;
  count!: number;
}

export class OpdHourCountDto {
  hour!: string;
  count!: number;
}

export class ResponseOpdDto {
  daily!: number;

  mtd!: number;
  byDepartment!: OpdDepartmentCountDto[];
  status!: OpdStatusCountDto[];
  byHour!: OpdHourCountDto[];
}

export class ErTriageCountDto {
  code!: string;
  count!: number;
}

export class ErHourCountDto {
  hour!: string;
  count!: number;
}

export class ErWaitTimeDto {
  avgWaitMin!: number | null;
  overSlaPct!: number | null;
}

export class ResponseErDto {
  daily!: number;
  mtd!: number;
  byTriage!: ErTriageCountDto[];
  byHour!: ErHourCountDto[];
  waitTime!: ErWaitTimeDto;
}

export class ResponseIpdDto {
  currentCensus!: number;
  newToday!: number;
  newMtd!: number;
  avgLosDays!: number | null;
}

export class BedWardDto {
  wardCode!: string;
  wardLabel!: string;
  bedCount!: number;
  occupiedCount!: number;
  vacant!: number;
  occupancyPct!: number;
}

export class ResponseBedDto {
  capacity!: number;
  occupied!: number;
  vacant!: number;
  occupancyPct!: number;
  byWard!: BedWardDto[];
}

export interface ResponseOPDServiceTimeDto {
  reg_to_hx_avg: number;
  wait_doctor_avg: number;
  doctor_time_avg: number;
  wait_rx_avg: number;
  total_service_avg: number;
}

export interface ResponseCostDto {
  total_cost: number;
}

export interface ResponseCashAmountDto {
  cash_amount: number;
}

export interface ResponseRevenueSummaryDto {
  opd_rev_million: number;
  ipd_rev_million: number;
  er_rev_million: number;
}

/** ผลรวมทุกตัวเลข ได้จากการรันทั้ง 5 query พร้อมกันในฟังก์ชันเดียว */
export interface ResponseFinanceDashboardDto {
  opd_total_cost: number;
  opd_cash_amount: number;
  ipd_total_cost: number;
  ipd_cash_amount: number;
  er_total_cost: number; // ใหม่
  er_cash_amount: number; // ใหม่
  opd_rev_million: number;
  ipd_rev_million: number;
  er_rev_million: number;
  total_rev_million: number;
}

export interface ResponseReadmitRateDto {
  readmit_rate_pct: number | null;
}

/** หนึ่งแถวต่อเดือน: ym = 'YYYY-MM', n = จำนวนนับ หรือ ยอดรวมรายได้ */
export interface ResponseMonthlyStatDto {
  ym: string;
  n: number;
}

/** ผลรวมทั้ง 4 รายการ ได้จากการรันพร้อมกันในฟังก์ชันเดียว */
export interface ResponseMonthlyStatsDto {
  opd: ResponseMonthlyStatDto[];
  ipd: ResponseMonthlyStatDto[];
  er: ResponseMonthlyStatDto[];
  revenue: ResponseMonthlyStatDto[];
}

export class TopDepartmentDto {
  departmentName!: string;
  patientCount!: number;
}

export class ResponseTopDepartmentsDto {
  items!: TopDepartmentDto[];
}
