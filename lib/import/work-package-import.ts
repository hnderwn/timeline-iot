import { addUtcDays, formatUtcDateString, toUtcDay } from "@/lib/scheduler/date-utils";
import {
  parseProgressValue,
  validateWorkPackageDates,
  type PriorityValue,
  type WorkPackageStatusValue,
  type WorkPackageTypeValue,
} from "@/lib/validation/work-package";

export type ImportTargetField =
  | "subject"
  | "type"
  | "status"
  | "priority"
  | "parent"
  | "assignee"
  | "startDate"
  | "dueDate"
  | "duration"
  | "progress"
  | "predecessor"
  | "description";

export type ColumnMapping = Partial<Record<ImportTargetField, number>>;

export interface ImportedWorkPackageRow {
  rowNumber: number;
  subject: string;
  type: WorkPackageTypeValue;
  status: WorkPackageStatusValue;
  priority: PriorityValue;
  parentSubject: string | null;
  assigneeIdentifier: string | null;
  startDate: string | null;
  dueDate: string | null;
  progress: number;
  predecessorSubjects: string[];
  description: string | null;
}

export interface ImportRowError {
  rowNumber: number;
  message: string;
}

export interface ParsedImportResult {
  rows: ImportedWorkPackageRow[];
  errors: ImportRowError[];
}

export const IMPORT_FIELD_LABELS: Record<ImportTargetField, string> = {
  subject: "Subject / Perihal (Wajib)",
  type: "Type / Tipe",
  status: "Status",
  priority: "Priority / Prioritas",
  parent: "Parent / Induk",
  assignee: "Assignee / PIC",
  startDate: "Start Date / Tanggal Start",
  dueDate: "Due Date / Tanggal Selesai",
  duration: "Durasi (Opsional)",
  progress: "Progress (%)",
  predecessor: "Predecessor / Mengikuti",
  description: "Deskripsi / Catatan",
};

export const IMPORT_CSV_TEMPLATE = [
  "subject,type,status,priority,parent,assignee,startDate,dueDate,progress,predecessor,description",
  "Summary Task 1: Analisis,SUMMARY_TASK,IN_PROGRESS,HIGH,,albert,,,,Tahap awal analisis kebutuhan",
  "Kickoff & Requirement,TASK,DONE,HIGH,Summary Task 1: Analisis,albert,2026-12-01,2026-12-03,100,,Diskusi scope tim internal",
  "Desain Arsitektur,TASK,IN_PROGRESS,NORMAL,Summary Task 1: Analisis,albert,2026-12-04,2026-12-07,50,Kickoff & Requirement,Dokumen arsitektur sistem",
  "Sign-off Desain,MILESTONE,NEW,HIGH,Summary Task 1: Analisis,albert,2026-12-08,2026-12-08,0,Desain Arsitektur,Persetujuan final desain",
].join("\n");

const HEADER_ALIAS_MAP: Record<string, ImportTargetField> = {
  // Subject (ID / EN / OpenProject)
  subject: "subject",
  perihal: "subject",
  judul: "subject",
  task: "subject",
  tugas: "subject",
  name: "subject",
  nama: "subject",
  title: "subject",
  workpackage: "subject",
  kegiatan: "subject",
  aktivitas: "subject",
  // Type
  type: "type",
  tipe: "type",
  jenis: "type",
  // Status
  status: "status",
  state: "status",
  // Priority
  priority: "priority",
  prioritas: "priority",
  // Parent
  parent: "parent",
  parentsubject: "parent",
  parentid: "parent",
  induk: "parent",
  // Assignee
  assignee: "assignee",
  assigneeemail: "assignee",
  assignedto: "assignee",
  penanggungjawab: "assignee",
  ditugaskanke: "assignee",
  pic: "assignee",
  // Start Date
  startdate: "startDate",
  start: "startDate",
  tanggalstart: "startDate",
  tanggalmulai: "startDate",
  tglmulai: "startDate",
  tglstart: "startDate",
  mulai: "startDate",
  // Due Date
  duedate: "dueDate",
  due: "dueDate",
  finishdate: "dueDate",
  enddate: "dueDate",
  end: "dueDate",
  tanggalselesai: "dueDate",
  tanggalberakhir: "dueDate",
  tglselesai: "dueDate",
  selesai: "dueDate",
  // Duration
  duration: "duration",
  durasi: "duration",
  // Progress
  progress: "progress",
  progres: "progress",
  done: "progress",
  percentdone: "progress",
  persenselesai: "progress",
  persen: "progress",
  // Predecessor
  predecessor: "predecessor",
  predecessors: "predecessor",
  dependson: "predecessor",
  follows: "predecessor",
  mengikuti: "predecessor",
  mendahului: "predecessor",
  ketergantungan: "predecessor",
  // Description
  description: "description",
  deskripsi: "description",
  catatan: "description",
  notes: "description",
  keterangan: "description",
};

