import assert from "node:assert/strict";
import { test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { createReportExport } from "../src/services/report-exporter";
import { getDateRange, getMonthPeriod } from "../src/services/report-data";

test("report month filters validate calendar months", () => {
  assert.equal(getMonthPeriod("2026-02").end.toISOString().slice(0, 10), "2026-02-28");
  assert.throws(() => getMonthPeriod("2026-13"), /valid calendar month/);
  assert.throws(() => getMonthPeriod("2026/02"), /YYYY-MM/);
});

test("exit report date filters validate real dates and ordering", () => {
  assert.throws(() => getDateRange("2026-02-30", "2026-03-01"), /valid YYYY-MM-DD/);
  assert.throws(() => getDateRange("2026-03-02", "2026-03-01"), /must not be after/);
});

test("Excel exports contain a valid workbook sheet with escaped text and numeric cells", async () => {
  const file = await createReportExport("xlsx", "Monthly attendance", ["Employee", "Worked"], [["A&B", 480]]);
  assert.equal(file.extension, "xlsx");
  assert.equal(file.contentType, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  const archive = unzipSync(file.buffer);
  assert.ok(archive["xl/workbook.xml"]);
  const sheet = strFromU8(archive["xl/worksheets/sheet1.xml"]);
  assert.match(sheet, /A&amp;B/);
  assert.match(sheet, /<v>480<\/v>/);
});

test("PDF exports produce a valid PDF document", async () => {
  const file = await createReportExport("pdf", "Shift report", ["Shift", "Records"], [["Morning", 24], ["कर्मचारी", 12]]);
  assert.equal(file.extension, "pdf");
  assert.equal(file.contentType, "application/pdf");
  assert.equal(file.buffer.subarray(0, 5).toString(), "%PDF-");
});
