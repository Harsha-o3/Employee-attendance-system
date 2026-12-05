import { prisma } from "../config/database";
import { HttpError } from "../utils/http-error";

const attendanceStatuses = ["PRESENT", "ABSENT", "HALF_DAY", "LATE", "ON_LEAVE", "HOLIDAY", "WEEK_OFF"] as const;
type AttendanceTotals = Record<"present" | "absent" | "halfDay" | "late" | "leave" | "holiday" | "weekOff" | "workedMinutes" | "overtimeMinutes", number>;

function emptyAttendanceTotals(): AttendanceTotals {
  return {
    present: 0, absent: 0, halfDay: 0, late: 0, leave: 0, holiday: 0, weekOff: 0,
    workedMinutes: 0, overtimeMinutes: 0
  };
}

export function getMonthPeriod(value: unknown): { month: string; start: Date; end: Date } {
  const month = typeof value === "string" ? value : new Date().toISOString().slice(0, 7);
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) throw new HttpError(400, "VALIDATION_ERROR", "Month must use YYYY-MM.");
  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  if (monthNumber < 1 || monthNumber > 12) {
    throw new HttpError(400, "VALIDATION_ERROR", "Month must be a valid calendar month.");
  }
  return {
    month,
    start: new Date(Date.UTC(year, monthNumber - 1, 1)),
    end: new Date(Date.UTC(year, monthNumber, 0))
  };
}

export function getDateRange(fromValue: unknown, toValue: unknown) {
  const today = new Date();
  const todayKey = today.toISOString().slice(0, 10);
  const from = typeof fromValue === "string" ? fromValue : `${todayKey.slice(0, 4)}-01-01`;
  const to = typeof toValue === "string" ? toValue : todayKey;
  const validDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  if (!validDate(from) || !validDate(to)) {
    throw new HttpError(400, "VALIDATION_ERROR", "Date filters must use valid YYYY-MM-DD values.");
  }
  const start = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(`${to}T00:00:00.000Z`);
  if (start > end) throw new HttpError(400, "VALIDATION_ERROR", "The start date must not be after the end date.");
  return { from, to, start, end };
}

