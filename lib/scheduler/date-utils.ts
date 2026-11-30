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

/**
 * @description Memformat objek Date menjadi string ISO YYYY-MM-DD berbasis UTC
 * @param {Date | null | undefined} date - Tanggal yang akan diformat
 * @returns {string} String YYYY-MM-DD atau string kosong jika null
 */
export function formatUtcDateString(date: Date | null | undefined): string {
  if (!date) return "";
  return toUtcDay(date).toISOString().slice(0, 10);
}
