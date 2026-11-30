import { describe, expect, it } from "vitest";
import {
  buildActivityChanges,
  parseProgressValue,
  validateWorkPackageDates,
} from "@/lib/validation/work-package";
import { toUtcDay } from "@/lib/scheduler/date-utils";

describe("work-package validation & activity diff", () => {
  it("rejects dueDate earlier than startDate for regular tasks", () => {
    const result = validateWorkPackageDates("TASK", "2026-12-10", "2026-12-05");
    expect(result.ok).toBe(false);
  });

  it("aligns startDate and dueDate for MILESTONE", () => {
    const result = validateWorkPackageDates("MILESTONE", "2026-12-01", "2026-12-05");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.startDate?.toISOString()).toBe("2026-12-05T00:00:00.000Z");
      expect(result.data.dueDate?.toISOString()).toBe("2026-12-05T00:00:00.000Z");
    }
  });

  it("validates progress range 0..100", () => {
    expect(parseProgressValue(45)).toBe(45);
    expect(parseProgressValue(-1)).toBeNull();
    expect(parseProgressValue(101)).toBeNull();
    expect(parseProgressValue("50")).toBeNull();
  });

  it("builds concise diff object for ActivityLog", () => {
    const changes = buildActivityChanges(
      {
        subject: "Setup Auth",
        type: "TASK",
        status: "NEW",
        priority: "NORMAL",
        assigneeId: null,
        parentId: null,
        startDate: toUtcDay("2026-12-01"),
        dueDate: toUtcDay("2026-12-03"),
        progress: 0,
      },
      {
        subject: "Setup Auth",
        type: "TASK",
        status: "IN_PROGRESS",
        priority: "HIGH",
        assigneeId: null,
        parentId: null,
        startDate: toUtcDay("2026-12-01"),
        dueDate: toUtcDay("2026-12-05"),
        progress: 50,
      }
    );

    expect(changes).toEqual({
      status: { from: "NEW", to: "IN_PROGRESS" },
      priority: { from: "NORMAL", to: "HIGH" },
      progress: { from: 0, to: 50 },
      dueDate: { from: "2026-12-03", to: "2026-12-05" },
    });
  });
});
