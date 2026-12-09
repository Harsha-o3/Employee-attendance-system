"use client";

import { CalendarDays, Download, Send, UserRound } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../../context/auth-context";
import { ApiError, apiDownload, apiGet, apiPatch, apiPost } from "../../../services/api";

type AttendanceRecord = {
  id: string;
  attendanceDate: string;
  status: string;
  workedMinutes: number;
  overtimeMinutes: number;
  lateMinutes: number;
  checkIn: string | null;
  checkOut: string | null;
  shift: { name: string; code: string; startTime: string; endTime: string } | null;
};
type AttendanceData = {
  month: string;
  totals: { present: number; absent: number; halfDay: number; late: number; leave: number; workedMinutes: number; overtimeMinutes: number };
  records: AttendanceRecord[];
};
type ShiftData = {
  assignments: Array<{ id: string; effectiveFrom: string; effectiveTo: string | null; shift: { name: string; code: string; startTime: string; endTime: string } }>;
  changes: Array<{ id: string; effectiveDate: string; reason: string }>;
};
type LeaveData = {
  requests: Array<{ id: string; startDate: string; endDate: string; totalDays: number | string; status: string; reason: string; leaveType: { name: string; code: string } }>;
  balances: Array<{ leaveType: { id: string; name: string; code: string }; available: number; used: number }>;
};
type PayrollData = {
  month: string;
  approvalStatus: string;
  summary: null | {
    monthlyBaseSalary: number | null;
    presentDays: number;
    absentDays: number;
    halfDays: number;
    lateRecords: number;
    lopDays: number;
    lopDeduction: number | null;
    overtimeMinutes: number;
    payableOvertimeHours: number;
    overtimePay: number | null;
    netPay: number | null;
    salaryConfigured: boolean;
  };
};

const currentMonth = new Date().toISOString().slice(0, 7);
const emptyLeaveForm = { leaveTypeId: "", startDate: "", endDate: "", reason: "" };

