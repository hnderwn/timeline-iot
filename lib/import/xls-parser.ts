import * as XLSX from "xlsx";
import { formatUtcDateString } from "@/lib/scheduler/date-utils";
import { normalizeImportedMatrix } from "@/lib/import/work-package-import";

/**
 * @description Mengambil instance SheetJS yang aman di lingkungan ESM maupun CJS external Next.js
 * @returns {typeof XLSX} Modul XLSX aktif
 */
function resolveXlsxModule(): typeof XLSX {
  if (typeof XLSX.read === "function" && XLSX.utils) {
    return XLSX;
  }
  const fallback = (XLSX as unknown as { default?: typeof XLSX }).default;
  if (fallback && typeof fallback.read === "function" && fallback.utils) {
    return fallback;
  }
  throw new Error("Modul parser xlsx gagal dimuat di server.");
}

/**
 * @description Membaca buffer binary Excel (.xls BIFF8, XML Spreadsheet, HTML table, atau .xlsx) menggunakan SheetJS dan menormalkan struktur OpenProject
 * @param {ArrayBuffer | Uint8Array} data - Buffer binary file Excel
 * @returns {string[][]} Matriks string bersih siap diproses parseWorkPackageMatrix
 */
export function parseXlsBufferToMatrix(
  data: ArrayBuffer | Uint8Array
): string[][] {
  const xlsxLib = resolveXlsxModule();
  const buffer = Buffer.isBuffer(data)
    ? data
    : Buffer.from(data instanceof ArrayBuffer ? new Uint8Array(data) : data);

  const workbook = xlsxLib.read(buffer, {
    type: "buffer",
    cellDates: true,
  });

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];

  const worksheet = workbook.Sheets[firstSheetName];
  if (!worksheet) return [];

  const rawRows = xlsxLib.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    raw: false,
    dateNF: "yyyy-mm-dd",
    defval: "",
  });

  const stringRows = rawRows.map((row) =>
    row.map((cell) => {
      if (cell instanceof Date) return formatUtcDateString(cell);
      return cell === null || cell === undefined ? "" : String(cell).trim();
    })
  );

  return normalizeImportedMatrix(stringRows);
}