function normalizeHeaderToken(header: unknown): string {
  return String(header ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function findHeaderRowIndex(matrix: unknown[][]): number {
  const maxScan = Math.min(6, matrix.length);
  let bestRowIdx = 0;
  let bestScore = -1;

  for (let r = 0; r < maxScan; r++) {
    const row = matrix[r];
    if (!row) continue;
    let score = 0;
    let hasSubjectHeader = false;
    for (const cell of row) {
      const token = normalizeHeaderToken(cell);
      const mapped = HEADER_ALIAS_MAP[token];
      if (mapped) {
        score += mapped === "subject" ? 3 : 1;
        if (mapped === "subject") hasSubjectHeader = true;
      }
    }
    if (hasSubjectHeader && score > bestScore) {
      bestScore = score;
      bestRowIdx = r;
    }
  }

  return bestRowIdx;
}

/**
 * @description Menormalkan matriks hasil export OpenProject (melewati baris judul banner & menggabungkan baris duplikat relasi induk/anak/predecessor)
 * @param {unknown[][]} rawMatrix - Matriks mentah dari CSV, XLS, atau XLSX
 * @returns {string[][]} Matriks bersih berbaris tunggal per Work Package
 */
export function normalizeImportedMatrix(rawMatrix: unknown[][]): string[][] {
  if (rawMatrix.length === 0) return [];

  const headerIdx = findHeaderRowIndex(rawMatrix);
  const sliced = rawMatrix.slice(headerIdx);
  if (sliced.length === 0) return [];

  const headerRow = sliced[0];
  const relationColIdx = headerRow.findIndex((cell) => {
    const token = normalizeHeaderToken(cell);
    return (
      token === "relationtype" ||
      token === "tiperelasi" ||
      token === "jenisrelasi"
    );
  });

  // Format tabel tunggal standar (bukan OpenProject export with relations)
  if (relationColIdx === -1) {
    return sliced.map((row) =>
      row.map((cell) => (cell === null || cell === undefined ? "" : String(cell).trim()))
    );
  }

  // OpenProject Export with Relations: sisi kiri = WP utama, tengah = Relation type/Lag, sisi kanan = WP terkait
  const findColInRange = (
    startCol: number,
    endCol: number,
    targetNames: string[]
  ): number => {
    for (let c = startCol; c < endCol; c++) {
      const token = normalizeHeaderToken(headerRow[c]);
      if (targetNames.includes(token)) return c;
    }
    return -1;
  };

  const leftCols = {
    id: findColInRange(0, relationColIdx, ["id"]),
    type: findColInRange(0, relationColIdx, ["type", "tipe", "jenis"]),
    subject: findColInRange(0, relationColIdx, ["subject", "perihal", "judul", "task", "name"]),
    status: findColInRange(0, relationColIdx, ["status", "state"]),
    priority: findColInRange(0, relationColIdx, ["priority", "prioritas"]),
    assignee: findColInRange(0, relationColIdx, ["assignee", "penanggungjawab", "pic"]),
    startDate: findColInRange(0, relationColIdx, ["startdate", "tanggalstart", "tanggalmulai", "start"]),
    dueDate: findColInRange(0, relationColIdx, ["duedate", "tanggalselesai", "finishdate", "enddate", "due"]),
    duration: findColInRange(0, relationColIdx, ["duration", "durasi"]),
    progress: findColInRange(0, relationColIdx, ["progress", "progres", "done", "percentdone", "persenselesai"]),
    description: findColInRange(0, relationColIdx, ["description", "deskripsi", "catatan"]),
  };

  const totalCols = headerRow.length;
  const rightCols = {
    id: findColInRange(relationColIdx + 1, totalCols, ["id"]),
    type: findColInRange(relationColIdx + 1, totalCols, ["type", "tipe", "jenis"]),
    subject: findColInRange(relationColIdx + 1, totalCols, ["subject", "perihal", "judul", "task", "name"]),
    status: findColInRange(relationColIdx + 1, totalCols, ["status", "state"]),
    priority: findColInRange(relationColIdx + 1, totalCols, ["priority", "prioritas"]),
    startDate: findColInRange(relationColIdx + 1, totalCols, ["startdate", "tanggalstart", "tanggalmulai", "start"]),
    dueDate: findColInRange(relationColIdx + 1, totalCols, ["duedate", "tanggalselesai", "finishdate", "enddate", "due"]),
    duration: findColInRange(relationColIdx + 1, totalCols, ["duration", "durasi"]),
    description: findColInRange(relationColIdx + 1, totalCols, ["description", "deskripsi", "catatan"]),
  };

  interface ConsolidatedEntry {
    subject: string;
    type: string;
    status: string;
    priority: string;
    parent: string;
    assignee: string;
    startDate: string;
    dueDate: string;
    duration: string;
    progress: string;
    predecessors: Set<string>;
    description: string;
  }

  const entries = new Map<string, ConsolidatedEntry>();
  const readStr = (row: unknown[], idx: number): string => {
    if (idx < 0 || idx >= row.length) return "";
    const v = row[idx];
    return v === null || v === undefined ? "" : String(v).trim();
  };

  const upsertEntry = (
    key: string,
    payload: Omit<ConsolidatedEntry, "parent" | "predecessors">
  ): ConsolidatedEntry => {
    const existing = entries.get(key);
    if (existing) return existing;
    const created: ConsolidatedEntry = {
      ...payload,
      parent: "",
      predecessors: new Set<string>(),
    };
    entries.set(key, created);
    return created;
  };

  for (let r = 1; r < sliced.length; r++) {
    const row = sliced[r];
    if (!row || row.every((c) => c === null || c === undefined || String(c).trim() === "")) {
      continue;
    }

    const leftSubject = readStr(row, leftCols.subject);
    if (!leftSubject) continue;
    const leftId = readStr(row, leftCols.id);
    const leftKey = leftId || leftSubject.toLowerCase();

    const leftEntry = upsertEntry(leftKey, {
      subject: leftSubject,
      type: readStr(row, leftCols.type),
      status: readStr(row, leftCols.status),
      priority: readStr(row, leftCols.priority),
      assignee: readStr(row, leftCols.assignee),
      startDate: readStr(row, leftCols.startDate),
      dueDate: readStr(row, leftCols.dueDate),
      duration: readStr(row, leftCols.duration),
      progress: readStr(row, leftCols.progress),
      description: readStr(row, leftCols.description),
    });

    const relType = normalizeHeaderToken(row[relationColIdx]);
    const rightSubject = readStr(row, rightCols.subject);
    if (!relType || !rightSubject) continue;

    const rightId = readStr(row, rightCols.id);
    const rightKey = rightId || rightSubject.toLowerCase();
    const rightEntry = upsertEntry(rightKey, {
      subject: rightSubject,
      type: readStr(row, rightCols.type),
      status: readStr(row, rightCols.status),
      priority: readStr(row, rightCols.priority),
      assignee: "",
      startDate: readStr(row, rightCols.startDate),
      dueDate: readStr(row, rightCols.dueDate),
      duration: readStr(row, rightCols.duration),
      progress: "",
      description: readStr(row, rightCols.description),
    });

    if (relType === "anakdari" || relType === "childof") {
      if (!leftEntry.parent) leftEntry.parent = rightEntry.subject;
    } else if (relType === "indukdari" || relType === "parentof") {
      if (!rightEntry.parent) rightEntry.parent = leftEntry.subject;
    } else if (relType === "mengikuti" || relType === "follows") {
      leftEntry.predecessors.add(rightEntry.subject);
    } else if (relType === "mendahului" || relType === "precedes") {
      rightEntry.predecessors.add(leftEntry.subject);
    }
  }

  const out: string[][] = [
    [
      "subject",
      "type",
      "status",
      "priority",
      "parent",
      "assignee",
      "startDate",
      "dueDate",
      "duration",
      "progress",
      "predecessor",
      "description",
    ],
  ];

  for (const item of entries.values()) {
    out.push([
      item.subject,
      item.type,
      item.status,
      item.priority,
      item.parent,
      item.assignee,
      item.startDate,
      item.dueDate,
      item.duration,
      item.progress,
      Array.from(item.predecessors).join(";"),
      item.description,
    ]);
  }

  return out;
}

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1,
  januari: 1,
  january: 1,
  feb: 2,
  februari: 2,
  february: 2,
  mar: 3,
  maret: 3,
  march: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  agu: 8,
  agustus: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  des: 12,
  desember: 12,
  dec: 12,
  december: 12,
};

/**
 * @description Mendeteksi pemisah kolom CSV (, ; atau tab) dari baris header pertama
 * @param {string} headerLine - Baris pertama CSV
 * @returns {string} Karakter delimiter terbaik
 */
function detectCsvDelimiter(headerLine: string): string {
  const candidates = [",", ";", "\t"];
  let best = ",";
  let bestCount = 0;

  for (const delimiter of candidates) {
    let inQuotes = false;
    let count = 0;
    for (let i = 0; i < headerLine.length; i++) {
      const ch = headerLine[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === delimiter && !inQuotes) count++;
    }
    if (count > bestCount) {
      bestCount = count;
      best = delimiter;
    }
  }

  return best;
}

/**
 * @description Mem-parsing teks CSV (RFC-4180, mendukung koma/titik-koma dan BOM) menjadi matriks string
 * @param {string} rawText - Isi file CSV mentah
 * @returns {string[][]} Matriks baris dan kolom
 */
export function parseCsvMatrix(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, "");
  const firstNewline = text.search(/\r?\n/);
  const firstLine = firstNewline === -1 ? text : text.slice(0, firstNewline);
  const delimiter = detectCsvDelimiter(firstLine);

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = "";
    } else if (ch === "\r" && next === "\n") {
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell !== "")) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell !== "")) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = "";
    } else {
      currentCell += ch;
    }
  }

  currentRow.push(currentCell.trim());
  if (currentRow.some((cell) => cell !== "")) {
    rows.push(currentRow);
  }

  return normalizeImportedMatrix(rows);
}

