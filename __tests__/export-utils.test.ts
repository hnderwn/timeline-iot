import { describe, expect, it } from "vitest";
import {
  buildExportCsvString,
  buildExportRows,
  buildExportXlsBuffer,
  buildExportXlsxBuffer,
} from "@/lib/export/project-export";
import { buildGanttSvgDocument } from "@/lib/export/gantt-svg-export";
import { parseXlsBufferToMatrix } from "@/lib/import/xls-parser";
import { parseXlsxBufferToMatrix } from "@/lib/import/xlsx-parser";
import { flattenWorkPackageTree } from "@/lib/gantt/tree-utils";
import { toUtcDay } from "@/lib/scheduler/date-utils";
import type {
  WorkPackageRelationItem,
  WorkPackageRowItem,
} from "@/lib/types/timeline";

describe("project-export & gantt-svg-export", () => {
  const sampleItems: WorkPackageRowItem[] = [
    {
      id: "p1",
      projectId: "proj-1",
      parentId: null,
      type: "PHASE",
      subject: "Summary Task 1",
      description: "Tahap persiapan",
      status: "IN_PROGRESS",
      priority: "HIGH",
      assigneeId: null,
      assignee: { id: "u1", name: "albert", email: "albert@internal.local", role: "ADMIN" },
      authorId: "u1",
      author: { id: "u1", name: "albert" },
      startDate: "2026-12-01T00:00:00.000Z",
      dueDate: "2026-12-10T00:00:00.000Z",
      progress: 50,
      position: 1,
    },
    {
      id: "t1",
      projectId: "proj-1",
      parentId: "p1",
      type: "TASK",
      subject: "Setup Database",
      description: null,
      status: "DONE",
      priority: "NORMAL",
      assigneeId: "u1",
      assignee: { id: "u1", name: "albert", email: "albert@internal.local", role: "ADMIN" },
      authorId: "u1",
      author: { id: "u1", name: "albert" },
      startDate: "2026-12-01T00:00:00.000Z",
      dueDate: "2026-12-04T00:00:00.000Z",
      progress: 100,
      position: 1,
    },
    {
      id: "m1",
      projectId: "proj-1",
      parentId: "p1",
      type: "MILESTONE",
      subject: "Rilis Beta",
      description: null,
      status: "NEW",
      priority: "HIGH",
      assigneeId: null,
      assignee: null,
      authorId: "u1",
      author: { id: "u1", name: "albert" },
      startDate: "2026-12-10T00:00:00.000Z",
      dueDate: "2026-12-10T00:00:00.000Z",
      progress: 0,
      position: 2,
    },
  ];

  const sampleRelations: WorkPackageRelationItem[] = [
    {
      id: "rel-1",
      predecessorId: "t1",
      successorId: "m1",
      type: "FINISH_TO_START",
      lagDays: 0,
    },
  ];

  it("builds hierarchical CSV, XLSX, and XLS exports that round-trip cleanly", async () => {
    const exportRows = buildExportRows(sampleItems, sampleRelations);
    expect(exportRows).toHaveLength(3);
    expect(exportRows[1].parent).toBe("Summary Task 1");
    expect(exportRows[2].predecessor).toBe("Setup Database");

    const csv = buildExportCsvString(exportRows);
    expect(csv).toContain("Summary Task 1");
    expect(csv).toContain("Setup Database");

    const xlsxBuffer = await buildExportXlsxBuffer("Demo Project", exportRows);
    const xlsxMatrix = await parseXlsxBufferToMatrix(xlsxBuffer);
    expect(xlsxMatrix.length).toBe(4);

    const xlsBuffer = buildExportXlsBuffer("Demo Project", exportRows);
    const xlsMatrix = parseXlsBufferToMatrix(xlsBuffer);
    expect(xlsMatrix.length).toBe(4);
    expect(xlsMatrix[1][0]).toBe("Summary Task 1");
  });

  it("generates Gantt SVG supporting both inside and outside bar labels", () => {
    const rows = flattenWorkPackageTree(sampleItems, new Set());

    const inside = buildGanttSvgDocument({
      projectName: "Demo Project",
      rows,
      relations: sampleRelations,
      rangeStart: toUtcDay("2026-11-28"),
      totalDays: 25,
      dayWidthPx: 28,
      visualSettings: {
        contrast: "default",
        thickness: "normal",
        labelPosition: "inside",
      },
    });

    const outside = buildGanttSvgDocument({
      projectName: "Demo Project",
      rows,
      relations: sampleRelations,
      rangeStart: toUtcDay("2026-11-28"),
      totalDays: 25,
      dayWidthPx: 28,
      visualSettings: {
        contrast: "bold",
        thickness: "thick",
        labelPosition: "outside",
      },
    });

    expect(inside.svg).toContain("<svg");
    expect(inside.svg).toContain("Setup Database");
    expect(inside.svg).toContain("exp-clip-subject");
    expect(inside.svg).toContain("exp-clip-month-");
    expect(outside.width).toBeGreaterThan(inside.width);
    expect(outside.svg).toContain("Setup Database");
  });

  it("prevents overlapping headers on tight zoom and expands canvas for long outside labels", () => {
    const tightItems: WorkPackageRowItem[] = [
      {
        ...sampleItems[1],
        id: "t-short",
        parentId: null,
        subject: "Super Long Task Title That Should Not Spill Out Of Narrow Bars Or Canvas",
        startDate: "2026-12-18T00:00:00.000Z",
        dueDate: "2026-12-19T00:00:00.000Z",
      },
    ];
    const rows = flattenWorkPackageTree(tightItems, new Set());
    const insideTight = buildGanttSvgDocument({
      projectName: "Tight Zoom Project",
      rows,
      relations: [],
      rangeStart: toUtcDay("2026-11-29"),
      totalDays: 25,
      dayWidthPx: 8,
      visualSettings: {
        contrast: "default",
        thickness: "normal",
        labelPosition: "inside",
      },
    });
    const outsideTight = buildGanttSvgDocument({
      projectName: "Tight Zoom Project",
      rows,
      relations: [],
      rangeStart: toUtcDay("2026-11-29"),
      totalDays: 25,
      dayWidthPx: 8,
      visualSettings: {
        contrast: "default",
        thickness: "normal",
        labelPosition: "outside",
      },
    });

    // Narrow 2-day bar at 8px/day is 16px (< 32px), so full subject text is omitted inside bar instead of overflowing
    expect(insideTight.svg).not.toContain(
      "Super Long Task Title That Should Not Spill Out Of Narrow Bars Or Canvas</text></g>"
    );
    expect(outsideTight.width).toBeGreaterThan(insideTight.width);
    expect(outsideTight.svg).toContain("Super Long Task Title");
  });
});
