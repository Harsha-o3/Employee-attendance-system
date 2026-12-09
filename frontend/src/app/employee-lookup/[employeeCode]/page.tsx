"use client";

import { Fingerprint } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "../../../context/auth-context";
import { ApiError, apiGet } from "../../../services/api";

type PublicEmployee = {
  employeeCode: string;
  fullName: string;
  department: { name: string } | null;
};

type AttendanceRecord = {
  id: string;
  attendanceDate: string;
  status: string;
  checkIn: string | null;
  checkOut: string | null;
  workedMinutes: number;
  lateMinutes: number;
  overtimeMinutes: number;
  shift: { name: string; code: string; startTime: string; endTime: string } | null;
};
type AttendanceData = {
  month: string;
  totals: {
    present: number;
    absent: number;
    halfDay: number;
    late: number;
    leave: number;
    holiday: number;
    weekOff: number;
    workedMinutes: number;
    overtimeMinutes: number;
  };
  records: AttendanceRecord[];
};

const currentMonth = new Date().toISOString().slice(0, 7);

function formatMinutes(minutes: number): string {
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export default function EmployeeLookupPage() {
  const { employeeCode } = useParams<{ employeeCode: string }>();
  const { status: authStatus, hasPermission } = useAuth();
  const [employee, setEmployee] = useState<PublicEmployee | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState(currentMonth);
  const [attendance, setAttendance] = useState<AttendanceData | null>(null);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceError, setAttendanceError] = useState<string | null>(null);
  const canReadAttendance = authStatus === "signed-in" && hasPermission("attendance:read");

  useEffect(() => {
    let active = true;
    setEmployee(null);
    setError(null);
    apiGet<PublicEmployee>(`/api/employees/qr-public?code=${encodeURIComponent(employeeCode)}`)
      .then((result) => { if (active) setEmployee(result); })
      .catch((cause) => {
        if (active) setError(cause instanceof ApiError ? cause.message : "Could not look up this employee.");
      });
    return () => { active = false; };
  }, [employeeCode]);

  useEffect(() => {
    if (!employee || !canReadAttendance) {
      setAttendance(null);
      return;
    }
    let active = true;
    setAttendanceLoading(true);
    setAttendance(null);
    setAttendanceError(null);
    apiGet<AttendanceData>(
      `/api/employees/qr-attendance?code=${encodeURIComponent(employeeCode)}&month=${encodeURIComponent(month)}`
    )
      .then((result) => { if (active) setAttendance(result); })
      .catch((cause) => {
        if (active) setAttendanceError(cause instanceof ApiError ? cause.message : "Could not load this employee's attendance.");
      })
      .finally(() => { if (active) setAttendanceLoading(false); });
    return () => { active = false; };
  }, [canReadAttendance, employee, employeeCode, month]);

  return (
    <main className="app-login-background grid min-h-screen place-items-center px-4 py-10">
      <section className="w-full max-w-5xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <Fingerprint className="mx-auto text-blue-700" size={34} />
        <h1 className="mt-4 text-2xl font-semibold text-slate-900">Employee QR lookup</h1>
        {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {!error && !employee && <p className="mt-4 text-sm text-slate-500">Loading employee profile…</p>}
        {employee && (
          <>
            <div className="mt-6 rounded-xl bg-slate-50 p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Employee code</p>
              <p className="mt-1 text-lg font-semibold text-slate-900">{employee.employeeCode}</p>
              <p className="mt-3 text-xl font-semibold text-slate-900">{employee.fullName}</p>
              <p className="mt-1 text-sm text-slate-600">{employee.department?.name ?? "Department not assigned"}</p>
            </div>
            {canReadAttendance ? (
              <div className="mt-7 text-left">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                  <div>
                    <h2 className="text-xl font-semibold text-slate-900">Attendance history</h2>
                    <p className="mt-1 text-sm text-slate-500">Authorized administrator view for this employee.</p>
                  </div>
                  <label className="text-sm font-medium text-slate-700">
                    Month
                    <input className="mt-1 block rounded-lg border border-slate-300 bg-white px-3 py-2" onChange={(event) => setMonth(event.target.value)} type="month" value={month} />
                  </label>
                </div>
                {attendanceError && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{attendanceError}</p>}
                {attendance && (
                  <>
                    <div className="mt-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
                      {[
                        ["Present", attendance.totals.present],
                        ["Absent", attendance.totals.absent],
                        ["Half day", attendance.totals.halfDay],
                        ["Late", attendance.totals.late],
                        ["Leave", attendance.totals.leave],
                        ["Holiday", attendance.totals.holiday],
                        ["Week off", attendance.totals.weekOff],
                        ["Worked", formatMinutes(attendance.totals.workedMinutes)],
                        ["Overtime", formatMinutes(attendance.totals.overtimeMinutes)]
                      ].map(([label, value]) => (
                        <article className="rounded-lg bg-slate-50 p-3" key={label}>
                          <p className="text-xs text-slate-500">{label}</p>
                          <p className="mt-1 font-semibold text-slate-900">{attendanceLoading ? "…" : value}</p>
                        </article>
                      ))}
                    </div>
                    <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full min-w-[760px] text-left text-sm">
                        <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                          <tr>
                            <th className="px-3 py-2">Date</th>
                            <th className="px-3 py-2">Status</th>
                            <th className="px-3 py-2">Shift</th>
                            <th className="px-3 py-2">Check in</th>
                            <th className="px-3 py-2">Check out</th>
                            <th className="px-3 py-2">Worked</th>
                            <th className="px-3 py-2">Overtime</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {attendance.records.map((record) => (
                            <tr key={record.id}>
                              <td className="px-3 py-2.5">{record.attendanceDate.slice(0, 10)}</td>
                              <td className="px-3 py-2.5">{record.status.replaceAll("_", " ")}</td>
                              <td className="px-3 py-2.5">{record.shift ? `${record.shift.name} (${record.shift.code})` : "—"}</td>
                              <td className="px-3 py-2.5">{record.checkIn ? new Date(record.checkIn).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</td>
                              <td className="px-3 py-2.5">{record.checkOut ? new Date(record.checkOut).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</td>
                              <td className="px-3 py-2.5">{formatMinutes(record.workedMinutes)}{record.lateMinutes ? ` · ${record.lateMinutes}m late` : ""}</td>
                              <td className="px-3 py-2.5">{formatMinutes(record.overtimeMinutes)}</td>
                            </tr>
                          ))}
                          {!attendanceLoading && attendance.records.length === 0 && (
                            <tr><td className="px-3 py-8 text-center text-slate-500" colSpan={7}>No attendance records for this month.</td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
                {attendanceLoading && !attendance && <p className="mt-4 text-sm text-slate-500">Loading attendance…</p>}
              </div>
            ) : (
              <div className="mt-5">
                {authStatus === "signed-out" ? (
                  <>
                    <p className="text-sm text-slate-600">Sign in to access your employee workspace. Only administrators with attendance permission can view another employee’s attendance.</p>
                    <Link className="mt-4 inline-flex rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800" href="/login?next=%2Fself-service">
                      Sign in to employee workspace
                    </Link>
                  </>
                ) : authStatus === "signed-in" ? (
                  <>
                    <p className="text-sm text-slate-600">Your account can view its own employee self-service data. Attendance for this scanned employee requires the administrator attendance permission.</p>
                    <Link className="mt-4 inline-flex rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50" href="/self-service">
                      Open my workspace
                    </Link>
                  </>
                ) : (
                  <p className="text-sm text-slate-500">Checking signed-in access…</p>
                )}
              </div>
            )}
          </>
        )}
        <p className="mt-5 text-xs leading-5 text-slate-500">This page shows only a basic identity. It needs a connection to the app server; without internet it works only while your device can reach the server on the same local network.</p>
      </section>
    </main>
  );
}
