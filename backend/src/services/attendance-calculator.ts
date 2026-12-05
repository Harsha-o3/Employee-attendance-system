export type AttendanceStatus =
  | "PRESENT"
  | "ABSENT"
  | "HALF_DAY"
  | "LATE"
  | "ON_LEAVE"
  | "HOLIDAY"
  | "WEEK_OFF";

export function parseTimeMinutes(value: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) throw new Error("Invalid time.");
  return Number(match[1]) * 60 + Number(match[2]);
}

export function minutesBetween(start: Date, end: Date): number {
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 60000));
}

export function parseDateOnly(value: string): Date {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error("Invalid date.");
  }
  return date;
}

export function shiftMetrics(input: {
  checkIn?: Date;
  checkOut?: Date;
  startTime?: string;
  endTime?: string;
  breakMinutes?: number;
  graceMinutes?: number;
}) {
  const workedMinutes = input.checkIn && input.checkOut
    ? Math.max(0, minutesBetween(input.checkIn, input.checkOut) - (input.breakMinutes ?? 0))
    : 0;
  let lateMinutes = 0;
  if (input.checkIn && input.startTime) {
    const checkInMinutes = input.checkIn.getUTCHours() * 60 + input.checkIn.getUTCMinutes();
    lateMinutes = Math.max(0, checkInMinutes - parseTimeMinutes(input.startTime) - (input.graceMinutes ?? 0));
  }
  let overtimeMinutes = 0;
  if (input.checkIn && input.checkOut && input.endTime) {
    const checkOutMinutes = input.checkOut.getUTCHours() * 60 + input.checkOut.getUTCMinutes();
    overtimeMinutes = checkOutMinutes > parseTimeMinutes(input.endTime)
      ? checkOutMinutes - parseTimeMinutes(input.endTime)
      : 0;
  }
  return { workedMinutes, lateMinutes, overtimeMinutes };
}