/**
 * @description Mendeteksi pemetaan kolom secara otomatis dari baris header CSV/XLSX (OpenProject ID/EN & custom)
 * @param {unknown[]} rawHeaders - Array nama kolom pada baris pertama
 * @returns {ColumnMapping} Peta field target ke indeks kolom
 */
export function detectColumnMapping(rawHeaders: unknown[]): ColumnMapping {
  const mapping: ColumnMapping = {};

  rawHeaders.forEach((header, idx) => {
    const normalized = String(header ?? "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
    const mapped = HEADER_ALIAS_MAP[normalized];
    if (mapped && mapping[mapped] === undefined) {
      mapping[mapped] = idx;
    }
  });

  return mapping;
}

export type DateOrderPreference = "DMY" | "MDY";

function buildValidatedUtcDate(
  year: number,
  month: number,
  day: number
): string | "INVALID" {
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return "INVALID";
  }
  return formatUtcDateString(d);
}

/**
 * @description Mendeteksi konvensi urutan tanggal slash (DD/MM/YYYY vs MM/DD/YYYY) secara konsisten di seluruh baris
 * @param {unknown[][]} matrix - Matriks baris data
 * @param {ColumnMapping} mapping - Peta kolom aktif
 * @returns {DateOrderPreference} "DMY" atau "MDY"
 */
