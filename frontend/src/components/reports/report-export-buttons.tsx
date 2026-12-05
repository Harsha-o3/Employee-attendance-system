"use client";

import { FileDown, FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import { ApiError, apiDownload } from "../../services/api";

export function ReportExportButtons({ href }: { href: string }) {
  const [format, setFormat] = useState<"xlsx" | "pdf" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function download(selectedFormat: "xlsx" | "pdf") {
    setFormat(selectedFormat);
    setError(null);
    const separator = href.includes("?") ? "&" : "?";
    try {
      await apiDownload(`${href}${separator}format=${selectedFormat}`);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The report could not be downloaded.");
    } finally {
      setFormat(null);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <div className="flex gap-2">
        <button className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50" disabled={format !== null} onClick={() => void download("xlsx")} type="button">
          <FileSpreadsheet size={16} />{format === "xlsx" ? "Preparing..." : "Excel"}
        </button>
        <button className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50" disabled={format !== null} onClick={() => void download("pdf")} type="button">
          <FileDown size={16} />{format === "pdf" ? "Preparing..." : "PDF"}
        </button>
      </div>
      {error && <p aria-live="polite" className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
