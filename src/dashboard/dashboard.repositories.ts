import { Injectable } from '@nestjs/common';
import { SearchDashboardDto } from './dto/search-dashboard.dto.js';
import {
  ResponseOpdDto,
  ResponseErDto,
  ResponseIpdDto,
  ResponseBedDto,
  ResponseOPDServiceTimeDto,
  ResponseFinanceDashboardDto,
  ResponseRevenueSummaryDto,
  ResponseCashAmountDto,
  ResponseCostDto,
  ResponseReadmitRateDto,
  ResponseMonthlyStatsDto,
  ResponseMonthlyStatDto,
  TopDepartmentDto,
} from './dto/response-dashboard.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import dayjs from 'dayjs';
import { Prisma } from '../generated/prisma/client.js';

/** Ward ที่ยกเว้นจากทุกรายงาน IPD/เตียง ตามเอกสาร dashboard */
const EXCLUDED_WARD_NAMES = ['08', '09'];

/** er_depcode ของ ER จริง (กันตัง) — 075 คือฉีดยา/ทำแผล ไม่นับเป็น ER */
const ER_DEPCODE = '011';

/** ชั่วโมงเต็มวัน 00-23 ใช้กับ ER */
const ALL_HOURS: string[] = Array.from({ length: 24 }, (_, h) =>
  String(h).padStart(2, '0'),
);

/** ชั่วโมงที่ต้องการแสดงของ OPD: 00 ถึง 20 เท่านั้น */
// const OPD_HOURS: string[] = Array.from({ length: 24 }, (_, h) =>
//   String(h).padStart(2, '0'),
// );

