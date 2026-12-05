"use client";

import { ChevronDown, ChevronUp, Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet } from "../../../../services/api";

type JoiningStatus = "JOINED" | "JOINED_AND_LEFT" | "YET_TO_JOIN" | "WILL_NOT_JOIN" | "OTHER";
type Candidate = {
  id: string;
  sourceSerial: number;
  sourceMarker: string | null;
  fullName: string;
  gender: string | null;
  qualification: string | null;
  experience: string | null;
  educationStatus: string | null;
  passOutYear: string | null;
  age: string | null;
  location: string | null;
  interviewer: string | null;
  selectionCategory: string | null;
  interviewRemarks: string | null;
  designation: string | null;
  interviewDate: string | null;
  interviewLocation: string | null;
  department: string | null;
  section: string | null;
  joiningStatus: JoiningStatus;
  sourceJoiningStatus: string | null;
  dateOfJoining: string | null;
  dateOfLeaving: string | null;
  employmentClassification: string | null;
  reviewNotes: string | null;
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    employmentStatus: string;
    employmentCategory: string;
  } | null;
};
type PageResult = {
  items: Candidate[];
  meta: { page: number; pageSize: number; total: number };
};
type Summary = {
  total: number;
  needsReview: number;
  byJoiningStatus: Partial<Record<JoiningStatus, number>>;
};

const pageSize = 25;
const statusLabels: Record<JoiningStatus, string> = {
  JOINED: "Joined",
  JOINED_AND_LEFT: "Joined & left",
  YET_TO_JOIN: "Yet to join",
  WILL_NOT_JOIN: "Will not join",
  OTHER: "Other"
};
const fieldClass = "rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100";

function display(value: string | null): string {
  return value?.trim() || "—";
}

function dateDisplay(value: string | null): string {
  return value ? value.slice(0, 10) : "—";
}

export default function RecruitmentCandidatesPage() {
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [joiningStatus, setJoiningStatus] = useState<JoiningStatus | "ALL">("ALL");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<PageResult>({ items: [], meta: { page: 1, pageSize, total: 0 } });
  const [summary, setSummary] = useState<Summary>({ total: 0, needsReview: 0, byJoiningStatus: {} });
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (appliedSearch) query.set("search", appliedSearch);
    if (joiningStatus !== "ALL") query.set("joiningStatus", joiningStatus);
    try {
      const [candidates, counts] = await Promise.all([
        apiGet<PageResult>(`/api/recruitment/candidates?${query.toString()}`),
        apiGet<Summary>("/api/recruitment/candidates/summary")
      ]);
      setResult(candidates);
      setSummary(counts);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not load recruitment records.");
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, joiningStatus, page]);

  useEffect(() => {
    if (hasPermission("recruitment:read")) void load();
    else setLoading(false);
  }, [hasPermission, load]);

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setAppliedSearch(search.trim());
  }

  if (!hasPermission("recruitment:read")) {
    return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">You do not have permission to view recruitment records.</section>;
  }

  const pageCount = Math.max(1, Math.ceil(result.meta.total / pageSize));

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-blue-700">Hiring and onboarding</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">Recruitment register</h1>
        <p className="mt-2 text-sm text-slate-500">Source interview details and joining outcomes. Only verified joiners are linked to employee profiles.</p>
      </header>

      <section aria-label="Recruitment summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {([
          ["All candidates", summary.total],
          ["Joined", summary.byJoiningStatus.JOINED ?? 0],
          ["Joined & left", summary.byJoiningStatus.JOINED_AND_LEFT ?? 0],
          ["Yet to join", summary.byJoiningStatus.YET_TO_JOIN ?? 0],
          ["Needs review", summary.needsReview]
        ] as const).map(([label, count]) => (
          <div className="rounded-xl border border-slate-200 bg-white p-4" key={label}>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900">{count}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <form className="flex flex-col gap-2 sm:flex-row" onSubmit={applySearch}>
            <label className="sr-only" htmlFor="candidate-search">Search candidates</label>
            <div className="relative">
              <Search className="absolute left-3 top-3 text-slate-400" size={16} />
              <input className={`${fieldClass} pl-9`} id="candidate-search" onChange={(event) => setSearch(event.target.value)} placeholder="Name, qualification, department..." value={search} />
            </div>
            <button className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800" type="submit">Search</button>
          </form>
          <label className="text-sm font-medium text-slate-600">
            Joining outcome
            <select
              className={`ml-2 ${fieldClass}`}
              onChange={(event) => { setJoiningStatus(event.target.value as JoiningStatus | "ALL"); setPage(1); }}
              value={joiningStatus}
            >
              <option value="ALL">All outcomes</option>
              {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>

        {error && <p aria-live="polite" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-3">S.No</th>
                <th className="px-3 py-3">Candidate</th>
                <th className="px-3 py-3">Qualification</th>
                <th className="px-3 py-3">Department / section</th>
                <th className="px-3 py-3">Outcome</th>
                <th className="px-3 py-3">Joining date</th>
                <th className="px-3 py-3">Record</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.items.map((candidate) => {
                const expanded = expandedId === candidate.id;
                const details: Array<[string, string]> = [
                  ["Gender", display(candidate.gender)],
                  ["Education status", display(candidate.educationStatus)],
                  ["Pass-out year", display(candidate.passOutYear)],
                  ["Experience", display(candidate.experience)],
                  ["Age", display(candidate.age)],
                  ["Location", display(candidate.location)],
                  ["Interviewer", display(candidate.interviewer)],
                  ["Selection category", display(candidate.selectionCategory)],
                  ["Designation", display(candidate.designation)],
                  ["Interview date", dateDisplay(candidate.interviewDate)],
                  ["Interview location", display(candidate.interviewLocation)],
                  ["Department", display(candidate.department)],
                  ["Section", display(candidate.section)],
                  ["Original joining status", display(candidate.sourceJoiningStatus)],
                  ["Date of leaving", dateDisplay(candidate.dateOfLeaving)],
                  ["Employment classification", display(candidate.employmentClassification)],
                  ["Source marker", display(candidate.sourceMarker)],
                  ["Interview remarks", display(candidate.interviewRemarks)]
                ];
                return (
                  <FragmentRow
                    candidate={candidate}
                    details={details}
                    expanded={expanded}
                    key={candidate.id}
                    onToggle={() => setExpandedId(expanded ? null : candidate.id)}
                  />
                );
              })}
              {!loading && result.items.length === 0 && (
                <tr><td className="px-3 py-10 text-center text-slate-500" colSpan={7}>No candidates match these filters.</td></tr>
              )}
              {loading && <tr><td className="px-3 py-10 text-center text-slate-500" colSpan={7}>Loading recruitment records...</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-sm text-slate-500">
          <p>{result.meta.total} records · page {page} of {pageCount}</p>
          <div className="flex gap-2">
            <button className="rounded-lg border border-slate-300 px-3 py-2 disabled:opacity-40" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)} type="button">Previous</button>
            <button className="rounded-lg border border-slate-300 px-3 py-2 disabled:opacity-40" disabled={page >= pageCount || loading} onClick={() => setPage((current) => current + 1)} type="button">Next</button>
          </div>
        </div>
      </section>
    </div>
  );
}

