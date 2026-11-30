import ExcelJS from "exceljs";
import { formatUtcDateString } from "@/lib/scheduler/date-utils";
import { normalizeImportedMatrix } from "@/lib/import/work-package-import";

/**
 * @description Mengubah nilai sel ExcelJS (Date, formula, richText, hyperlink, primitif) menjadi string seragam
 * @param {ExcelJS.CellValue} value - Nilai sel mentah dari ExcelJS
 * @returns {string} Representasi string sel
 */
function stringifyExcelCell(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";

  if (value instanceof Date) {
    return formatUtcDateString(value);
  }

  if (typeof value === "object") {
    if ("result" in value) {
      return stringifyExcelCell((value as ExcelJS.CellFormulaValue).result ?? "");
    }
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join("").trim();
    }
    if ("text" in value) {
      return String((value as ExcelJS.CellHyperlinkValue).text ?? "").trim();
    }
    if ("error" in value) {
      return "";
    }
  }

  return String(value).trim();
}

/**
 * @description Membaca buffer file .xlsx menggunakan ExcelJS dan mengonversi worksheet pertama menjadi matriks string
 * @param {ArrayBuffer | Uint8Array} data - Buffer binary file .xlsx
 * @returns {Promise<string[][]>} Matriks baris dan kolom siap diproses parseWorkPackageMatrix
 */
export async function parseXlsxBufferToMatrix(
  data: ArrayBuffer | Uint8Array
): Promise<string[][]> {
  const workbook = new ExcelJS.Workbook();
  const buffer = Buffer.isBuffer(data)
    ? data
    : Buffer.from(data instanceof ArrayBuffer ? new Uint8Array(data) : data);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await workbook.xlsx.load(buffer as any);

  const worksheet =
    workbook.worksheets.find((ws) => ws.rowCount > 0) ?? workbook.worksheets[0];
  if (!worksheet) {
    return [];
  }

  const maxCols = Math.max(1, worksheet.columnCount);
  const matrix: string[][] = [];

  worksheet.eachRow({ includeEmpty: false }, (row) => {
    const rowValues: string[] = [];
    for (let col = 1; col <= maxCols; col++) {
      const cell = row.getCell(col);
      rowValues.push(stringifyExcelCell(cell.value));
    }
    if (rowValues.some((v) => v !== "")) {
      matrix.push(rowValues);
    }
  });

  return normalizeImportedMatrix(matrix);
}

/**
 * @description Menghasilkan file template .xlsx contoh Work Package untuk diunduh user
 * @returns {Promise<Buffer>} Buffer file .xlsx siap kirim
 */
export async function buildXlsxTemplateBuffer(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Work Packages");

  sheet.columns = [
    { header: "subject", key: "subject", width: 28 },
    { header: "type", key: "type", width: 12 },
    { header: "status", key: "status", width: 14 },
    { header: "priority", key: "priority", width: 12 },
    { header: "parent", key: "parent", width: 24 },
    { header: "assignee", key: "assignee", width: 16 },
    { header: "startDate", key: "startDate", width: 14 },
    { header: "dueDate", key: "dueDate", width: 14 },
    { header: "progress", key: "progress", width: 10 },
    { header: "predecessor", key: "predecessor", width: 24 },
    { header: "description", key: "description", width: 32 },
  ];

  sheet.getRow(1).font = { bold: true };

  sheet.addRows([
    {
      subject: "Summary Task 1: Analisis",
      type: "SUMMARY_TASK",
      status: "IN_PROGRESS",
      priority: "HIGH",
      parent: "",
      assignee: "albert",
      startDate: "",
      dueDate: "",
      progress: "",
      predecessor: "",
      description: "Tahap awal analisis kebutuhan",
    },
    {
      subject: "Kickoff & Requirement",
      type: "TASK",
      status: "DONE",
      priority: "HIGH",
      parent: "Summary Task 1: Analisis",
      assignee: "albert",
      startDate: "2026-12-01",
      dueDate: "2026-12-03",
      progress: 100,
      predecessor: "",
      description: "Diskusi scope tim internal",
    },
    {
      subject: "Desain Arsitektur",
      type: "TASK",
      status: "IN_PROGRESS",
      priority: "NORMAL",
      parent: "Summary Task 1: Analisis",
      assignee: "albert",
      startDate: "2026-12-04",
      dueDate: "2026-12-07",
      progress: 50,
      predecessor: "Kickoff & Requirement",
      description: "Dokumen arsitektur sistem",
    },
    {
      subject: "Sign-off Desain",
      type: "MILESTONE",
      status: "NEW",
      priority: "HIGH",
      parent: "Summary Task 1: Analisis",
      assignee: "albert",
      startDate: "2026-12-08",
      dueDate: "2026-12-08",
      progress: 0,
      predecessor: "Desain Arsitektur",
      description: "Persetujuan final desain",
    },
  ]);

  const rawBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(rawBuffer);
}
