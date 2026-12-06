const MS_PER_DAY = 86_400_000;

/**
 * @description Menormalkan objek Date atau string tanggal ke UTC tengah malam (00:00:00.000Z)
 * @param {Date | string} input - Tanggal input
 * @returns {Date} Objek Date pada pukul 00:00:00 UTC
 */
export function toUtcDay(input: Date | string): Date {
  if (typeof input === "string") {
    const isoDatePrefix = input.slice(0, 10);
    const parts = isoDatePrefix.split("-").map(Number);
    if (parts.length === 3 && parts.every((n) => !Number.isNaN(n))) {
      return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    }
  }
  const date = input instanceof Date ? input : new Date(input);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/**
 * @description Menambahkan sejumlah hari kalender pada tanggal UTC tanpa efek DST
 * @param {Date} date - Tanggal awal dalam UTC
 * @param {number} days - Jumlah hari yang ditambahkan (bisa negatif)
 * @returns {Date} Tanggal baru hasil penambahan
 */
export function addUtcDays(date: Date, days: number): Date {
  const normalized = toUtcDay(date);
  return new Date(normalized.getTime() + days * MS_PER_DAY);
}

/**
 * @description Menghitung selisih hari bulat antara dua tanggal dalam UTC
 * @param {Date} start - Tanggal mulai
 * @param {Date} end - Tanggal selesai
 * @returns {number} Jumlah hari (end - start)
 */
export function diffUtcDays(start: Date, end: Date): number {
  const startUtc = toUtcDay(start).getTime();
  const endUtc = toUtcDay(end).getTime();
  return Math.round((endUtc - startUtc) / MS_PER_DAY);
}

const SHORT_MONTHS_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

/**
 * @description Memformat objek Date menjadi string ISO YYYY-MM-DD berbasis UTC
 * @param {Date | null | undefined} date - Tanggal yang akan diformat
 * @returns {string} String YYYY-MM-DD atau string kosong jika null
 */
export function formatUtcDateString(date: Date | null | undefined): string {
  if (!date) return "";
  return toUtcDay(date).toISOString().slice(0, 10);
}

/**
 * @description Memformat rentang tanggal ringkas untuk label pekerjaan pada bar Gantt Chart
 * @param {Date | string | null | undefined} startDate - Tanggal mulai
 * @param {Date | string | null | undefined} dueDate - Tanggal selesai
 * @returns {string} Label tanggal ringkas (misal "01 Des - 05 Des" atau "10 Des")
 */
export function formatCompactDateRange(
  startDate: Date | string | null | undefined,
  dueDate: Date | string | null | undefined
): string {
  if (!startDate && !dueDate) return "";
  const start = toUtcDay(startDate ?? dueDate!);
  const due = toUtcDay(dueDate ?? startDate!);

  const formatSingle = (d: Date, includeYear: boolean) => {
    const day = String(d.getUTCDate()).padStart(2, "0");
    const mon = SHORT_MONTHS_ID[d.getUTCMonth()];
    return includeYear ? `${day} ${mon} ${d.getUTCFullYear()}` : `${day} ${mon}`;
  };

  const crossYear = start.getUTCFullYear() !== due.getUTCFullYear();
  if (start.getTime() === due.getTime()) {
    return formatSingle(start, false);
  }
  return `${formatSingle(start, crossYear)} - ${formatSingle(due, crossYear)}`;
}
