import PDFDocument from "pdfkit";
import { strToU8, zipSync } from "fflate";

export type ReportCell = string | number | null;
export type ReportFormat = "xlsx" | "pdf";
export type ReportExport = {
  contentType: string;
  extension: string;
  buffer: Buffer;
};

function xmlEscape(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function columnName(index: number): string {
  let name = "";
  let current = index;
  while (current > 0) {
    current--;
    name = String.fromCharCode(65 + (current % 26)) + name;
    current = Math.floor(current / 26);
  }
  return name;
}

function buildWorksheet(headers: string[], rows: ReportCell[][]): string {
  const allRows: ReportCell[][] = [headers, ...rows];
  const content = allRows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      const reference = `${columnName(columnIndex + 1)}${rowIndex + 1}`;
      if (typeof value === "number" && Number.isFinite(value)) {
        return `<c r="${reference}"><v>${value}</v></c>`;
      }
      if (value === null || value === undefined) return `<c r="${reference}"/>`;
      return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(String(value))}</t></is></c>`;
    }).join("");
    return `<row r="${rowIndex + 1}">${cells}</row>`;
  }).join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${content}</sheetData></worksheet>`;
}

function buildXlsx(headers: string[], rows: ReportCell[][]): Buffer {
  const files = {
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`),
    "xl/worksheets/sheet1.xml": strToU8(buildWorksheet(headers, rows))
  };
  return Buffer.from(zipSync(files, { level: 6 }));
}

function buildPdf(title: string, headers: string[], rows: ReportCell[][]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({ size: "A4", layout: "landscape", margin: 32, bufferPages: false });
    const chunks: Buffer[] = [];
    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);

    const pageMargin = 32;
    const tableWidth = document.page.width - pageMargin * 2;
    const columnWidth = tableWidth / Math.max(headers.length, 1);
    const rowHeight = 24;
    const drawHeader = (y: number) => {
      document.font("Helvetica-Bold").fontSize(8).fillColor("#ffffff");
      headers.forEach((header, index) => {
        const x = pageMargin + index * columnWidth;
        document.save().rect(x, y, columnWidth, rowHeight).fill("#1e3a8a").restore();
        document.save().rect(x, y, columnWidth, rowHeight).clip();
        document.text(header, x + 4, y + 7, { width: Math.max(columnWidth - 8, 1), lineBreak: false });
        document.restore();
      });
      return y + rowHeight;
    };

    document.font("Helvetica-Bold").fontSize(16).fillColor("#0f172a").text(title, pageMargin, 28);
    document.font("Helvetica").fontSize(8).fillColor("#64748b").text(
      `Generated ${new Date().toISOString()}`,
      pageMargin,
      52
    );
    let y = drawHeader(72);

    if (rows.length === 0) {
      document.font("Helvetica").fontSize(10).fillColor("#475569").text("No report records found.", pageMargin, y + 12);
    }

    rows.forEach((row, rowIndex) => {
      if (y + rowHeight > document.page.height - pageMargin) {
        document.addPage({ size: "A4", layout: "landscape", margin: pageMargin });
        y = drawHeader(pageMargin);
      }
      if (rowIndex % 2 === 1) {
        document.save().rect(pageMargin, y, tableWidth, rowHeight).fillOpacity(0.025).fill("#0f172a").restore();
      }
      row.forEach((value, columnIndex) => {
        const x = pageMargin + columnIndex * columnWidth;
        document.save().rect(x, y, columnWidth, rowHeight).clip();
        document.font("Helvetica").fontSize(7).fillColor("#0f172a").text(
          value === null ? "" : String(value),
          x + 4,
          y + 7,
          { width: Math.max(columnWidth - 8, 1), lineBreak: false }
        );
        document.restore();
        document.save().rect(x, y, columnWidth, rowHeight).strokeColor("#cbd5e1").lineWidth(0.35).stroke().restore();
      });
      y += rowHeight;
    });

    document.end();
  });
}

export async function createReportExport(
  format: ReportFormat,
  title: string,
  headers: string[],
  rows: ReportCell[][]
): Promise<ReportExport> {
  if (format === "xlsx") {
    return {
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      extension: "xlsx",
      buffer: buildXlsx(headers, rows)
    };
  }
  return {
    contentType: "application/pdf",
    extension: "pdf",
    buffer: await buildPdf(title, headers, rows)
  };
}