export async function getAttendanceReport(monthValue: unknown) {
  const { month, start, end } = getMonthPeriod(monthValue);
  const [records, activeEmployees, overrides] = await Promise.all([
    prisma.attendanceRecord.findMany({
      where: { attendanceDate: { gte: start, lte: end } },
      include: {
        employee: {
          include: {
            department: true,
            exitHistory: { orderBy: [{ exitDate: "desc" }, { recordedAt: "desc" }], take: 1 }
          }
        }
      },
      orderBy: [{ employee: { fullName: "asc" } }, { attendanceDate: "asc" }]
    }),
    prisma.employee.findMany({
      where: {
        employmentStatus: "ACTIVE",
        OR: [{ dateOfJoining: null }, { dateOfJoining: { lte: end } }]
      },
      include: {
        department: true,
        exitHistory: { orderBy: [{ exitDate: "desc" }, { recordedAt: "desc" }], take: 1 }
      },
      orderBy: [{ fullName: "asc" }, { employeeCode: "asc" }]
    }),
    prisma.workCalendarOverride.findMany({ where: { calendarDate: { gte: start, lte: end } } })
  ]);
  const employeeMap = new Map(activeEmployees.map((employee) => [employee.id, employee]));
  for (const record of records) employeeMap.set(record.employeeId, record.employee);
  const overrideMap = new Map(overrides.map((override) => [override.calendarDate.toISOString().slice(0, 10), override.dayType]));
  let workingDays = 0;
  for (let day = 1; day <= end.getUTCDate(); day++) {
    const date = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), day));
    const type = overrideMap.get(date.toISOString().slice(0, 10)) ?? (date.getUTCDay() === 0 ? "WEEK_OFF" : "WORKING");
    if (type === "WORKING") workingDays++;
  }

  const recordsByEmployee = new Map<string, typeof records>();
  for (const record of records) {
    const employeeRecords = recordsByEmployee.get(record.employeeId) ?? [];
    employeeRecords.push(record);
    recordsByEmployee.set(record.employeeId, employeeRecords);
  }
  const employees = [...employeeMap.values()].map((employee) => {
    const totals = emptyAttendanceTotals();
    for (const record of recordsByEmployee.get(employee.id) ?? []) {
      totals.workedMinutes += record.workedMinutes;
      totals.overtimeMinutes += record.overtimeMinutes;
      switch (record.status) {
        case "PRESENT": totals.present++; break;
        case "ABSENT": totals.absent++; break;
        case "HALF_DAY": totals.halfDay++; break;
        case "LATE": totals.late++; break;
        case "ON_LEAVE": totals.leave++; break;
        case "HOLIDAY": totals.holiday++; break;
        case "WEEK_OFF": totals.weekOff++; break;
      }
    }
    const employmentStart = employee.dateOfJoining && employee.dateOfJoining > start ? employee.dateOfJoining : start;
    const employmentEnd = employee.employmentStatus === "EXITED"
      ? employee.exitHistory[0]?.exitDate ?? end
      : end;
    let employeeWorkingDays = 0;
    for (let day = 1; day <= end.getUTCDate(); day++) {
      const date = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), day));
      if (date < employmentStart || date > employmentEnd) continue;
      const type = overrideMap.get(date.toISOString().slice(0, 10)) ?? (date.getUTCDay() === 0 ? "WEEK_OFF" : "WORKING");
      if (type === "WORKING") employeeWorkingDays++;
    }
    return {
      id: employee.id,
      employeeCode: employee.employeeCode,
      fullName: employee.fullName,
      employmentCategory: employee.employmentCategory,
      department: employee.department?.name ?? "Unassigned",
      workingDays: employeeWorkingDays,
      totals
    };
  }).sort((left, right) => left.fullName.localeCompare(right.fullName));
  const summary = emptyAttendanceTotals();
  for (const employee of employees) {
    for (const status of attendanceStatuses) {
      const key = status === "ON_LEAVE" ? "leave" : status === "HALF_DAY" ? "halfDay" : status === "WEEK_OFF" ? "weekOff" : status.toLowerCase() as keyof AttendanceTotals;
      summary[key] += employee.totals[key];
    }
    summary.workedMinutes += employee.totals.workedMinutes;
    summary.overtimeMinutes += employee.totals.overtimeMinutes;
  }
  return { month, workingDays, summary, employees };
}

export async function getExitReport(fromValue: unknown, toValue: unknown) {
  const range = getDateRange(fromValue, toValue);
  const exits = await prisma.employeeExit.findMany({
    where: { exitDate: { gte: range.start, lte: range.end } },
    include: {
      employee: {
        select: {
          id: true,
          employeeCode: true,
          fullName: true,
          gender: true,
          employmentCategory: true,
          department: { select: { name: true } }
        }
      }
    },
    orderBy: [{ exitDate: "desc" }, { recordedAt: "desc" }]
  });
  return {
    from: range.from,
    to: range.to,
    total: exits.length,
    exits: exits.map((exit) => ({
      id: exit.id,
      exitDate: exit.exitDate.toISOString().slice(0, 10),
      reason: exit.reason,
      notes: exit.notes,
      employee: {
        ...exit.employee,
        department: exit.employee.department?.name ?? "Unassigned"
      }
    }))
  };
}

