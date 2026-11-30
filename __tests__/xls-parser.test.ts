import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { parseXlsBufferToMatrix } from "@/lib/import/xls-parser";
import {
  normalizeImportedMatrix,
  parseWorkPackageMatrix,
} from "@/lib/import/work-package-import";

describe("xls-parser & OpenProject relation export normalization", () => {
  it("normalizes OpenProject export with title banner, duplicated relation rows, and parent/predecessor links", () => {
    const rawMatrix: unknown[][] = [
      ["Paket-Penugasan", null, null, null, null, null, null, null, "Relasi"],
      [
        null,
        "ID",
        "Tipe",
        "Perihal",
        "Status",
        "Tanggal start",
        "Tanggal selesai",
        "Durasi",
        "Deskripsi",
        null,
        "Relation type",
        "Lag",
        "Deskripsi",
        "ID",
        "Tipe",
        "Perihal",
        "Status",
        "Tanggal start",
        "Tanggal selesai",
        "Durasi",
      ],
      [
        null,
        "64",
        "Summary task",
        "Kick-off dan daftar unit AC target",
        "In progress",
        "11/09/2026",
        "11/23/2026",
        "11",
        null,
        null,
        "anak dari",
        null,
        null,
        "41",
        "Task",
        "Persiapan",
        "In progress",
        "11/09/2026",
        "11/27/2026",
        "15",
      ],
      [
        null,
        "41",
        "Task",
        "Persiapan",
        "In progress",
        "11/09/2026",
        "11/27/2026",
        "15",
        null,
        null,
        "induk dari",
        null,
        null,
        "64",
        "Summary task",
        "Kick-off dan daftar unit AC target",
        "In progress",
        "11/09/2026",
        "11/23/2026",
        "11",
      ],
      [
        null,
        "41",
        "Task",
        "Persiapan",
        "In progress",
        "11/09/2026",
        "11/27/2026",
        "15",
        null,
        null,
        "induk dari",
        null,
        null,
        "66",
        "Summary task",
        "Survei posisi unit",
        "New",
        "11/19/2026",
        "11/27/2026",
        "7",
      ],
      [
        null,
        "66",
        "Summary task",
        "Survei posisi unit",
        "New",
        "11/19/2026",
        "11/27/2026",
        "7",
        null,
        null,
        "mengikuti",
        null,
        null,
        "64",
        "Summary task",
        "Kick-off dan daftar unit AC target",
        "In progress",
        "11/09/2026",
        "11/23/2026",
        "11",
      ],
    ];

    const normalized = normalizeImportedMatrix(rawMatrix);
    const parsed = parseWorkPackageMatrix(normalized);

    expect(parsed.errors).toEqual([]);
    // 3 item unik: Kick-off (64), Persiapan (41), Survei (66)
    expect(parsed.rows).toHaveLength(3);

    const kickoff = parsed.rows.find(
      (r) => r.subject === "Kick-off dan daftar unit AC target"
    );
    const survei = parsed.rows.find((r) => r.subject === "Survei posisi unit");
    const persiapan = parsed.rows.find((r) => r.subject === "Persiapan");

    expect(kickoff?.parentSubject).toBe("Persiapan");
    expect(kickoff?.startDate).toBe("2026-11-09");
    expect(kickoff?.dueDate).toBe("2026-11-23");

    expect(survei?.parentSubject).toBe("Persiapan");
    expect(survei?.predecessorSubjects).toEqual([
      "Kick-off dan daftar unit AC target",
    ]);
    expect(persiapan?.parentSubject).toBeNull();
  });

  it("parses binary BIFF8 .xls buffer into valid Work Packages", () => {
    const aoa = [
      ["Paket-Penugasan"],
      ["ID", "Tipe", "Perihal", "Status", "Tanggal start", "Tanggal selesai"],
      ["1", "Summary task", "Persiapan Proyek", "In progress", "11/09/2026", "11/20/2026"],
      ["2", "Task", "Pengujian Alat", "New", "11/21/2026", "11/28/2026"],
    ];

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Paket-Penugasan");
    const biffBuffer = XLSX.write(wb, { type: "buffer", bookType: "biff8" }) as Buffer;

    const matrix = parseXlsBufferToMatrix(biffBuffer);
    const parsed = parseWorkPackageMatrix(matrix);

    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({
      subject: "Persiapan Proyek",
      type: "PHASE",
      status: "IN_PROGRESS",
      startDate: "2026-11-09",
      dueDate: "2026-11-20",
    });
    expect(parsed.rows[1]).toMatchObject({
      subject: "Pengujian Alat",
      type: "TASK",
      status: "NEW",
      startDate: "2026-11-21",
      dueDate: "2026-11-28",
    });
  });
});
