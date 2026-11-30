import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  buildXlsxTemplateBuffer,
  parseXlsxBufferToMatrix,
} from "@/lib/import/xlsx-parser";
import { parseWorkPackageMatrix } from "@/lib/import/work-package-import";

describe("xlsx-parser (ExcelJS)", () => {
  it("parses generated XLSX template into valid work packages", async () => {
    const buffer = await buildXlsxTemplateBuffer();
    const matrix = await parseXlsxBufferToMatrix(buffer);

    expect(matrix.length).toBe(5);
    const parsed = parseWorkPackageMatrix(matrix);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(4);
    expect(parsed.rows[0].type).toBe("PHASE");
    expect(parsed.rows[3].type).toBe("MILESTONE");
  });

  it("parses OpenProject Indonesian XLSX export with native Date cells", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Export");
    sheet.addRow([
      "id",
      "Tipe",
      "Perihal",
      "Status",
      "Tanggal start",
      "Tanggal selesai",
      "Durasi",
    ]);
    sheet.addRow([
      1,
      "Tugas",
      "Integrasi Excel",
      "Sedang berjalan",
      new Date(Date.UTC(2026, 11, 1)),
      new Date(Date.UTC(2026, 11, 5)),
      "5 hari",
    ]);

    const rawBuffer = await workbook.xlsx.writeBuffer();
    const matrix = await parseXlsxBufferToMatrix(Buffer.from(rawBuffer));
    const parsed = parseWorkPackageMatrix(matrix);

    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({
      subject: "Integrasi Excel",
      type: "TASK",
      status: "IN_PROGRESS",
      startDate: "2026-12-01",
      dueDate: "2026-12-05",
    });
  });
});
