export type TableColumnKey =
  | "subject"
  | "status"
  | "assignee"
  | "start"
  | "due"
  | "progress";

export type TableColumnWidths = Record<TableColumnKey, number>;

export const DEFAULT_TABLE_COLUMN_WIDTHS: TableColumnWidths = {
  subject: 250,
  status: 102,
  assignee: 118,
  start: 112,
  due: 112,
  progress: 64,
};

export const MIN_TABLE_COLUMN_WIDTHS: TableColumnWidths = {
  subject: 150,
  status: 72,
  assignee: 80,
  start: 84,
  due: 84,
  progress: 48,
};

export const MAX_TABLE_COLUMN_WIDTH = 640;

const COLUMN_ORDER: readonly TableColumnKey[] = [
  "subject",
  "status",
  "assignee",
  "start",
  "due",
  "progress",
];

/**
 * @description Membatasi lebar sebuah kolom tabel ke rentang minimum dan maksimum yang aman
 * @param {TableColumnKey} column - Nama kolom tabel
 * @param {number} widthPx - Lebar target dalam piksel
 * @returns {number} Lebar kolom yang sudah dinormalisasi
 */
export function clampColumnWidth(
  column: TableColumnKey,
  widthPx: number
): number {
  if (!Number.isFinite(widthPx)) {
    return DEFAULT_TABLE_COLUMN_WIDTHS[column];
  }
  const min = MIN_TABLE_COLUMN_WIDTHS[column];
  return Math.min(MAX_TABLE_COLUMN_WIDTH, Math.max(min, Math.round(widthPx)));
}

/**
 * @description Menormalkan konfigurasi lebar seluruh kolom tabel agar selalu lengkap dan valid
 * @param {Partial<TableColumnWidths> | null | undefined} input - Konfigurasi tersimpan
 * @returns {TableColumnWidths} Peta lebar kolom lengkap yang valid
 */
export function normalizeTableColumnWidths(
  input: Partial<TableColumnWidths> | null | undefined
): TableColumnWidths {
  return {
    subject: clampColumnWidth(
      "subject",
      input?.subject ?? DEFAULT_TABLE_COLUMN_WIDTHS.subject
    ),
    status: clampColumnWidth(
      "status",
      input?.status ?? DEFAULT_TABLE_COLUMN_WIDTHS.status
    ),
    assignee: clampColumnWidth(
      "assignee",
      input?.assignee ?? DEFAULT_TABLE_COLUMN_WIDTHS.assignee
    ),
    start: clampColumnWidth(
      "start",
      input?.start ?? DEFAULT_TABLE_COLUMN_WIDTHS.start
    ),
    due: clampColumnWidth(
      "due",
      input?.due ?? DEFAULT_TABLE_COLUMN_WIDTHS.due
    ),
    progress: clampColumnWidth(
      "progress",
      input?.progress ?? DEFAULT_TABLE_COLUMN_WIDTHS.progress
    ),
  };
}

/**
 * @description Menghasilkan nilai CSS grid-template-columns sesuai lebar masing-masing kolom tabel
 * @param {TableColumnWidths} widths - Lebar tiap kolom dalam piksel
 * @returns {string} String CSS grid-template-columns
 */
export function buildTableGridTemplate(widths: TableColumnWidths): string {
  return COLUMN_ORDER.map((key) => `${widths[key]}px`).join(" ");
}

/**
 * @description Menghitung total lebar minimum kontainer tabel agar seluruh kolom tidak terpotong
 * @param {TableColumnWidths} widths - Lebar tiap kolom dalam piksel
 * @returns {number} Total lebar kontainer dalam piksel
 */
export function computeTableTotalWidth(widths: TableColumnWidths): number {
  const sum = COLUMN_ORDER.reduce((acc, key) => acc + widths[key], 0);
  return sum + 16;
}
