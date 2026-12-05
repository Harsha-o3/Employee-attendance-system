export function calculateDurationMinutes(start: Date, end: Date): number {
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 60000));
}

export function calculateOvertime(start: Date, end: Date, breakMinutes = 0, multiplier = 1): {
  requestedMinutes: number;
  approvedMinutes: number;
  payableMinutes: number;
} {
  const requestedMinutes = Math.max(0, calculateDurationMinutes(start, end) - Math.max(0, breakMinutes));
  return {
    requestedMinutes,
    approvedMinutes: requestedMinutes,
    payableMinutes: Math.round(requestedMinutes * multiplier)
  };
}