export async function getShiftReport(monthValue: unknown) {
  const { month, start, end } = getMonthPeriod(monthValue);
  const [shifts, records] = await Promise.all([
    prisma.shift.findMany({ orderBy: { name: "asc" } }),
    prisma.attendanceRecord.findMany({
      where: { attendanceDate: { gte: start, lte: end } },
      select: {
        employeeId: true,
        status: true,
        workedMinutes: true,
        overtimeMinutes: true,
        lateMinutes: true,
        shiftId: true,
        shift: { select: { id: true, name: true, code: true } }
      }
    })
  ]);
  const groupMap = new Map<string, {
    shiftId: string | null;
    shift: string;
    code: string;
    employees: Set<string>;
    records: number;
    late: number;
    absent: number;
    workedMinutes: number;
    overtimeMinutes: number;
  }>();
  for (const shift of shifts) {
    groupMap.set(shift.id, {
      shiftId: shift.id, shift: shift.name, code: shift.code, employees: new Set(),
      records: 0, late: 0, absent: 0, workedMinutes: 0, overtimeMinutes: 0
    });
  }
  for (const record of records) {
    const key = record.shiftId ?? "unassigned";
    const group = groupMap.get(key) ?? {
      shiftId: record.shiftId,
      shift: record.shift?.name ?? "Unassigned",
      code: record.shift?.code ?? "",
      employees: new Set<string>(),
      records: 0,
      late: 0,
      absent: 0,
      workedMinutes: 0,
      overtimeMinutes: 0
    };
    group.employees.add(record.employeeId);
    group.records++;
    if (record.status === "LATE" || record.lateMinutes > 0) group.late++;
    if (record.status === "ABSENT") group.absent++;
    group.workedMinutes += record.workedMinutes;
    group.overtimeMinutes += record.overtimeMinutes;
    groupMap.set(key, group);
  }
  const reportShifts = [...groupMap.values()].map(({ employees, ...group }) => ({
    ...group,
    employeeCount: employees.size
  }));
  return {
    month,
    shifts: reportShifts,
    summary: {
      records: reportShifts.reduce((sum, shift) => sum + shift.records, 0),
      late: reportShifts.reduce((sum, shift) => sum + shift.late, 0),
      absent: reportShifts.reduce((sum, shift) => sum + shift.absent, 0),
      workedMinutes: reportShifts.reduce((sum, shift) => sum + shift.workedMinutes, 0),
      overtimeMinutes: reportShifts.reduce((sum, shift) => sum + shift.overtimeMinutes, 0)
    }
  };
}

export async function getManpowerReport() {
  const [departments, employees] = await Promise.all([
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.employee.findMany({
      where: { employmentStatus: "ACTIVE" },
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        departmentId: true,
        employmentCategory: true,
        gender: true,
        department: { select: { name: true } }
      },
      orderBy: [{ fullName: "asc" }, { employeeCode: "asc" }]
    })
  ]);
  const departmentMap = new Map<string, {
    departmentId: string | null;
    department: string;
    total: number;
    onRole: number;
    offRole: number;
  }>();
  for (const department of departments) {
    departmentMap.set(department.id, {
      departmentId: department.id,
      department: department.name,
      total: 0,
      onRole: 0,
      offRole: 0
    });
  }
  for (const employee of employees) {
    const key = employee.departmentId ?? "unassigned";
    const group = departmentMap.get(key) ?? {
      departmentId: null,
      department: "Unassigned",
      total: 0,
      onRole: 0,
      offRole: 0
    };
    group.total++;
    if (employee.employmentCategory === "ON_ROLE") group.onRole++;
    else group.offRole++;
    departmentMap.set(key, group);
  }
  const genderDistribution = ["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_DISCLOSE"].map((gender) => ({
    gender,
    count: employees.filter((employee) => employee.gender === gender).length
  }));
  return {
    totalEmployees: employees.length,
    departments: [...departmentMap.values()],
    genderDistribution,
    employees: employees.map((employee) => ({
      ...employee,
      department: employee.department?.name ?? "Unassigned"
    }))
  };
}

export async function getReportAnalytics(monthValue: unknown) {
  const [manpower, attendance, shifts] = await Promise.all([
    getManpowerReport(),
    getAttendanceReport(monthValue),
    getShiftReport(monthValue)
  ]);
  return {
    month: attendance.month,
    totalEmployees: manpower.totalEmployees,
    departmentDistribution: manpower.departments.filter((department) => department.total > 0),
    genderDistribution: manpower.genderDistribution,
    attendanceSummary: attendance.summary,
    shiftDistribution: shifts.shifts.filter((shift) => shift.records > 0).map((shift) => ({
      shift: shift.shift,
      records: shift.records,
      late: shift.late,
      overtimeMinutes: shift.overtimeMinutes
    }))
  };
}