function formatMinutes(minutes: number): string {
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function currency(value: number | null | undefined): string {
  return value == null ? "—" : new Intl.NumberFormat(undefined, { style: "currency", currency: "INR" }).format(value);
}

export default function SelfServicePage() {
  const { hasPermission } = useAuth();
  const [month, setMonth] = useState(currentMonth);
  const [attendance, setAttendance] = useState<AttendanceData | null>(null);
  const [shifts, setShifts] = useState<ShiftData | null>(null);
  const [leave, setLeave] = useState<LeaveData | null>(null);
  const [payroll, setPayroll] = useState<PayrollData | null>(null);
  const [form, setForm] = useState(emptyLeaveForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unlinkedAccount, setUnlinkedAccount] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    setUnlinkedAccount(false);
    try {
      const monthQuery = `?month=${encodeURIComponent(month)}`;
      const [attendanceData, shiftData, leaveData, payrollData] = await Promise.all([
        apiGet<AttendanceData>(`/api/self-service/attendance${monthQuery}`),
        apiGet<ShiftData>(`/api/self-service/shifts${monthQuery}`),
        apiGet<LeaveData>("/api/self-service/leave"),
        apiGet<PayrollData>(`/api/self-service/payroll${monthQuery}`)
      ]);
      setAttendance(attendanceData);
      setShifts(shiftData);
      setLeave(leaveData);
      setPayroll(payrollData);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "EMPLOYEE_ACCOUNT_NOT_LINKED") {
        setUnlinkedAccount(true);
        setError(hasPermission("attendance:read")
          ? "This workspace is for a linked employee account. Your administrator account is not linked to an employee."
          : cause.message);
      } else {
        setError(cause instanceof ApiError ? cause.message : "Could not load your employee records.");
      }
    } finally {
      setLoading(false);
    }
  }, [hasPermission, month]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function submitLeave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiPost("/api/self-service/leave", form);
      setForm(emptyLeaveForm);
      setNotice("Your leave request was submitted for approval.");
      await loadData();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not submit your leave request.");
    } finally {
      setSaving(false);
    }
  }

  async function cancelLeave(requestId: string) {
    setError(null);
    setNotice(null);
    try {
      await apiPatch(`/api/self-service/leave/${requestId}/cancel`, {});
      setNotice("Your pending leave request was cancelled.");
      await loadData();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not cancel this leave request.");
    }
  }

  async function downloadPayroll(format: "xlsx" | "pdf") {
    try {
      setError(null);
      await apiDownload(`/api/self-service/payroll/export?month=${encodeURIComponent(month)}&format=${format}`);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not download your personal summary.");
    }
  }

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-blue-700">Employee self-service</p>
          <h1 className="mt-1 flex items-center gap-2 text-3xl font-semibold tracking-tight text-slate-900">
            <UserRound size={27} /> My workspace
          </h1>
          <p className="mt-2 text-sm text-slate-500">Your attendance, shift roster, leave and monthly payroll-ready summary.</p>
        </div>
        <label className="text-sm font-medium text-slate-700">
          Month
          <input className="mt-1 block rounded-lg border border-slate-300 bg-white px-3 py-2" onChange={(event) => setMonth(event.target.value)} type="month" value={month} />
        </label>
      </header>
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <p>{error}</p>
          {unlinkedAccount && hasPermission("attendance:read") && (
            <p className="mt-2">
              To review organization attendance, open{" "}
              <Link className="font-semibold underline" href="/attendance/monthly-attendance">Monthly attendance</Link>
              {" "}or scan an employee QR code while signed in.
            </p>
          )}
        </div>
      )}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          ["Present", attendance?.totals.present ?? "—"],
          ["Absent", attendance?.totals.absent ?? "—"],
          ["Late", attendance?.totals.late ?? "—"],
          ["Worked time", attendance ? formatMinutes(attendance.totals.workedMinutes) : "—"],
          ["Overtime", attendance ? formatMinutes(attendance.totals.overtimeMinutes) : "—"]
        ].map(([label, value]) => (
          <article className="rounded-xl border border-slate-200 bg-white p-4" key={label}>
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-xl font-semibold text-slate-900">{loading ? "…" : value}</p>
          </article>
        ))}
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <CalendarDays className="text-blue-700" size={19} />
            <h2 className="font-semibold text-slate-900">My attendance</h2>
          </div>
          <div className="max-h-80 overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Shift</th><th className="px-3 py-2">Worked</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {attendance?.records.map((record) => (
                  <tr key={record.id}>
                    <td className="px-3 py-2.5">{new Date(record.attendanceDate).toLocaleDateString()}</td>
                    <td className="px-3 py-2.5">{record.status.replaceAll("_", " ")}</td>
                    <td className="px-3 py-2.5">{record.shift?.name ?? "—"}</td>
                    <td className="px-3 py-2.5">{formatMinutes(record.workedMinutes)}</td>
                  </tr>
                ))}
                {!loading && attendance?.records.length === 0 && <tr><td className="px-3 py-8 text-center text-slate-500" colSpan={4}>No attendance records for this month.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 font-semibold text-slate-900">My shift roster</h2>
          <div className="space-y-3">
            {shifts?.assignments.map((assignment) => (
              <article className="rounded-xl border border-slate-200 p-3" key={assignment.id}>
                <p className="font-medium text-slate-900">{assignment.shift.name} <span className="text-xs text-slate-500">({assignment.shift.code})</span></p>
                <p className="mt-1 text-sm text-slate-600">{assignment.shift.startTime}–{assignment.shift.endTime}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {new Date(assignment.effectiveFrom).toLocaleDateString()} – {assignment.effectiveTo ? new Date(assignment.effectiveTo).toLocaleDateString() : "No end date"}
                </p>
              </article>
            ))}
            {!loading && shifts?.assignments.length === 0 && <p className="rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">No shift is assigned during this month.</p>}
          </div>
          {Boolean(shifts?.changes.length) && <p className="mt-4 text-xs text-slate-500">{shifts?.changes.length} shift change(s) recorded this month.</p>}
        </section>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <h2 className="font-semibold text-slate-900">Leave balance</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {leave?.balances.map((balance) => (
                <article className="rounded-xl bg-slate-50 p-3" key={balance.leaveType.id}>
                  <p className="text-sm font-medium text-slate-800">{balance.leaveType.name}</p>
                  <p className="mt-1 text-xs text-slate-500">{balance.available} available · {balance.used} used</p>
                </article>
              ))}
              {!loading && leave?.balances.length === 0 && <p className="text-sm text-slate-500">No active leave types are configured.</p>}
            </div>
          </div>
          <form className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2" onSubmit={submitLeave}>
            <h3 className="font-semibold text-slate-900 sm:col-span-2">Request leave</h3>
            <label className="text-xs font-medium text-slate-600 sm:col-span-2">Leave type
              <select className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" onChange={(event) => setForm((current) => ({ ...current, leaveTypeId: event.target.value }))} required value={form.leaveTypeId}>
                <option value="">Select a leave type</option>
                {leave?.balances.map(({ leaveType }) => <option key={leaveType.id} value={leaveType.id}>{leaveType.name}</option>)}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-600">Start date<input className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" onChange={(event) => setForm((current) => ({ ...current, startDate: event.target.value }))} required type="date" value={form.startDate} /></label>
            <label className="text-xs font-medium text-slate-600">End date<input className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" onChange={(event) => setForm((current) => ({ ...current, endDate: event.target.value }))} required type="date" value={form.endDate} /></label>
            <label className="text-xs font-medium text-slate-600 sm:col-span-2">Reason<textarea className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" maxLength={1000} minLength={2} onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))} required rows={2} value={form.reason} /></label>
            <div className="sm:col-span-2">
              <button className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={saving} type="submit"><Send size={15} />{saving ? "Submitting…" : "Submit request"}</button>
            </div>
          </form>
        </section>

        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-slate-900">My leave requests</h2>
          <div className="max-h-64 space-y-2 overflow-auto">
            {leave?.requests.map((item) => (
              <article className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3" key={item.id}>
                <div>
                  <p className="text-sm font-medium text-slate-900">{item.leaveType.name} · {item.status}</p>
                  <p className="mt-1 text-xs text-slate-500">{new Date(item.startDate).toLocaleDateString()} – {new Date(item.endDate).toLocaleDateString()} · {Number(item.totalDays)} working day(s)</p>
                  <p className="mt-1 text-xs text-slate-600">{item.reason}</p>
                </div>
                {item.status === "PENDING" && <button className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50" onClick={() => void cancelLeave(item.id)} type="button">Cancel</button>}
              </article>
            ))}
            {!loading && leave?.requests.length === 0 && <p className="py-8 text-center text-sm text-slate-500">You have no leave requests.</p>}
          </div>
          <div className="border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-slate-900">Payroll-ready summary</h3>
                <p className="mt-1 text-xs text-slate-500">
                  {payroll?.approvalStatus === "APPROVED" ? "Attendance is closed for this month." : "Available after attendance is closed."}
                </p>
              </div>
              {payroll?.summary?.salaryConfigured && (
                <div className="flex gap-2">
                  <button className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700" onClick={() => void downloadPayroll("xlsx")} type="button"><Download size={14} />Excel</button>
                  <button className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700" onClick={() => void downloadPayroll("pdf")} type="button"><Download size={14} />PDF</button>
                </div>
              )}
            </div>
            {payroll?.summary?.salaryConfigured && (
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                <p><span className="block text-xs text-slate-500">Monthly base</span>{currency(payroll.summary.monthlyBaseSalary)}</p>
                <p><span className="block text-xs text-slate-500">LOP deduction</span>{currency(payroll.summary.lopDeduction)}</p>
                <p><span className="block text-xs text-slate-500">Overtime pay</span>{currency(payroll.summary.overtimePay)}</p>
                <p><span className="block text-xs text-slate-500">Estimated net</span><strong>{currency(payroll.summary.netPay)}</strong></p>
              </div>
            )}
            <p className="mt-3 text-xs leading-5 text-amber-700">This is an attendance-based estimate, not a statutory payslip or tax calculation.</p>
          </div>
        </section>
      </div>
    </div>
  );
}
