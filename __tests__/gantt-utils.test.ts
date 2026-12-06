import { describe, expect, it } from "vitest";
import {
  computeBarGeometry,
  computeTimelineRange,
  flattenWorkPackageTree,
  getDayWidthPx,
  getTickDensityMode,
  stepZoomIn,
  stepZoomOut,
} from "@/lib/gantt/tree-utils";
import { formatCompactDateRange, toUtcDay } from "@/lib/scheduler/date-utils";

describe("gantt tree-utils", () => {
  const items = [
    { id: "p1", parentId: null, position: 1, startDate: "2026-12-01", dueDate: "2026-12-10" },
    { id: "t1", parentId: "p1", position: 1, startDate: "2026-12-01", dueDate: "2026-12-04" },
    { id: "t2", parentId: "p1", position: 2, startDate: "2026-12-05", dueDate: "2026-12-10" },
    { id: "p2", parentId: null, position: 2, startDate: "2026-12-11", dueDate: "2026-12-15" },
  ];

  it("flattens expanded tree with accurate depth", () => {
    const rows = flattenWorkPackageTree(items, new Set());
    expect(rows.map((r) => ({ id: r.item.id, depth: r.depth }))).toEqual([
      { id: "p1", depth: 0 },
      { id: "t1", depth: 1 },
      { id: "t2", depth: 1 },
      { id: "p2", depth: 0 },
    ]);
  });

  it("hides children when parent is collapsed", () => {
    const rows = flattenWorkPackageTree(items, new Set(["p1"]));
    expect(rows.map((r) => r.item.id)).toEqual(["p1", "p2"]);
  });

  it("keeps ancestors visible when filtering a nested child", () => {
    const rows = flattenWorkPackageTree(items, new Set(), new Set(["t2"]));
    expect(rows.map((r) => r.item.id)).toEqual(["p1", "t2"]);
  });

  it("computes bar geometry accurately based on dayWidthPx", () => {
    const rangeStart = toUtcDay("2026-12-01");
    const geom = computeBarGeometry("2026-12-03", "2026-12-05", rangeStart, getDayWidthPx("DAY"));
    expect(geom).toEqual({
      left: 2 * 38,
      width: 3 * 38,
    });
  });

  it("computes timeline range spanning items with padding", () => {
    const range = computeTimelineRange(items, toUtcDay("2026-12-01"));
    expect(range.totalDays).toBeGreaterThan(30);
  });

  it("steps zoom in and out cleanly across preset widths", () => {
    expect(stepZoomIn(20)).toBe(28);
    expect(stepZoomIn(60)).toBe(60);
    expect(stepZoomOut(20)).toBe(16);
    expect(stepZoomOut(4)).toBe(4);
    expect(getTickDensityMode(38)).toBe("DAY");
    expect(getTickDensityMode(16)).toBe("WEEK");
    expect(getTickDensityMode(8)).toBe("MONTH");
  });

  it("formats compact UTC date ranges consistently for bar labels", () => {
    expect(formatCompactDateRange("2026-12-01", "2026-12-05")).toBe(
      "01 Des - 05 Des"
    );
    expect(formatCompactDateRange("2026-12-10", "2026-12-10")).toBe("10 Des");
    expect(formatCompactDateRange("2026-12-28", "2027-01-05")).toBe(
      "28 Des 2026 - 05 Jan 2027"
    );
  });
});
