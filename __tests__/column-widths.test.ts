import { describe, expect, it } from "vitest";
import {
  buildTableGridTemplate,
  clampColumnWidth,
  computeTableTotalWidth,
  DEFAULT_TABLE_COLUMN_WIDTHS,
  MAX_TABLE_COLUMN_WIDTH,
  MIN_TABLE_COLUMN_WIDTHS,
  normalizeTableColumnWidths,
} from "@/lib/gantt/column-widths";

describe("table column-widths", () => {
  it("clamps column widths within minimum and maximum bounds", () => {
    expect(clampColumnWidth("subject", 40)).toBe(MIN_TABLE_COLUMN_WIDTHS.subject);
    expect(clampColumnWidth("status", 9999)).toBe(MAX_TABLE_COLUMN_WIDTH);
    expect(clampColumnWidth("assignee", Number.NaN)).toBe(
      DEFAULT_TABLE_COLUMN_WIDTHS.assignee
    );
    expect(clampColumnWidth("due", 142.4)).toBe(142);
  });

  it("normalizes partial configs and generates grid template and total width", () => {
    const normalized = normalizeTableColumnWidths({
      subject: 320,
      progress: 10,
    });

    expect(normalized.subject).toBe(320);
    expect(normalized.status).toBe(DEFAULT_TABLE_COLUMN_WIDTHS.status);
    expect(normalized.progress).toBe(MIN_TABLE_COLUMN_WIDTHS.progress);

    expect(buildTableGridTemplate(normalized)).toBe(
      "320px 102px 118px 112px 112px 48px"
    );
    expect(computeTableTotalWidth(normalized)).toBe(
      320 + 102 + 118 + 112 + 112 + 48 + 16
    );
  });
});