export function getFiscalYearRange(fiscalYearBE?: number | null): {
  fyStart: string;
  fyEnd: string;
} {
  const parsed =
    fiscalYearBE === undefined || fiscalYearBE === null
      ? NaN
      : Number(fiscalYearBE);

  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid fiscalYearBE: ${String(fiscalYearBE)}`);
  }

  const endYear = parsed > 2400 ? parsed - 543 : parsed;
  const startYear = endYear - 1;

  return {
    fyStart: `${startYear}-10-01`,
    fyEnd: `${endYear}-09-30`,
  };
}

/* ════════════════════════════════════════════════
   Row shapes สำหรับ raw query
   ════════════════════════════════════════════════ */

interface OpdSummaryRow {
  section: string;
  label: string | null;
  value: string;
}

interface ErSummaryRow {
  section: string;
  label: string | null;
  value: string | null;
  type_name: string | null;
}

interface ErEmergencyTypeRow {
  code: string;
  name: string;
}

interface IpdSummaryRow {
  section: string;
  label: string | null;
  value: string | null;
}

interface BedSummaryRow {
  section: string;
  ward_code: string | null;
  ward_label: string | null;
  value1: string | null;
  value2: string | null;
}

@Injectable()
export class DashboardRepositories {
  constructor(private readonly prisma: PrismaService) {}

  /* ──────────────────────────────────────────────
     1. OPD
     ────────────────────────────────────────────── */
    //  SELECT 'byDepartment' AS section, COALESCE(s.name, 'ไม่ระบุ') AS label, CAST(COUNT(*) AS CHAR) AS value
    //  FROM ovst o
    //  LEFT JOIN spclty s ON s.spclty = o.spclty
    //  WHERE o.vstdate = ${datePicker}
    //  GROUP BY COALESCE(s.name, 'ไม่ระบุ')
  async findOpd(dto: SearchDashboardDto): Promise<ResponseOpdDto> {
    const datePicker = dto.datePicker || dayjs().format('YYYY-MM-DD');
    const monthStart = dayjs(datePicker).startOf('month').format('YYYY-MM-DD');

    const rows = await this.prisma.$queryRaw<OpdSummaryRow[]>`
      SELECT 'daily' AS section, NULL AS label, CAST(COUNT(*) AS CHAR) AS value
      FROM ovst o
      WHERE o.vstdate = ${datePicker}

      UNION ALL

      SELECT 'mtd' AS section, NULL AS label, CAST(COUNT(*) AS CHAR) AS value
      FROM ovst o
      WHERE o.vstdate BETWEEN ${monthStart} AND ${datePicker}

      UNION ALL

      SELECT 'byDepartment' AS section, COALESCE(s.name, 'ไม่ระบุ') AS label, CAST(COUNT(*) AS CHAR) AS value
      FROM ovst o
      LEFT JOIN spclty s ON s.spclty = o.spclty
      WHERE o.vstdate = ${datePicker}
      GROUP BY COALESCE(s.name, 'ไม่ระบุ')

      UNION ALL

      SELECT 'byStage' AS section, stage_code AS label, CAST(COUNT(*) AS CHAR) AS value
      FROM (
          SELECT
              CASE
                  WHEN TRIM(COALESCE(o.ovstost, '')) IN ('00', '98') THEN 'waiting'
                  WHEN TRIM(COALESCE(o.ovstost, '')) IN ('61', '62', '63') THEN 'in_service'
                  WHEN TRIM(COALESCE(o.ovstost, '')) IN ('99') THEN 'done'
                  ELSE 'other'
              END AS stage_code
          FROM ovst o
          WHERE o.vstdate = ${datePicker}
      ) AS stages
      GROUP BY stage_code

      UNION ALL

      SELECT 'byHour' AS section, LPAD(CAST(HOUR(o.vsttime) AS CHAR), 2, '0') AS label, CAST(COUNT(*) AS CHAR) AS value
      FROM ovst o
      WHERE o.vstdate = ${datePicker}
        AND o.vsttime IS NOT NULL
      GROUP BY HOUR(o.vsttime)
    `;

    const dailyRow = rows.find((r) => r.section === 'daily');
    const mtdRow = rows.find((r) => r.section === 'mtd');

    const byDepartmentRows = rows
      .filter((r) => r.section === 'byDepartment')
      .sort((a, b) => Number(b.value ?? 0) - Number(a.value ?? 0)); // n DESC เหมือน query เดิม

    const statusRows = rows.filter((r) => r.section === 'byStage');

    const hourRowsFromDb = rows.filter((r) => r.section === 'byHour');

    // ถ้าเลือกวันนี้ ให้แสดงถึงแค่ชั่วโมงปัจจุบัน (สูงสุด 20:00) ถ้าเป็นวันอื่นแสดงครบ 00-20
    // const isToday = dayjs(datePicker).isSame(dayjs(), 'day');
    // const currentHour = dayjs().hour();
    // const hoursToShow = isToday
    //   ? ALL_HOURS.filter((h) => Number(h) <= currentHour)
    //   : ALL_HOURS;
    // ถ้าเลือกวันนี้ ให้แสดงเฉพาะชั่วโมงที่จบแล้ว (ไม่รวมชั่วโมงปัจจุบัน) ถ้าเป็นวันอื่นแสดงครบตาม ALL_HOURS
// ถ้าเลือกวันนี้ ให้แสดงเฉพาะชั่วโมงที่จบแล้ว (ไม่รวมชั่วโมงปัจจุบัน) ถ้าเป็นวันอื่นแสดงครบตาม ALL_HOURS
const isToday = dayjs(datePicker).isSame(dayjs(), 'day');
const currentHour = dayjs().hour();
const hoursToShow = isToday
  ? ALL_HOURS.filter((h) => Number(h) < currentHour)
  : ALL_HOURS;

    const byHour = hoursToShow.map((hour) => {
      const found = hourRowsFromDb.find((r) => r.label === hour);
      return {
        hour,
        count: found ? Number(found.value ?? 0) : 0,
      };
    });

    return {
      daily: Number(dailyRow?.value ?? 0),
      mtd: Number(mtdRow?.value ?? 0),
      byDepartment: byDepartmentRows.map((r) => ({
        name: r.label ?? 'ไม่ระบุ',
        count: Number(r.value),
      })),
      status: statusRows.map((r) => ({
        stage: r.label ?? 'other',
        count: Number(r.value),
      })),
      byHour,
    };
  }

  /* ──────────────────────────────────────────────
     2. ER
     ────────────────────────────────────────────── */

  async findEr(dto: SearchDashboardDto): Promise<ResponseErDto> {
    const datePicker = dto.datePicker || dayjs().format('YYYY-MM-DD');
    const monthStart = dayjs(datePicker).startOf('month').format('YYYY-MM-DD');
    const waitSince = dayjs(datePicker)
      .subtract(30, 'day')
      .format('YYYY-MM-DD');

    const [rows, emergencyTypes] = await Promise.all([
      this.prisma.$queryRaw<ErSummaryRow[]>`
        SELECT 'daily' AS section, NULL AS label, CAST(COUNT(*) AS CHAR) AS value, NULL AS type_name
        FROM er_regist er
        WHERE er.vstdate = ${datePicker}
          AND er.er_depcode = ${ER_DEPCODE}

        UNION ALL

        SELECT 'mtd' AS section, NULL AS label, CAST(COUNT(*) AS CHAR) AS value, NULL AS type_name
        FROM er_regist er
        WHERE er.vstdate BETWEEN ${monthStart} AND ${datePicker}
          AND er.er_depcode = ${ER_DEPCODE}

        UNION ALL

        SELECT 'triage' AS section, CAST(er.er_emergency_type AS CHAR) AS label, CAST(COUNT(*) AS CHAR) AS value,
               et.name AS type_name
        FROM er_regist er
        LEFT JOIN er_emergency_type et ON et.er_emergency_type = er.er_emergency_type
        WHERE er.vstdate = ${datePicker}
          AND er.er_depcode = ${ER_DEPCODE}
        GROUP BY CAST(er.er_emergency_type AS CHAR), et.name

        UNION ALL

        SELECT 'byHour' AS section, LPAD(CAST(HOUR(o.vsttime) AS CHAR), 2, '0') AS label, CAST(COUNT(*) AS CHAR) AS value, NULL AS type_name
        FROM er_regist er
        INNER JOIN ovst o ON o.vn = er.vn
        WHERE er.vstdate = ${datePicker}
          AND er.er_depcode = ${ER_DEPCODE}
          AND o.vsttime IS NOT NULL
          AND (er.vstdate < CURDATE() OR HOUR(o.vsttime) < HOUR(CURTIME()))
        GROUP BY HOUR(o.vsttime)

        UNION ALL

        SELECT 'waitTime' AS section, 'avg_wait_min' AS label,
               CAST(ROUND(AVG(door_to_doctor_second) / 60, 1) AS CHAR) AS value, NULL AS type_name
        FROM er_regist
        WHERE vstdate BETWEEN ${waitSince} AND ${datePicker}
          AND er_depcode = ${ER_DEPCODE}
          AND door_to_doctor_second > 0

        UNION ALL

        SELECT 'waitTime' AS section, 'over_sla_pct' AS label,
               CAST(
                 ROUND(
                   100.0 * COUNT(CASE WHEN door_to_doctor_second > 1800 THEN 1 END)
                   / NULLIF(COUNT(*), 0), 1
                 ) AS CHAR
               ) AS value, NULL AS type_name
        FROM er_regist
        WHERE vstdate BETWEEN ${waitSince} AND ${datePicker}
          AND er_depcode = ${ER_DEPCODE}
          AND door_to_doctor_second > 0
      `,
      // master list ของ triage type ทั้งหมด เพื่อใช้เป็น base เทียบ (เติม 0 ถ้าวันนั้นไม่มี)
      this.prisma.$queryRaw<ErEmergencyTypeRow[]>`
        SELECT CAST(er_emergency_type AS CHAR) AS code, name
        FROM er_emergency_type
        ORDER BY er_emergency_type
      `,
    ]);

    const dailyRow = rows.find((r) => r.section === 'daily');
    const mtdRow = rows.find((r) => r.section === 'mtd');

    const triageRowsFromDb = rows.filter((r) => r.section === 'triage');
    const hourRowsFromDb = rows.filter((r) => r.section === 'byHour');

    const byTriage = emergencyTypes.map(({ code, name }) => {
      const found = triageRowsFromDb.find((r) => r.label === code);
      return {
        code,
        name: found?.type_name ?? name,
        count: found ? Number(found.value ?? 0) : 0,
      };
    });

    // ถ้าเลือกวันนี้ ให้แสดงถึงแค่ชั่วโมงปัจจุบัน ถ้าเป็นวันอื่นแสดงครบ 24 ชั่วโมง
    const isToday = dayjs(datePicker).isSame(dayjs(), 'day');
    const currentHour = dayjs().hour();
    const hoursToShow = isToday
      ? ALL_HOURS.filter((h) => Number(h) <= currentHour)
      : ALL_HOURS;

    const byHour = hoursToShow.map((hour) => {
      const found = hourRowsFromDb.find((r) => r.label === hour);
      return {
        hour,
        count: found ? Number(found.value ?? 0) : 0,
      };
    });

    const avgWaitRow = rows.find(
      (r) => r.section === 'waitTime' && r.label === 'avg_wait_min',
    );
    const overSlaRow = rows.find(
      (r) => r.section === 'waitTime' && r.label === 'over_sla_pct',
    );

    return {
      daily: Number(dailyRow?.value ?? 0),
      mtd: Number(mtdRow?.value ?? 0),
      byTriage,
      byHour,
      waitTime: {
        avgWaitMin: avgWaitRow?.value != null ? Number(avgWaitRow.value) : null,
        overSlaPct: overSlaRow?.value != null ? Number(overSlaRow.value) : null,
      },
    };
  }

  /* ──────────────────────────────────────────────
     3. IPD
     ────────────────────────────────────────────── */

  async findIPD(dto: SearchDashboardDto): Promise<ResponseIpdDto> {
    const datePicker = dto.datePicker || dayjs().format('YYYY-MM-DD');
    const monthStart = dayjs(datePicker).startOf('month').format('YYYY-MM-DD');

    const rows = await this.prisma.$queryRaw<IpdSummaryRow[]>`
      SELECT 'currentAdmitted' AS section, NULL AS label, CAST(COUNT(i.an) AS CHAR) AS value
      FROM ipt i
      JOIN ward w ON w.ward = i.ward
      WHERE i.dchdate IS NULL
        AND w.ward_active = 'Y'
        AND w.ward NOT IN (${Prisma.join(EXCLUDED_WARD_NAMES)})

      UNION ALL

      SELECT 'newAdmitToday' AS section, NULL AS label, CAST(COUNT(i.an) AS CHAR) AS value
      FROM ipt i
      JOIN ward w ON w.ward = i.ward
      WHERE i.regdate = ${datePicker}
        AND w.ward_active = 'Y'
        AND w.ward NOT IN (${Prisma.join(EXCLUDED_WARD_NAMES)})

      UNION ALL

      SELECT 'newAdmitMtd' AS section, NULL AS label, CAST(COUNT(i.an) AS CHAR) AS value
      FROM ipt i
      JOIN ward w ON w.ward = i.ward
      WHERE i.regdate BETWEEN ${monthStart} AND ${datePicker}
        AND w.ward_active = 'Y'
        AND w.ward NOT IN (${Prisma.join(EXCLUDED_WARD_NAMES)})

      UNION ALL

      SELECT 'avgLos' AS section, NULL AS label, CAST(
          AVG(
              COALESCE(
                  NULLIF(s.los, 0),
                  DATEDIFF(i.dchdate, i.regdate)
              )
          ) AS CHAR
      ) AS value
      FROM ipt i
      LEFT JOIN an_stat s ON s.an = i.an
      WHERE i.dchdate = ${datePicker}
    `;

    const currentCensusRow = rows.find((r) => r.section === 'currentAdmitted');
    const newTodayRow = rows.find((r) => r.section === 'newAdmitToday');
    const newMtdRow = rows.find((r) => r.section === 'newAdmitMtd');
    const avgLosRow = rows.find((r) => r.section === 'avgLos');

    return {
      currentCensus: Number(currentCensusRow?.value ?? 0),
      newToday: Number(newTodayRow?.value ?? 0),
      newMtd: Number(newMtdRow?.value ?? 0),
      avgLosDays: avgLosRow?.value != null ? Number(avgLosRow.value) : null,
    };
  }

  /* ──────────────────────────────────────────────
     4. Bed Capacity & Occupancy
     ────────────────────────────────────────────── */

  async findBedSummary(): Promise<ResponseBedDto> {
    const rows = await this.prisma.$queryRaw<BedSummaryRow[]>`
      SELECT 'capacity' AS section, NULL AS ward_code, NULL AS ward_label,
             CAST(SUM(COALESCE(w.bedcount, 0)) AS CHAR) AS value1,
             NULL AS value2
      FROM ward w
      WHERE w.ward_active = 'Y'
        AND w.ward NOT IN (${Prisma.join(EXCLUDED_WARD_NAMES)})

      UNION ALL

      SELECT 'occupied' AS section, NULL AS ward_code, NULL AS ward_label,
             CAST(COUNT(i.an) AS CHAR) AS value1,
             NULL AS value2
      FROM ipt i
      JOIN ward w ON w.ward = i.ward
      WHERE i.dchdate IS NULL
        AND w.ward_active = 'Y'
        AND w.ward NOT IN (${Prisma.join(EXCLUDED_WARD_NAMES)})

      UNION ALL

      SELECT 'byWard' AS section,
             CAST(w.ward AS CHAR) AS ward_code,
             w.name AS ward_label,
             CAST(COALESCE(w.bedcount, 0) AS CHAR) AS value1,
             CAST(COUNT(CASE WHEN i.dchdate IS NULL THEN i.an END) AS CHAR) AS value2
      FROM ward w
      LEFT JOIN ipt i ON i.ward = w.ward
      WHERE w.ward_active = 'Y'
        AND w.ward NOT IN (${Prisma.join(EXCLUDED_WARD_NAMES)})
      GROUP BY w.ward, w.name, w.bedcount
    `;

    const capacityRow = rows.find((r) => r.section === 'capacity');
    const occupiedRow = rows.find((r) => r.section === 'occupied');
    const byWardRows = rows
      .filter((r) => r.section === 'byWard')
      .sort((a, b) => (a.ward_label ?? '').localeCompare(b.ward_label ?? ''));

    const capacity = Number(capacityRow?.value1 ?? 0);
    const occupied = Number(occupiedRow?.value1 ?? 0);

    const byWard = byWardRows.map((r) => {
      const bedCount = Number(r.value1 ?? 0);
      const occupiedCount = Number(r.value2 ?? 0);
      return {
        wardCode: r.ward_code ?? '',
        wardLabel: r.ward_label ?? '',
        bedCount,
        occupiedCount,
        vacant: bedCount - occupiedCount,
        occupancyPct:
          bedCount > 0 ? Math.round((occupiedCount / bedCount) * 1000) / 10 : 0,
      };
    });

    return {
      capacity,
      occupied,
      vacant: capacity - occupied,
      occupancyPct:
        capacity > 0 ? Math.round((occupied / capacity) * 1000) / 10 : 0,
      byWard,
    };
  }

  /* ──────────────────────────────────────────────
     5. OPD Service Time
     ────────────────────────────────────────────── */

  async findOpdServiceTime(
    dto: SearchDashboardDto,
  ): Promise<ResponseOPDServiceTimeDto> {
    const datePicker = dto.datePicker || dayjs().format('YYYY-MM-DD');

    const rows = await this.prisma.$queryRaw<ResponseOPDServiceTimeDto[]>(
      Prisma.sql`
        SELECT
            /* ลงทะเบียน -> ซักประวัติ */
            AVG(CASE WHEN o.vsttime IS NOT NULL AND st.service4 IS NOT NULL
                          AND st.service4 >= o.vsttime
                     THEN TIMESTAMPDIFF(MINUTE, o.vsttime, st.service4) END)  AS reg_to_hx_avg,

            /* รอพบแพทย์ (service4 -> service5) */
            AVG(CASE WHEN st.service4 IS NOT NULL AND st.service5 IS NOT NULL
                          AND st.service5 >= st.service4
                     THEN TIMESTAMPDIFF(MINUTE, st.service4, st.service5) END) AS wait_doctor_avg,

            /* พบแพทย์ (service5 -> service12) */
            AVG(CASE WHEN st.service5 IS NOT NULL AND st.service12 IS NOT NULL
                          AND st.service12 >= st.service5
                     THEN TIMESTAMPDIFF(MINUTE, st.service5, st.service12) END) AS doctor_time_avg,

            /* รอรับยา (service12 -> service16) */
            AVG(CASE WHEN st.service12 IS NOT NULL AND st.service16 IS NOT NULL
                          AND st.service16 >= st.service12
                     THEN TIMESTAMPDIFF(MINUTE, st.service12, st.service16) END) AS wait_rx_avg,

            /* รวมช่วงบริการ (service4 -> service16) */
            AVG(CASE WHEN st.service4 IS NOT NULL AND st.service16 IS NOT NULL
                          AND st.service16 >= st.service4
                     THEN TIMESTAMPDIFF(MINUTE, st.service4, st.service16) END) AS total_service_avg

        FROM ovst o
        LEFT JOIN service_time st ON st.vn = o.vn AND st.vstdate = o.vstdate
        WHERE o.vstdate = ${datePicker};
      `,
    );

    const row = rows[0];

    return {
      reg_to_hx_avg: row?.reg_to_hx_avg ?? 0,
      wait_doctor_avg: row?.wait_doctor_avg ?? 0,
      doctor_time_avg: row?.doctor_time_avg ?? 0,
      wait_rx_avg: row?.wait_rx_avg ?? 0,
      total_service_avg: row?.total_service_avg ?? 0,
    };
  }

  /* ──────────────────────────────────────────────
     6. Finance
     ────────────────────────────────────────────── */

  async findFinanceDashboard(
    dto: SearchDashboardDto,
  ): Promise<ResponseFinanceDashboardDto> {
    const datePicker = dto.datePicker || dayjs().format('YYYY-MM-DD');
    const [
      opdCostRows,
      opdCashRows,
      ipdCostRows,
      ipdCashRows,
      erCostRows,
      erCashRows,
      revenueSummaryRows,
    ] = await Promise.all([
      // ต้นทุน/รายรับ OPD วันนี้
      this.prisma.$queryRaw<ResponseCostDto[]>(
        Prisma.sql`
            SELECT COALESCE(SUM(v.income), 0) AS total_cost
            FROM ovst o
            LEFT JOIN vn_stat v ON o.vn = v.vn
            WHERE o.vstdate = ${datePicker}
              AND o.an IS NULL
              AND o.vsttime BETWEEN '00:00:00' AND '23:59:59';
          `,
      ),

      // เงินสดรับ OPD วันนี้
      this.prisma.$queryRaw<ResponseCashAmountDto[]>(
        Prisma.sql`
            SELECT COALESCE(SUM(x.bill_amount), 0) AS cash_amount
            FROM (
                SELECT DISTINCT r.rcpno, r.bill_amount
                FROM ovst o
                INNER JOIN rcpt_print_detail rp ON o.vn = rp.vn
                INNER JOIN rcpt_print r ON rp.rcpno = r.rcpno
                WHERE o.vstdate = ${datePicker}
                  AND o.an IS NULL
                  AND o.vsttime BETWEEN '00:00:00' AND '23:59:59'
            ) x;
          `,
      ),

      // ต้นทุน/รายรับ IPD (จำหน่ายวันนี้)
      this.prisma.$queryRaw<ResponseCostDto[]>(
        Prisma.sql`
            SELECT COALESCE(SUM(v.income), 0) AS total_cost
            FROM ipt o
            LEFT JOIN an_stat v ON o.an = v.an
            WHERE o.dchdate = ${datePicker};
          `,
      ),

      // เงินสดรับ IPD (จำหน่ายวันนี้)
      this.prisma.$queryRaw<ResponseCashAmountDto[]>(
        Prisma.sql`
            SELECT COALESCE(SUM(x.bill_amount), 0) AS cash_amount
            FROM (
                SELECT DISTINCT r.rcpno, r.bill_amount
                FROM ipt o
                INNER JOIN rcpt_print_detail rp ON o.an = rp.vn
                INNER JOIN rcpt_print r ON rp.rcpno = r.rcpno
                WHERE o.dchdate = ${datePicker}
            ) x;
          `,
      ),

      // ต้นทุน/รายรับ ER วันนี้ — ใช้ er_regist join vn_stat แบบเดียวกับ er_rev_million ด้านล่าง
      // แต่กรองเฉพาะวันนี้แทนที่จะเป็นสะสม 30 วัน
      this.prisma.$queryRaw<ResponseCostDto[]>(
        Prisma.sql`
            SELECT COALESCE(SUM(v.income), 0) AS total_cost
            FROM er_regist er
            JOIN vn_stat v ON v.vn = er.vn
            WHERE er.vstdate = ${datePicker}
              AND er.er_depcode = ${ER_DEPCODE};
          `,
      ),

      // เงินสดรับ ER วันนี้ — join er_regist.vn เข้ากับใบเสร็จเหมือน OPD/IPD
      this.prisma.$queryRaw<ResponseCashAmountDto[]>(
        Prisma.sql`
            SELECT COALESCE(SUM(x.bill_amount), 0) AS cash_amount
            FROM (
                SELECT DISTINCT r.rcpno, r.bill_amount
                FROM er_regist er
                INNER JOIN rcpt_print_detail rp ON er.vn = rp.vn
                INNER JOIN rcpt_print r ON rp.rcpno = r.rcpno
                WHERE er.vstdate = ${datePicker}
                  AND er.er_depcode = ${ER_DEPCODE}
            ) x;
          `,
      ),

      // รายรับรวม 30 วัน (OPD + IPD + ER) — ล้านบาท
      this.prisma.$queryRaw<ResponseRevenueSummaryDto[]>(
        Prisma.sql`
            SELECT
                ROUND(COALESCE((
                    SELECT SUM(income) FROM vn_stat
                    WHERE vstdate BETWEEN DATE_SUB(${datePicker}, INTERVAL 30 DAY) AND ${datePicker}
                ), 0) / 1000000.0, 2) AS opd_rev_million,
  
                ROUND(COALESCE((
                    SELECT SUM(income) FROM an_stat
                    WHERE dchdate BETWEEN DATE_SUB(${datePicker}, INTERVAL 30 DAY) AND ${datePicker}
                ), 0) / 1000000.0, 2) AS ipd_rev_million,
  
                ROUND(COALESCE((
                    SELECT SUM(v.income) FROM er_regist er
                    JOIN vn_stat v ON v.vn = er.vn
                    WHERE er.vstdate BETWEEN DATE_SUB(${datePicker}, INTERVAL 30 DAY) AND ${datePicker}
                      AND er.er_depcode = ${ER_DEPCODE}
                ), 0) / 1000000.0, 2) AS er_rev_million;
          `,
      ),
    ]);

    const opdCost = opdCostRows[0] ?? { total_cost: 0 };
    const opdCash = opdCashRows[0] ?? { cash_amount: 0 };
    const ipdCost = ipdCostRows[0] ?? { total_cost: 0 };
    const ipdCash = ipdCashRows[0] ?? { cash_amount: 0 };
    const erCost = erCostRows[0] ?? { total_cost: 0 };
    const erCash = erCashRows[0] ?? { cash_amount: 0 };
    const revenueSummary = revenueSummaryRows[0] ?? {
      opd_rev_million: 0,
      ipd_rev_million: 0,
      er_rev_million: 0,
    };

    // รายได้รวมทั้งหมด = OPD + IPD + ER
    const totalRevMillion =
      Number(revenueSummary.opd_rev_million) +
      Number(revenueSummary.ipd_rev_million) +
      Number(revenueSummary.er_rev_million);

    return {
      opd_total_cost: opdCost.total_cost,
      opd_cash_amount: opdCash.cash_amount,
      ipd_total_cost: ipdCost.total_cost,
      ipd_cash_amount: ipdCash.cash_amount,
      er_total_cost: erCost.total_cost,
      er_cash_amount: erCash.cash_amount,
      opd_rev_million: revenueSummary.opd_rev_million,
      ipd_rev_million: revenueSummary.ipd_rev_million,
      er_rev_million: revenueSummary.er_rev_million,
      total_rev_million: Math.round(totalRevMillion * 100) / 100,
    };
  }

  /* ──────────────────────────────────────────────
     7. Quality — Readmission Rate
     ────────────────────────────────────────────── */

  async findReadmitRate28Days(
    dto: SearchDashboardDto,
  ): Promise<ResponseReadmitRateDto> {
    const datePicker = dto.datePicker || dayjs().format('YYYY-MM-DD');

    const rows = await this.prisma.$queryRaw<ResponseReadmitRateDto[]>(
      Prisma.sql`
        SELECT
            ROUND(
                COUNT(DISTINCT i1.an) / NULLIF(COUNT(DISTINCT i2.an), 0) * 100, 1
            ) AS readmit_rate_pct
        FROM ipt i2
        LEFT JOIN ipt i1
            ON  i1.hn = i2.hn
            AND i1.an != i2.an
            AND i1.regdate > i2.dchdate
            AND DATEDIFF(i1.regdate, i2.dchdate) <= 28
        WHERE i2.dchdate BETWEEN DATE_SUB(${datePicker}, INTERVAL 90 DAY) AND ${datePicker};
      `,
    );

    return rows[0] ?? { readmit_rate_pct: null };
  }

  /* ──────────────────────────────────────────────
     8. Monthly Volume (Fiscal Year)
     ────────────────────────────────────────────── */

//   async findMonthlyStats(
//     dto: SearchDashboardDto,
//   ): Promise<ResponseMonthlyStatsDto> {
//     const now = new Date();
//     // ตั้งแต่ ต.ค. นับเป็นปีงบถัดไป (getMonth(): 0 = ม.ค., 9 = ต.ค.)
//     const currentFiscalYear =
//       now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear();
    
//     const financialYear = dto.financialYear ?? currentFiscalYear;
//     const { fyStart, fyEnd } = getFiscalYearRange(financialYear);

//     const toRows = (
//       rows: { ym: string; n: unknown }[],
//     ): ResponseMonthlyStatDto[] =>
//       rows.map((r) => ({ ym: r.ym, n: Number(r.n) }));

//     // const [opdRaw, ipdRaw, erRaw, revenueRaw] = await Promise.all([
//     //   this.prisma.$queryRaw<{ ym: string; n: unknown }[]>(
//     //     Prisma.sql`
//     //       SELECT DATE_FORMAT(vstdate, '%Y-%m') AS ym, COUNT(*) AS n
//     //       FROM ovst
//     //       WHERE vstdate BETWEEN ${fyStart} AND ${fyEnd}
//     //       GROUP BY DATE_FORMAT(vstdate, '%Y-%m');
//     //     `,
//     //   ),

//     //   this.prisma.$queryRaw<{ ym: string; n: unknown }[]>(
//     //     Prisma.sql`
//     //       SELECT DATE_FORMAT(regdate, '%Y-%m') AS ym, COUNT(*) AS n
//     //       FROM ipt
//     //       WHERE regdate BETWEEN ${fyStart} AND ${fyEnd}
//     //       GROUP BY DATE_FORMAT(regdate, '%Y-%m');
//     //     `,
//     //   ),

//     //   this.prisma.$queryRaw<{ ym: string; n: unknown }[]>(
//     //     Prisma.sql`
//     //       SELECT DATE_FORMAT(vstdate, '%Y-%m') AS ym, COUNT(*) AS n
//     //       FROM er_regist
//     //       WHERE vstdate BETWEEN ${fyStart} AND ${fyEnd}
//     //         AND er_depcode = ${ER_DEPCODE}
//     //       GROUP BY DATE_FORMAT(vstdate, '%Y-%m');
//     //     `,
//     //   ),

//     //   this.prisma.$queryRaw<{ ym: string; n: unknown }[]>(
//     //     Prisma.sql`
//     //       SELECT DATE_FORMAT(vstdate, '%Y-%m') AS ym, ROUND(SUM(income), 2) AS n
//     //       FROM vn_stat
//     //       WHERE vstdate BETWEEN ${fyStart} AND ${fyEnd}
//     //       GROUP BY DATE_FORMAT(vstdate, '%Y-%m');
//     //     `,
//     //   ),
//     // ]);
// // ตัดเดือนปัจจุบันออก: เอาเฉพาะข้อมูลก่อนวันที่ 1 ของเดือนนี้
// //  const beforeCurrentMonth = Prisma.sql`DATE_FORMAT(CURDATE(), '%Y-%m-01')`;
// console.log(fyStart)
// const [opdRaw, ipdRaw, erRaw, revenueRaw] = await Promise.all([
//   this.prisma.$queryRaw<{ ym: string; n: unknown }[]>(
//     Prisma.sql`
//       SELECT DATE_FORMAT(vstdate, '%Y-%m') AS ym, COUNT(*) AS n
//       FROM ovst
//       WHERE vstdate BETWEEN ${fyStart} AND ${fyEnd}
//       AND vstdate < DATE_FORMAT(CURDATE(), '%Y-%m-01')
//       GROUP BY DATE_FORMAT(vstdate, '%Y-%m');
//     `,
//   ),

//   this.prisma.$queryRaw<{ ym: string; n: unknown }[]>(
//     Prisma.sql`
//       SELECT DATE_FORMAT(regdate, '%Y-%m') AS ym, COUNT(*) AS n
//       FROM ipt
//       WHERE regdate BETWEEN ${fyStart} AND ${fyEnd}
//       AND vstdate < DATE_FORMAT(CURDATE(), '%Y-%m-01')
//       GROUP BY DATE_FORMAT(regdate, '%Y-%m');
//     `,
//   ),

//   this.prisma.$queryRaw<{ ym: string; n: unknown }[]>(
//     Prisma.sql`
//       SELECT DATE_FORMAT(vstdate, '%Y-%m') AS ym, COUNT(*) AS n
//       FROM er_regist
//       WHERE vstdate BETWEEN ${fyStart} AND ${fyEnd}
//       AND vstdate < DATE_FORMAT(CURDATE(), '%Y-%m-01')
//         AND er_depcode = ${ER_DEPCODE}
//       GROUP BY DATE_FORMAT(vstdate, '%Y-%m');
//     `,
//   ),

//   this.prisma.$queryRaw<{ ym: string; n: unknown }[]>(
//     Prisma.sql`
//       SELECT DATE_FORMAT(vstdate, '%Y-%m') AS ym, ROUND(SUM(income), 2) AS n
//       FROM vn_stat
//       WHERE vstdate BETWEEN ${fyStart} AND ${fyEnd}
//       AND vstdate < DATE_FORMAT(CURDATE(), '%Y-%m-01')
//       GROUP BY DATE_FORMAT(vstdate, '%Y-%m');
//     `,
//   ),
// ]);
// // const [opdRaw, ipdRaw, erRaw, revenueRaw] = await Promise.all([
// //   this.prisma.$queryRaw<{ ym: string; n: unknown }[]>(
// //     Prisma.sql`
// //       SELECT DATE_FORMAT(vstdate, '%Y-%m') AS ym, COUNT(*) AS n
// //       FROM ovst
// //       WHERE vstdate BETWEEN ${fyStart} AND ${fyEnd}
// //         AND vstdate < ${beforeCurrentMonth}
// //       GROUP BY DATE_FORMAT(vstdate, '%Y-%m');
// //     `,
// //   ),

// //   this.prisma.$queryRaw<{ ym: string; n: unknown }[]>(
// //     Prisma.sql`
// //       SELECT DATE_FORMAT(regdate, '%Y-%m') AS ym, COUNT(*) AS n
// //       FROM ipt
// //       WHERE regdate BETWEEN ${fyStart} AND ${fyEnd}
// //         AND regdate < ${beforeCurrentMonth}
// //       GROUP BY DATE_FORMAT(regdate, '%Y-%m');
// //     `,
// //   ),

// //   this.prisma.$queryRaw<{ ym: string; n: unknown }[]>(
// //     Prisma.sql`
// //       SELECT DATE_FORMAT(vstdate, '%Y-%m') AS ym, COUNT(*) AS n
// //       FROM er_regist
// //       WHERE vstdate BETWEEN ${fyStart} AND ${fyEnd}
// //         AND vstdate < ${beforeCurrentMonth}
// //         AND er_depcode = ${ER_DEPCODE}
// //       GROUP BY DATE_FORMAT(vstdate, '%Y-%m');
// //     `,
// //   ),

// //   this.prisma.$queryRaw<{ ym: string; n: unknown }[]>(
// //     Prisma.sql`
// //       SELECT DATE_FORMAT(vstdate, '%Y-%m') AS ym, ROUND(SUM(income), 2) AS n
// //       FROM vn_stat
// //       WHERE vstdate BETWEEN ${fyStart} AND ${fyEnd}
// //         AND vstdate < ${beforeCurrentMonth}
// //       GROUP BY DATE_FORMAT(vstdate, '%Y-%m');
// //     `,
// //   ),
// // ]);
//     return {
//       opd: toRows(opdRaw),
//       ipd: toRows(ipdRaw),
//       er: toRows(erRaw),
//       revenue: toRows(revenueRaw),
//     };
//   }
async findMonthlyStats(
  dto: SearchDashboardDto,
): Promise<ResponseMonthlyStatsDto> {
  const now = new Date();
  // ตั้งแต่ ต.ค. นับเป็นปีงบถัดไป (getMonth(): 0 = ม.ค., 9 = ต.ค.)
  const currentFiscalYear =
    now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear();

  const financialYear = dto.financialYear ?? currentFiscalYear;
  const { fyStart, fyEnd } = getFiscalYearRange(financialYear);

  const toRows = (
    rows: { ym: string; n: unknown }[],
  ): ResponseMonthlyStatDto[] =>
    rows.map((r) => ({ ym: r.ym, n: Number(r.n) }));

  // ตัดเดือนปัจจุบันออก: เอาเฉพาะข้อมูลก่อนวันที่ 1 ของเดือนนี้
  const [opdRaw, ipdRaw, erRaw, revenueRaw] = await Promise.all([
    this.prisma.$queryRaw<{ ym: string; n: unknown }[]>(
      Prisma.sql`
        SELECT DATE_FORMAT(vstdate, '%Y-%m') AS ym, COUNT(*) AS n
        FROM ovst
        WHERE vstdate BETWEEN ${fyStart} AND ${fyEnd}
          AND vstdate < DATE_FORMAT(CURDATE(), '%Y-%m-01')
        GROUP BY DATE_FORMAT(vstdate, '%Y-%m')
        ORDER BY ym;
      `,
    ),

    this.prisma.$queryRaw<{ ym: string; n: unknown }[]>(
      Prisma.sql`
        SELECT DATE_FORMAT(regdate, '%Y-%m') AS ym, COUNT(*) AS n
        FROM ipt
        WHERE regdate BETWEEN ${fyStart} AND ${fyEnd}
          AND regdate < DATE_FORMAT(CURDATE(), '%Y-%m-01')
        GROUP BY DATE_FORMAT(regdate, '%Y-%m')
        ORDER BY ym;
      `,
    ),

    this.prisma.$queryRaw<{ ym: string; n: unknown }[]>(
      Prisma.sql`
        SELECT DATE_FORMAT(vstdate, '%Y-%m') AS ym, COUNT(*) AS n
        FROM er_regist
        WHERE vstdate BETWEEN ${fyStart} AND ${fyEnd}
          AND vstdate < DATE_FORMAT(CURDATE(), '%Y-%m-01')
          AND er_depcode = ${ER_DEPCODE}
        GROUP BY DATE_FORMAT(vstdate, '%Y-%m')
        ORDER BY ym;
      `,
    ),

    this.prisma.$queryRaw<{ ym: string; n: unknown }[]>(
      Prisma.sql`
        SELECT DATE_FORMAT(vstdate, '%Y-%m') AS ym, ROUND(SUM(income), 2) AS n
        FROM vn_stat
        WHERE vstdate BETWEEN ${fyStart} AND ${fyEnd}
          AND vstdate < DATE_FORMAT(CURDATE(), '%Y-%m-01')
        GROUP BY DATE_FORMAT(vstdate, '%Y-%m')
        ORDER BY ym;
      `,
    ),
  ]);

  return {
    opd: toRows(opdRaw),
    ipd: toRows(ipdRaw),
    er: toRows(erRaw),
    revenue: toRows(revenueRaw),
  };
}
  /* ──────────────────────────────────────────────
     9. Top Departments (30 days)
     ────────────────────────────────────────────── */

  async findTopDepartments30d(
    dto: SearchDashboardDto,
  ): Promise<TopDepartmentDto[]> {
    const businessDate = dto.datePicker || dayjs().format('YYYY-MM-DD');
    const since = dayjs(businessDate).subtract(30, 'day').format('YYYY-MM-DD');

    const rows = await this.prisma.$queryRaw<
      { dept_name: string; pt_count: bigint }[]
    >`
      SELECT
          COALESCE(s.name, 'อายุรกรรม') AS dept_name,
          COUNT(o.vn)                    AS pt_count
      FROM ovst o
      LEFT JOIN spclty s ON s.spclty = o.spclty
      WHERE o.vstdate BETWEEN ${since} AND ${businessDate}
      GROUP BY s.name
      ORDER BY pt_count DESC
      LIMIT 5
    `;

    return rows.map((r) => ({
      departmentName: r.dept_name,
      patientCount: Number(r.pt_count),
    }));
  }
}