export function detectSlashDateOrder(
  matrix: unknown[][],
  mapping: ColumnMapping
): DateOrderPreference {
  const dateCols = [mapping.startDate, mapping.dueDate].filter(
    (idx): idx is number => idx !== undefined
  );
  let sawFirstOver12 = false;
  let sawSecondOver12 = false;

  for (let r = 1; r < matrix.length; r++) {
    const row = matrix[r];
    if (!row) continue;
    for (const colIdx of dateCols) {
      const val = String(row[colIdx] ?? "").trim();
      const match = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s.*)?$/.exec(val);
      if (!match) continue;
      const first = Number(match[1]);
      const second = Number(match[2]);
      if (first > 12) sawFirstOver12 = true;
      if (second > 12) sawSecondOver12 = true;
    }
  }

  if (sawSecondOver12 && !sawFirstOver12) {
    return "MDY";
  }
  return "DMY";
}

/**
 * @description Menormalkan berbagai format tanggal (ISO, DD/MM/YYYY, MM/DD/YYYY, teks bulan ID/EN, Date, atau serial Excel)
 * @param {unknown} rawValue - Nilai tanggal mentah dari sel CSV/Excel
 * @param {DateOrderPreference} dateOrder - Urutan hari/bulan untuk format angka slash (default DMY)
 * @returns {string | null} Tanggal YYYY-MM-DD, null jika kosong, atau "INVALID" jika format salah
 */