function FragmentRow({
  candidate,
  details,
  expanded,
  onToggle
}: {
  candidate: Candidate;
  details: Array<[string, string]>;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <tr className="hover:bg-slate-50/70">
        <td className="px-3 py-4 font-mono text-xs text-slate-500">{candidate.sourceSerial}</td>
        <td className="px-3 py-4">
          <p className="font-medium text-slate-900">{candidate.fullName}</p>
          {candidate.reviewNotes && <p className="mt-1 text-xs font-medium text-amber-700">Needs review</p>}
        </td>
        <td className="px-3 py-4 text-slate-600">{display(candidate.qualification)}</td>
        <td className="px-3 py-4 text-slate-600">{display(candidate.department)} / {display(candidate.section)}</td>
        <td className="px-3 py-4">
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${candidate.joiningStatus === "JOINED" ? "bg-emerald-50 text-emerald-700" : candidate.joiningStatus === "JOINED_AND_LEFT" ? "bg-slate-100 text-slate-700" : candidate.joiningStatus === "WILL_NOT_JOIN" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}>
            {statusLabels[candidate.joiningStatus]}
          </span>
        </td>
        <td className="px-3 py-4 text-slate-600">{dateDisplay(candidate.dateOfJoining)}</td>
        <td className="px-3 py-4">
          <button aria-expanded={expanded} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700" onClick={onToggle} type="button">
            {expanded ? "Hide details" : "Details"} {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </td>
      </tr>
      {expanded && (
        <tr className="bg-slate-50">
          <td className="px-4 py-4" colSpan={7}>
            <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
              {details.map(([label, value]) => (
                <div key={label}>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{value}</p>
                </div>
              ))}
              {candidate.reviewNotes && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 sm:col-span-2 lg:col-span-3">
                  <p className="text-xs font-semibold text-amber-900">Review notes</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-amber-800">{candidate.reviewNotes}</p>
                </div>
              )}
              {candidate.employee && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <Link className="text-sm font-semibold text-blue-700 hover:underline" href={`/employees/employee-profile/${candidate.employee.id}`}>
                    Employee profile {candidate.employee.employeeCode} · {candidate.employee.employmentStatus} · {candidate.employee.employmentCategory}
                  </Link>
                </div>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
