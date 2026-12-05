import { prisma } from "../config/database";

type AttendanceStatus = "PRESENT" | "ABSENT" | "HALF_DAY" | "LATE" | "ON_LEAVE" | "HOLIDAY" | "WEEK_OFF";

export type IntelligenceRecord = {
  employeeId: string;
  month: string;
  status: AttendanceStatus;
};

export type IntelligenceEmployee = {
  id: string;
  employeeCode: string;
  fullName: string;
  departmentId: string | null;
  department: string;
};

type AttendanceCounts = { attended: number; absent: number; late: number; scheduled: number };

function emptyCounts(): AttendanceCounts {
  return { attended: 0, absent: 0, late: 0, scheduled: 0 };
}

function addRecord(counts: AttendanceCounts, record: IntelligenceRecord): void {
  if (!["PRESENT", "LATE", "HALF_DAY", "ABSENT"].includes(record.status)) return;
  counts.scheduled++;
  if (record.status === "ABSENT") counts.absent++;
  else counts.attended++;
  if (record.status === "LATE") counts.late++;
}

function rate(counts: AttendanceCounts): number | null {
  return counts.scheduled === 0 ? null : counts.absent / counts.scheduled;
}

function percentage(value: number | null): number | null {
  return value === null ? null : Math.round(value * 1000) / 10;
}

function linearForecast(values: Array<number | null>): { rate: number | null; confidence: "LOW" | "MEDIUM" | "HIGH" } {
  const points = values.flatMap((value, index) => value === null ? [] : [{ x: index, y: value }]);
  if (points.length === 0) return { rate: null, confidence: "LOW" };
  const averageX = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const averageY = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  const numerator = points.reduce((sum, point) => sum + (point.x - averageX) * (point.y - averageY), 0);
  const denominator = points.reduce((sum, point) => sum + (point.x - averageX) ** 2, 0);
  const slope = denominator === 0 ? 0 : numerator / denominator;
  const next = Math.max(0, Math.min(1, averageY + slope * ((values.length - 1) - averageX + 1)));
  return {
    rate: next,
    confidence: points.length >= 5 ? "HIGH" : points.length >= 3 ? "MEDIUM" : "LOW"
  };
}