export function normalizeImportDate(
  rawValue: unknown,
  dateOrder: DateOrderPreference = "DMY"
): string | null {
  if (rawValue === null || rawValue === undefined) return null;

  if (rawValue instanceof Date) {
    if (Number.isNaN(rawValue.getTime())) return "INVALID";
    return formatUtcDateString(rawValue);
  }

  if (typeof rawValue === "number" && !Number.isNaN(rawValue)) {
    const excelEpochMs = Date.UTC(1899, 11, 30);
    const utcDate = new Date(excelEpochMs + Math.round(rawValue) * 86_400_000);
    return formatUtcDateString(utcDate);
  }

  const str = String(rawValue).trim();
  if (!str || str === "-" || str === "—") return null;

  // YYYY-MM-DD or YYYY/MM/DD (with optional time)
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(str);
  if (isoMatch) {
    return buildValidatedUtcDate(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3])
    );
  }

  // DD/MM/YYYY or MM/DD/YYYY according to detected file-wide dateOrder
  const slashMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s.*)?$/.exec(str);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);
    if (dateOrder === "MDY" || (second > 12 && first <= 12)) {
      return buildValidatedUtcDate(year, first, second);
    }
    return buildValidatedUtcDate(year, second, first);
  }

  // DD MMM YYYY (e.g. "29 Nov 2026" or "29 November 2026")
  const textDmyMatch = /^(\d{1,2})[\s-]+([a-zA-Z]+)[\s,-]+(\d{4})$/.exec(str);
  if (textDmyMatch) {
    const day = Number(textDmyMatch[1]);
    const monthNum = MONTH_NAME_MAP[textDmyMatch[2].toLowerCase()];
    const year = Number(textDmyMatch[3]);
    if (!monthNum) return "INVALID";
    return buildValidatedUtcDate(year, monthNum, day);
  }

  // MMM DD, YYYY (e.g. "Nov 29, 2026")
  const textMdyMatch = /^([a-zA-Z]+)\s+(\d{1,2}),?\s+(\d{4})$/.exec(str);
  if (textMdyMatch) {
    const monthNum = MONTH_NAME_MAP[textMdyMatch[1].toLowerCase()];
    const day = Number(textMdyMatch[2]);
    const year = Number(textMdyMatch[3]);
    if (!monthNum) return "INVALID";
    return buildValidatedUtcDate(year, monthNum, day);
  }

  return "INVALID";
}

function normalizeToken(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
}

/**
 * @description Memetakan label teks tipe kegiatan (Indonesia/Inggris/Notion) ke enum WorkPackageTypeValue
 * @param {unknown} raw - Nilai teks mentah
 * @returns {WorkPackageTypeValue} Nilai enum tipe
 */
