import ExcelJS from "exceljs";
import * as XLSX from "xlsx";
import { flattenWorkPackageTree } from "@/lib/gantt/tree-utils";
import { formatUtcDateString } from "@/lib/scheduler/date-utils";
import {
  PRIORITY_LABELS,
  STATUS_LABELS,
  TYPE_LABELS,
  type WorkPackageRelationItem,
  type WorkPackageRowItem,
} from "@/lib/types/timeline";

export interface ExportWorkPackageRow {
  depth: number;
  subject: string;
  type: string;
  status: string;
  priority: string;
  parent: string;
  assignee: string;
  startDate: string;
  dueDate: string;
  progress: number;
  predecessor: string;
  description: string;
}

/**
 * @description Menyusun daftar baris terurut secara hierarkis untuk ekspor CSV, XLSX, maupun XLS
 * @param {WorkPackageRowItem[]} workPackages - Seluruh Work Package proyek
 * @param {WorkPackageRelationItem[]} relations - Seluruh relasi dependensi proyek
 * @returns {ExportWorkPackageRow[]} Daftar baris siap ekspor
 */
export function buildExportRows(
  workPackages: WorkPackageRowItem[],
  relations: WorkPackageRelationItem[]
): ExportWorkPackageRow[] {
  const subjectById = new Map(workPackages.map((wp) => [wp.id, wp.subject]));
  const predecessorsBySuccessor = new Map<string, string[]>();

  for (const rel of relations) {
    const predSubject = subjectById.get(rel.predecessorId);
    if (!predSubject) continue;
    const list = predecessorsBySuccessor.get(rel.successorId) ?? [];
    list.push(predSubject);
    predecessorsBySuccessor.set(rel.successorId, list);
  }

  const flattened = flattenWorkPackageTree(workPackages, new Set());
  return flattened.map(({ item, depth }) => ({
    depth,
    subject: item.subject,
    type: TYPE_LABELS[item.type],
    status: STATUS_LABELS[item.status],
    priority: PRIORITY_LABELS[item.priority],
    parent: item.parentId ? subjectById.get(item.parentId) ?? "" : "",
    assignee: item.assignee?.name ?? "",
    startDate: item.startDate ? formatUtcDateString(new Date(item.startDate)) : "",
    dueDate: item.dueDate ? formatUtcDateString(new Date(item.dueDate)) : "",
    progress: item.progress,
    predecessor: (predecessorsBySuccessor.get(item.id) ?? []).join(";"),
    description: item.description ?? "",
  }));
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * @description Menghasilkan konten CSV (UTF-8 BOM) dari daftar Work Package proyek
 * @param {ExportWorkPackageRow[]} rows - Baris data terurut
 * @returns {string} String CSV siap unduh
 */
export function buildExportCsvString(rows: ExportWorkPackageRow[]): string {
  const headers = [
    "subject",
    "type",
    "status",
    "priority",
    "parent",
    "assignee",
    "startDate",
    "dueDate",
    "progress",
    "predecessor",
    "description",
  ];

  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.subject,
        row.type,
        row.status,
        row.priority,
        row.parent,
        row.assignee,
        row.startDate,
        row.dueDate,
        row.progress,
        row.predecessor,
        row.description,
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  }

  return `\uFEFF${lines.join("\r\n")}`;
}

/**
 * @description Menghasilkan file Excel (.xlsx) terformat rapi menggunakan ExcelJS
 * @param {string} projectName - Nama proyek sebagai nama worksheet
 * @param {ExportWorkPackageRow[]} rows - Baris data terurut
 * @returns {Promise<Buffer>} Buffer file .xlsx
 */
export async function buildExportXlsxBuffer(
  projectName: string,
  rows: ExportWorkPackageRow[]
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const safeSheetName =
    projectName.replace(/[\\/?*[\]:]/g, "").slice(0, 31) || "Timeline";
  const sheet = workbook.addWorksheet(safeSheetName);

  sheet.columns = [
    { header: "subject", key: "subject", width: 34 },
    { header: "type", key: "type", width: 14 },
    { header: "status", key: "status", width: 14 },
    { header: "priority", key: "priority", width: 12 },
    { header: "parent", key: "parent", width: 28 },
    { header: "assignee", key: "assignee", width: 20 },
    { header: "startDate", key: "startDate", width: 14 },
    { header: "dueDate", key: "dueDate", width: 14 },
    { header: "progress", key: "progress", width: 10 },
    { header: "predecessor", key: "predecessor", width: 28 },
    { header: "description", key: "description", width: 36 },
  ];

  sheet.getRow(1).font = { bold: true };
  sheet.addRows(
    rows.map((r) => ({
      ...r,
      subject: r.depth > 0 ? `${"  ".repeat(r.depth)}${r.subject}` : r.subject,
    }))
  );

  const raw = await workbook.xlsx.writeBuffer();
  return Buffer.from(raw);
}

/**
 * @description Menghasilkan file Excel legacy binary (.xls BIFF8) menggunakan SheetJS
 * @param {string} projectName - Nama proyek sebagai nama worksheet
 * @param {ExportWorkPackageRow[]} rows - Baris data terurut
 * @returns {Buffer} Buffer binary .xls
 */
export function buildExportXlsBuffer(
  projectName: string,
  rows: ExportWorkPackageRow[]
): Buffer {
  const aoa: Array<Array<string | number>> = [
    [
      "subject",
      "type",
      "status",
      "priority",
      "parent",
      "assignee",
      "startDate",
      "dueDate",
      "progress",
      "predecessor",
      "description",
    ],
    ...rows.map((r) => [
      r.subject,
      r.type,
      r.status,
      r.priority,
      r.parent,
      r.assignee,
      r.startDate,
      r.dueDate,
      r.progress,
      r.predecessor,
      r.description,
    ]),
  ];

  const writeFn =
    XLSX.write ??
    (XLSX as unknown as { default?: typeof XLSX }).default?.write;
  const utilsObj =
    XLSX.utils ??
    (XLSX as unknown as { default?: typeof XLSX }).default?.utils;

  const ws = utilsObj.aoa_to_sheet(aoa);
  const wb = utilsObj.book_new();
  const safeSheetName =
    projectName.replace(/[\\/?*[\]:]/g, "").slice(0, 31) || "Timeline";
  utilsObj.book_append_sheet(wb, ws, safeSheetName);
  return writeFn(wb, { type: "buffer", bookType: "biff8" }) as Buffer;
}