export function calculateWorkforceIntelligence(input: {
  months: string[];
  records: IntelligenceRecord[];
  employees: IntelligenceEmployee[];
}) {
  const { months, records, employees } = input;
  const employeeMap = new Map(employees.map((employee) => [employee.id, employee]));
  const monthCounts = new Map(months.map((month) => [month, emptyCounts()]));
  const employeeMonthCounts = new Map<string, AttendanceCounts>();
  const departmentMonthCounts = new Map<string, AttendanceCounts>();
  const activeRecords = records.filter((record) => employeeMap.has(record.employeeId));
  for (const record of activeRecords) {
    const employee = employeeMap.get(record.employeeId);
    if (!employee) continue;
    const overall = monthCounts.get(record.month);
    if (overall) addRecord(overall, record);
    const employeeKey = `${record.employeeId}:${record.month}`;
    const personal = employeeMonthCounts.get(employeeKey) ?? emptyCounts();
    addRecord(personal, record);
    employeeMonthCounts.set(employeeKey, personal);
    const departmentKey = `${employee.department}:${record.month}`;
    const department = departmentMonthCounts.get(departmentKey) ?? emptyCounts();
    addRecord(department, record);
    departmentMonthCounts.set(departmentKey, department);
  }
  const latestMonth = months[months.length - 1] ?? "";
  const departmentNames = [...new Set(employees.map((employee) => employee.department))].sort();

  const monthlyAbsenteeism = months.map((month) => {
    const counts = monthCounts.get(month) ?? emptyCounts();
    return { month, recordedShifts: counts.scheduled, absent: counts.absent, absenteeismRate: percentage(rate(counts)) };
  });
  const overallForecast = linearForecast(monthlyAbsenteeism.map((item) =>
    item.absenteeismRate === null ? null : item.absenteeismRate / 100
  ));

  const departmentAnalysis = departmentNames.map((department) => {
    const members = employees.filter((employee) => employee.department === department);
    const counts = months.reduce((total, month) => {
      const monthCounts = departmentMonthCounts.get(`${department}:${month}`);
      if (monthCounts) {
        total.attended += monthCounts.attended;
        total.absent += monthCounts.absent;
        total.late += monthCounts.late;
        total.scheduled += monthCounts.scheduled;
      }
      return total;
    }, emptyCounts());
    const monthly = months.map((month) => {
      const monthCounts = departmentMonthCounts.get(`${department}:${month}`) ?? emptyCounts();
      return { month, scheduledShifts: monthCounts.scheduled, absentShifts: monthCounts.absent, absenteeismRate: percentage(rate(monthCounts)) };
    });
    const recentRates = monthly.slice(-3).map((item) => item.absenteeismRate).filter((value): value is number => value !== null);
    const predictedAbsenceRate = recentRates.length
      ? recentRates.reduce((sum, value) => sum + value, 0) / recentRates.length / 100
      : null;
    const forecast = linearForecast(monthly.map((item) =>
      item.absenteeismRate === null ? null : item.absenteeismRate / 100
    ));
    const predictedUnavailable = predictedAbsenceRate === null
      ? null
      : Math.round(members.length * predictedAbsenceRate * 10) / 10;

    return {
      department,
      headcount: members.length,
      recordedShifts: counts.scheduled,
      absences: counts.absent,
      absenteeismRate: percentage(rate(counts)),
      lateArrivals: counts.late,
      forecastAbsenteeismRate: percentage(forecast.rate),
      predictedUnavailableEmployees: predictedUnavailable,
      shortageRisk: predictedUnavailable === null
        ? "INSUFFICIENT_DATA" as const
        : predictedUnavailable >= Math.max(1, members.length * 0.1) ? "ELEVATED" as const : "LOW" as const,
      monthlyTrend: monthly
    };
  });

  const departmentRates = new Map(departmentAnalysis.map((department) => [
    department.department,
    department.absenteeismRate === null ? null : department.absenteeismRate / 100
  ]));
  const employeeAnomalies = employees.flatMap((employee) => {
    const personal = employeeMonthCounts.get(`${employee.id}:${latestMonth}`) ?? emptyCounts();
    const personalRate = rate(personal);
    const baseline = departmentRates.get(employee.department) ?? null;
    if (personal.scheduled < 5 || personalRate === null || baseline === null) return [];
    const deviation = personalRate - baseline;
    if (deviation < 0.2 || personalRate < baseline * 2) return [];
    return [{
      employeeId: employee.id,
      employeeCode: employee.employeeCode,
      employeeName: employee.fullName,
      department: employee.department,
      month: months[months.length - 1],
      scheduledShifts: personal.scheduled,
      absences: personal.absent,
      absenteeismRate: percentage(personalRate),
      departmentBaselineRate: percentage(baseline),
      deviationPercentagePoints: percentage(deviation),
      signal: "ABSENTEEISM_ABOVE_DEPARTMENT_BASELINE" as const
    }];
  }).sort((left, right) =>
    (right.deviationPercentagePoints ?? 0) - (left.deviationPercentagePoints ?? 0)
  );

  const forecast = {
    nextMonth: nextMonthKey(months[months.length - 1] ?? new Date().toISOString().slice(0, 7)),
    attendanceRate: percentage(overallForecast.rate === null ? null : 1 - overallForecast.rate),
    absenteeismRate: percentage(overallForecast.rate),
    confidence: overallForecast.confidence,
    historicalMonths: monthlyAbsenteeism.filter((month) => month.absenteeismRate !== null).length,
    explanation: "Linear trend over complete months of recorded scheduled attendance. Forecast is clipped to 0–100%; sparse history is marked low confidence."
  };

  return {
    generatedAt: new Date().toISOString(),
    methodology: {
      name: "Explainable attendance trend analysis",
      anomalyRule: "At least 5 recorded shifts, absenteeism at least 20 percentage points and 2x above department baseline.",
      absenceDefinition: "ABSENT records divided by recorded PRESENT, LATE, HALF_DAY and ABSENT records.",
      limitation: "The forecast estimates attendance patterns from historical records; it is not a staffing-demand plan and cannot identify absences that were never recorded."
    },
    dataCoverage: {
      months,
      employees: employees.length,
      attendanceRecords: activeRecords.length,
      latestCompletedMonth: months[months.length - 1] ?? null,
      latestMonthRecordedShifts: monthCounts.get(latestMonth)?.scheduled ?? 0
    },
    attendanceAnomalies: employeeAnomalies,
    absenteeismTrends: monthlyAbsenteeism,
    departmentAnalysis,
    monthlyForecast: forecast
  };
}

function nextMonthKey(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return new Date().toISOString().slice(0, 7);
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 + 1, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export async function getWorkforceIntelligence(now = new Date()) {
  const currentStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const firstMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 6, 1));
  const months = Array.from({ length: 6 }, (_value, index) => {
    const date = new Date(Date.UTC(firstMonth.getUTCFullYear(), firstMonth.getUTCMonth() + index, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  });
  const [employees, records] = await Promise.all([
    prisma.employee.findMany({
      where: { employmentStatus: "ACTIVE", OR: [{ dateOfJoining: null }, { dateOfJoining: { lt: currentStart } }] },
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        departmentId: true,
        department: { select: { name: true } }
      }
    }),
    prisma.attendanceRecord.findMany({
      where: { attendanceDate: { gte: firstMonth, lt: currentStart } },
      select: { employeeId: true, attendanceDate: true, status: true }
    })
  ]);
  const intelligenceEmployees: IntelligenceEmployee[] = employees.map((employee) => ({
    id: employee.id,
    employeeCode: employee.employeeCode,
    fullName: employee.fullName,
    departmentId: employee.departmentId,
    department: employee.department?.name ?? "Unassigned"
  }));
  const intelligenceRecords: IntelligenceRecord[] = records.map((record) => ({
    employeeId: record.employeeId,
    month: record.attendanceDate.toISOString().slice(0, 7),
    status: record.status
  }));
  return calculateWorkforceIntelligence({ months, records: intelligenceRecords, employees: intelligenceEmployees });
}