export function mapTypeValue(raw: unknown): WorkPackageTypeValue {
  const token = normalizeToken(raw);
  if (!token) return "TASK";
  if (
    token === "SUMMARY_TASK" ||
    token === "SUMMARYTASK" ||
    token === "PHASE" ||
    token === "FASE" ||
    token === "STAGE" ||
    token === "EPIC" ||
    token.includes("SUMMARY")
  ) {
    return "PHASE";
  }
  if (token === "MILESTONE" || token === "TONGGAK") {
    return "MILESTONE";
  }
  if (
    token === "BUG" ||
    token === "ERROR" ||
    token === "ISSUE" ||
    token === "MASALAH"
  ) {
    return "BUG";
  }
  return "TASK";
}

/**
 * @description Memetakan label status (Indonesia/Inggris/Notion default) ke enum WorkPackageStatusValue
 * @param {unknown} raw - Nilai status mentah
 * @returns {WorkPackageStatusValue} Nilai enum status
 */
export function mapStatusValue(raw: unknown): WorkPackageStatusValue {
  const token = normalizeToken(raw);
  if (!token) return "NEW";
  if (
    token === "NEW" ||
    token === "BARU" ||
    token === "NOT_STARTED" ||
    token === "TO_DO" ||
    token === "TODO" ||
    token === "OPEN" ||
    token === "SPECIFIED" ||
    token === "SCHEDULED"
  ) {
    return "NEW";
  }
  if (
    token === "IN_PROGRESS" ||
    token === "SEDANG_BERJALAN" ||
    token === "DALAM_PROSES" ||
    token === "ON_PROGRESS" ||
    token === "STARTED" ||
    token === "CONFIRMED" ||
    token === "IN_DEVELOPMENT"
  ) {
    return "IN_PROGRESS";
  }
  if (
    token === "IN_REVIEW" ||
    token === "REVIEW" ||
    token === "PENINJAUAN" ||
    token === "TESTING" ||
    token === "TEST" ||
    token === "UAT" ||
    token === "ON_HOLD"
  ) {
    return "IN_REVIEW";
  }
  if (
    token === "DONE" ||
    token === "SELESAI" ||
    token === "CLOSED" ||
    token === "DITUTUP" ||
    token === "COMPLETED" ||
    token === "RESOLVED"
  ) {
    return "DONE";
  }
  if (
    token === "BLOCKED" ||
    token === "TERHAMBAT" ||
    token === "TERBLOKIR" ||
    token === "REJECTED" ||
    token === "DITOLAK"
  ) {
    return "BLOCKED";
  }
  return "NEW";
}

/**
 * @description Memetakan label prioritas ke enum PriorityValue
 * @param {unknown} raw - Nilai prioritas mentah
 * @returns {PriorityValue} Nilai enum prioritas
 */
export function mapPriorityValue(raw: unknown): PriorityValue {
  const token = normalizeToken(raw);
  if (!token) return "NORMAL";
  if (token === "LOW" || token === "RENDAH") return "LOW";
  if (token === "HIGH" || token === "TINGGI") return "HIGH";
  if (
    token === "URGENT" ||
    token === "MENDESAK" ||
    token === "CRITICAL" ||
    token === "IMMEDIATE" ||
    token === "SEGERA"
  ) {
    return "URGENT";
  }
  return "NORMAL";
}

function parseDurationDays(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const match = /(\d+)/.exec(String(raw).trim());
  if (!match) return null;
  const days = Number(match[1]);
  return Number.isFinite(days) && days > 0 ? days : null;
}

/**
 * @description Memvalidasi matriks data tabular (hasil CSV/XLSX) menjadi daftar Work Package terstruktur
 * @param {unknown[][]} matrix - Matriks baris & kolom dengan baris pertama sebagai header
 * @param {ColumnMapping} customMapping - Opsional: pemetaan kolom manual dari UI
 * @returns {ParsedImportResult} Baris valid dan daftar error per nomor baris
 */
