import { describe, expect, it } from "vitest";
import {
  buildInlineEditPatch,
  getInitialInlineValue,
  isInlineFieldEditable,
} from "@/lib/gantt/inline-edit-utils";
import type { WorkPackageRowItem } from "@/lib/types/timeline";

const baseTask: WorkPackageRowItem = {
  id: "wp-task-1",
  projectId: "proj-1",
  parentId: "wp-phase-1",
  type: "TASK",
  subject: "Desain Database",
  description: null,
  status: "IN_PROGRESS",
  priority: "NORMAL",
  assigneeId: "user-1",
  assignee: {
    id: "user-1",
    name: "albert",
    email: "albert@internal.local",
    role: "ADMIN",
  },
  authorId: "user-1",
  author: { id: "user-1", name: "albert" },
  startDate: "2026-12-01T00:00:00.000Z",
  dueDate: "2026-12-05T00:00:00.000Z",
  progress: 40,
  position: 1,
};

describe("inline-edit-utils", () => {
  it("disables startDate, dueDate, and progress inline edits for parents with children", () => {
    expect(isInlineFieldEditable("subject", true)).toBe(true);
    expect(isInlineFieldEditable("status", true)).toBe(true);
    expect(isInlineFieldEditable("assignee", true)).toBe(true);
    expect(isInlineFieldEditable("startDate", true)).toBe(false);
    expect(isInlineFieldEditable("dueDate", true)).toBe(false);
    expect(isInlineFieldEditable("progress", true)).toBe(false);
    expect(isInlineFieldEditable("progress", false)).toBe(true);
  });

  it("reads initial inline values consistently", () => {
    expect(getInitialInlineValue(baseTask, "type")).toBe("TASK");
    expect(getInitialInlineValue(baseTask, "subject")).toBe("Desain Database");
    expect(getInitialInlineValue(baseTask, "status")).toBe("IN_PROGRESS");
    expect(getInitialInlineValue(baseTask, "assignee")).toBe("user-1");
    expect(getInitialInlineValue(baseTask, "startDate")).toBe("2026-12-01");
    expect(getInitialInlineValue(baseTask, "dueDate")).toBe("2026-12-05");
    expect(getInitialInlineValue(baseTask, "progress")).toBe("40");
  });

  it("builds PATCH payloads only when changed and clamps/normalizes edge cases", () => {
    expect(buildInlineEditPatch(baseTask, "subject", "   ", false)).toBeNull();
    expect(
      buildInlineEditPatch(baseTask, "subject", "Desain Database", false)
    ).toBeNull();
    expect(
      buildInlineEditPatch(baseTask, "subject", "  Desain Skema DB  ", false)
    ).toEqual({ subject: "Desain Skema DB" });

    expect(buildInlineEditPatch(baseTask, "status", "DONE", false)).toEqual({
      status: "DONE",
    });
    expect(buildInlineEditPatch(baseTask, "assignee", "", false)).toEqual({
      assigneeId: null,
    });
    expect(buildInlineEditPatch(baseTask, "progress", "150", false)).toEqual({
      progress: 100,
    });
    expect(buildInlineEditPatch(baseTask, "progress", "-10", false)).toEqual({
      progress: 0,
    });
    expect(buildInlineEditPatch(baseTask, "dueDate", "2026-12-10", true)).toBeNull();

    const milestone: WorkPackageRowItem = {
      ...baseTask,
      id: "wp-mls-1",
      type: "MILESTONE",
      startDate: "2026-12-05T00:00:00.000Z",
      dueDate: "2026-12-05T00:00:00.000Z",
    };
    expect(
      buildInlineEditPatch(milestone, "startDate", "2026-12-12", false)
    ).toEqual({
      startDate: "2026-12-12",
      dueDate: "2026-12-12",
    });
  });
});
