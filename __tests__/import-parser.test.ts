import { describe, expect, it } from "vitest";
import {
  detectColumnMapping,
  detectSlashDateOrder,
  normalizeImportDate,
  parseCsvMatrix,
  parseWorkPackageMatrix,
} from "@/lib/import/work-package-import";

describe("work-package-import (CSV & OpenProject export parser)", () => {
  it("parses exact OpenProject Indonesian export headers (id,Tipe,Perihal,Status,Tanggal start,Tanggal selesai,Durasi)", () => {
    const csv = [
      "id,Tipe,Perihal,Status,Tanggal start,Tanggal selesai,Durasi",
      "101,Fase,Persiapan Infrastruktur,Sedang berjalan,2026-12-01,2026-12-05,5 hari",
      "102,Tugas,Setup Server Staging,Baru,06/12/2026,,3 hari",
      "103,Tonggak,Go Live MVP,Selesai,2026-12-10,2026-12-10,1 hari",
    ].join("\n");

    const matrix = parseCsvMatrix(csv);
    const parsed = parseWorkPackageMatrix(matrix);

    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(3);

    expect(parsed.rows[0]).toMatchObject({
      subject: "Persiapan Infrastruktur",
      type: "PHASE",
      status: "IN_PROGRESS",
      startDate: "2026-12-01",
      dueDate: "2026-12-05",
    });

    expect(parsed.rows[1]).toMatchObject({
      subject: "Setup Server Staging",
      type: "TASK",
      status: "NEW",
      startDate: "2026-12-06",
      dueDate: "2026-12-08",
    });

    expect(parsed.rows[2]).toMatchObject({
      subject: "Go Live MVP",
      type: "MILESTONE",
      status: "DONE",
      progress: 100,
    });
  });

  it("detects consistent MM/DD/YYYY slash date order across rows without false inversion", () => {
    const csv = [
      "Perihal,Tanggal start,Tanggal selesai",
      "Task Ambigu,10/11/2026,10/14/2026",
      "Task Jelas MDY,11/25/2026,11/29/2026",
    ].join("\n");

    const matrix = parseCsvMatrix(csv);
    const mapping = detectColumnMapping(matrix[0]);
    expect(detectSlashDateOrder(matrix, mapping)).toBe("MDY");

    const parsed = parseWorkPackageMatrix(matrix);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows[0].startDate).toBe("2026-10-11");
    expect(parsed.rows[0].dueDate).toBe("2026-10-14");
  });

  it("parses semicolon delimited CSV with quotes, BOM, and custom mapping", () => {
    const csv =
      '\uFEFF"Kolom Judul";"Kolom Mulai";"Kolom Selesai"\n' +
      '"Migrasi Database";"29 Nov 2026";"02 Des 2026"';

    const matrix = parseCsvMatrix(csv);
    const mapping = detectColumnMapping(matrix[0]);
    expect(mapping.subject).toBeUndefined();

    const parsed = parseWorkPackageMatrix(matrix, {
      subject: 0,
      startDate: 1,
      dueDate: 2,
    });
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows[0].startDate).toBe("2026-11-29");
    expect(parsed.rows[0].dueDate).toBe("2026-12-02");
  });

  it("normalizes Excel serial numbers, DD/MM/YYYY, and Indonesian/English month names", () => {
    expect(normalizeImportDate("25/12/2026")).toBe("2026-12-25");
    expect(normalizeImportDate("2026-12-25")).toBe("2026-12-25");
    expect(normalizeImportDate("29 Nov 2026")).toBe("2026-11-29");
    expect(normalizeImportDate("15 Mei 2026")).toBe("2026-05-15");
    expect(normalizeImportDate(46000)).toBe("2025-12-09");
    expect(normalizeImportDate("31/02/2026")).toBe("INVALID");
  });

  it("reports clear row-level errors with subject and dates when dueDate < startDate", () => {
    const matrix = [
      ["Perihal", "Status", "Tanggal start", "Tanggal selesai"],
      ["Task Valid", "IN PROGRESS", "2026-12-01", "2026-12-05"],
      ["Task Error", "Baru", "2026-12-10", "2026-12-02"],
    ];

    const parsed = parseWorkPackageMatrix(matrix);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.errors).toHaveLength(1);
    expect(parsed.errors[0].rowNumber).toBe(3);
    expect(parsed.errors[0].message).toContain("Task Error");
  });
});