export function parseWorkPackageMatrix(
  matrix: unknown[][],
  customMapping?: ColumnMapping
): ParsedImportResult {
  if (matrix.length < 2) {
    return {
      rows: [],
      errors: [
        {
          rowNumber: 1,
          message: "File harus berisi baris header dan minimal 1 baris data.",
        },
      ],
    };
  }

  const columnMapping = customMapping ?? detectColumnMapping(matrix[0]);
  const slashDateOrder = detectSlashDateOrder(matrix, columnMapping);

  if (columnMapping.subject === undefined) {
    return {
      rows: [],
      errors: [
        {
          rowNumber: 1,
          message:
            'Kolom wajib "Subject / Perihal" belum dipetakan. Pilih kolom yang sesuai pada Pemetaan Kolom.',
        },
      ],
    };
  }

  const getCell = (row: unknown[], field: ImportTargetField): unknown => {
    const idx = columnMapping[field];
    return idx !== undefined ? row[idx] : undefined;
  };

  const rows: ImportedWorkPackageRow[] = [];
  const errors: ImportRowError[] = [];

  for (let r = 1; r < matrix.length; r++) {
    const rawRow = matrix[r];
    if (!rawRow || rawRow.every((cell) => String(cell ?? "").trim() === "")) {
      continue;
    }

    const rowNumber = r + 1;
    const subject = String(getCell(rawRow, "subject") ?? "").trim();
    if (!subject) {
      errors.push({ rowNumber, message: "Subject / Perihal wajib diisi." });
      continue;
    }

    const type = mapTypeValue(getCell(rawRow, "type"));
    const status = mapStatusValue(getCell(rawRow, "status"));
    const priority = mapPriorityValue(getCell(rawRow, "priority"));

    const startNormalized = normalizeImportDate(
      getCell(rawRow, "startDate"),
      slashDateOrder
    );
    let dueNormalized = normalizeImportDate(
      getCell(rawRow, "dueDate"),
      slashDateOrder
    );

    if (startNormalized === "INVALID" || dueNormalized === "INVALID") {
      errors.push({
        rowNumber,
        message: `"${subject}": Format tanggal tidak valid (gunakan YYYY-MM-DD, DD/MM/YYYY, atau 29 Nov 2026).`,
      });
      continue;
    }

    // Jika dueDate kosong tapi ada startDate & durasi, hitung dueDate otomatis
    if (startNormalized && !dueNormalized) {
      const durationDays = parseDurationDays(getCell(rawRow, "duration"));
      if (durationDays !== null) {
        dueNormalized = formatUtcDateString(
          addUtcDays(toUtcDay(startNormalized), Math.max(0, durationDays - 1))
        );
      }
    }

    const dateCheck = validateWorkPackageDates(
      type,
      startNormalized,
      dueNormalized
    );
    if (!dateCheck.ok) {
      errors.push({
        rowNumber,
        message: `"${subject}": ${dateCheck.error} (Start: ${startNormalized ?? "—"}, Due: ${dueNormalized ?? "—"})`,
      });
      continue;
    }

    const rawProgress = getCell(rawRow, "progress");
    let progress = status === "DONE" ? 100 : 0;
    if (rawProgress !== undefined && String(rawProgress).trim() !== "") {
      const cleaned = Number(String(rawProgress).replace("%", "").trim());
      const parsed = parseProgressValue(cleaned);
      if (parsed === null) {
        errors.push({
          rowNumber,
          message: "Progress harus angka 0 sampai 100.",
        });
        continue;
      }
      progress = parsed;
    }

    const parentRaw = String(getCell(rawRow, "parent") ?? "").trim();
    const assigneeRaw = String(getCell(rawRow, "assignee") ?? "").trim();
    const descRaw = String(getCell(rawRow, "description") ?? "").trim();
    const predRaw = String(getCell(rawRow, "predecessor") ?? "").trim();

    const predecessorSubjects = predRaw
      ? predRaw
          .split(/[;|]/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    rows.push({
      rowNumber,
      subject,
      type,
      status,
      priority,
      parentSubject: parentRaw || null,
      assigneeIdentifier: assigneeRaw || null,
      startDate: dateCheck.data.startDate
        ? formatUtcDateString(dateCheck.data.startDate)
        : null,
      dueDate: dateCheck.data.dueDate
        ? formatUtcDateString(dateCheck.data.dueDate)
        : null,
      progress,
      predecessorSubjects,
      description: descRaw || null,
    });
  }

  return { rows, errors };
}
