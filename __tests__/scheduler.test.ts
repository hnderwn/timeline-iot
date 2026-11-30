import { describe, expect, it } from "vitest";
import {
  computeCascadedSchedule,
  computeSubtreeShiftPatches,
  hasDependencyCycle,
  isHierarchyRelated,
} from "@/lib/scheduler/engine";
import { addUtcDays, diffUtcDays, formatUtcDateString, toUtcDay } from "@/lib/scheduler/date-utils";
import type { DependencyEdge, SchedulableWorkPackage } from "@/lib/scheduler/types";

describe("date-utils", () => {
  it("normalizes string and Date inputs to UTC midnight", () => {
    const d1 = toUtcDay("2026-12-01");
    const d2 = toUtcDay(new Date("2026-12-01T15:30:00+07:00"));
    expect(d1.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(d2.toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });

  it("adds and diffs UTC days cleanly", () => {
    const start = toUtcDay("2026-12-01");
    const end = addUtcDays(start, 4);
    expect(formatUtcDateString(end)).toBe("2026-12-05");
    expect(diffUtcDays(start, end)).toBe(4);
  });
});

describe("hasDependencyCycle & isHierarchyRelated", () => {
  const nodes: SchedulableWorkPackage[] = [
    { id: "phase-1", parentId: null, type: "PHASE", startDate: null, dueDate: null, progress: 0 },
    { id: "task-a", parentId: "phase-1", type: "TASK", startDate: null, dueDate: null, progress: 0 },
    { id: "task-b", parentId: "phase-1", type: "TASK", startDate: null, dueDate: null, progress: 0 },
    { id: "task-c", parentId: null, type: "TASK", startDate: null, dueDate: null, progress: 0 },
  ];

  it("detects self-dependency as a cycle", () => {
    expect(hasDependencyCycle("task-a", "task-a", [], nodes)).toBe(true);
  });

  it("detects parent-child hierarchy conflict", () => {
    expect(isHierarchyRelated("phase-1", "task-a", nodes)).toBe(true);
    expect(hasDependencyCycle("phase-1", "task-a", [], nodes)).toBe(true);
    expect(hasDependencyCycle("task-a", "phase-1", [], nodes)).toBe(true);
  });

  it("detects transitive circular dependencies (A -> B -> C -> A)", () => {
    const edges: DependencyEdge[] = [
      { predecessorId: "task-a", successorId: "task-b", type: "FINISH_TO_START", lagDays: 0 },
      { predecessorId: "task-b", successorId: "task-c", type: "FINISH_TO_START", lagDays: 0 },
    ];
    expect(hasDependencyCycle("task-c", "task-a", edges, nodes)).toBe(true);
    expect(hasDependencyCycle("task-a", "task-c", edges, nodes)).toBe(false);
  });
});

describe("computeCascadedSchedule (Auto Roll-up & Auto-Cascade)", () => {
  it("rolls up min startDate, max dueDate, and average progress from children to parent and grandparent", () => {
    const nodes: SchedulableWorkPackage[] = [
      { id: "root", parentId: null, type: "PHASE", startDate: null, dueDate: null, progress: 0 },
      { id: "phase", parentId: "root", type: "PHASE", startDate: null, dueDate: null, progress: 0 },
      {
        id: "t1",
        parentId: "phase",
        type: "TASK",
        startDate: toUtcDay("2026-12-01"),
        dueDate: toUtcDay("2026-12-03"),
        progress: 100,
      },
      {
        id: "t2",
        parentId: "phase",
        type: "TASK",
        startDate: toUtcDay("2026-12-04"),
        dueDate: toUtcDay("2026-12-10"),
        progress: 50,
      },
    ];

    const patches = computeCascadedSchedule(nodes, []);
    const phasePatch = patches.find((p) => p.id === "phase");
    const rootPatch = patches.find((p) => p.id === "root");

    expect(formatUtcDateString(phasePatch?.startDate)).toBe("2026-12-01");
    expect(formatUtcDateString(phasePatch?.dueDate)).toBe("2026-12-10");
    expect(phasePatch?.progress).toBe(75);

    expect(formatUtcDateString(rootPatch?.startDate)).toBe("2026-12-01");
    expect(formatUtcDateString(rootPatch?.dueDate)).toBe("2026-12-10");
    expect(rootPatch?.progress).toBe(75);
  });

  it("auto-cascades Finish-to-Start successors preserving duration and updates parent roll-up", () => {
    const nodes: SchedulableWorkPackage[] = [
      { id: "p1", parentId: null, type: "PHASE", startDate: toUtcDay("2026-12-01"), dueDate: toUtcDay("2026-12-09"), progress: 0 },
      // t1 digeser mundur hingga 2026-12-08 (awalnya selesai 2026-12-04)
      { id: "t1", parentId: "p1", type: "TASK", startDate: toUtcDay("2026-12-05"), dueDate: toUtcDay("2026-12-08"), progress: 100 },
      // t2 punya durasi 2 hari (span 2: Dec 5 - Dec 7), tergantung t1
      { id: "t2", parentId: "p1", type: "TASK", startDate: toUtcDay("2026-12-05"), dueDate: toUtcDay("2026-12-07"), progress: 0 },
      // m1 adalah milestone tergantung t2
      { id: "m1", parentId: "p1", type: "MILESTONE", startDate: toUtcDay("2026-12-08"), dueDate: toUtcDay("2026-12-08"), progress: 0 },
    ];

    const edges: DependencyEdge[] = [
      { predecessorId: "t1", successorId: "t2", type: "FINISH_TO_START", lagDays: 0 },
      { predecessorId: "t2", successorId: "m1", type: "FINISH_TO_START", lagDays: 0 },
    ];

    const patches = computeCascadedSchedule(nodes, edges);
    const t2Patch = patches.find((p) => p.id === "t2");
    const m1Patch = patches.find((p) => p.id === "m1");
    const p1Patch = patches.find((p) => p.id === "p1");

    // t1 selesai 2026-12-08 -> t2 mulai 2026-12-09 dan selesai 2026-12-11 (durasi 2 hari terjaga)
    expect(formatUtcDateString(t2Patch?.startDate)).toBe("2026-12-09");
    expect(formatUtcDateString(t2Patch?.dueDate)).toBe("2026-12-11");

    // t2 selesai 2026-12-11 -> milestone m1 pindah ke 2026-12-12
    expect(formatUtcDateString(m1Patch?.startDate)).toBe("2026-12-12");
    expect(formatUtcDateString(m1Patch?.dueDate)).toBe("2026-12-12");

    // p1 roll-up menjadi 2026-12-05 s/d 2026-12-12 dan progress = round(100/3) = 33
    expect(formatUtcDateString(p1Patch?.startDate)).toBe("2026-12-05");
    expect(formatUtcDateString(p1Patch?.dueDate)).toBe("2026-12-12");
    expect(p1Patch?.progress).toBe(33);
  });

  it("respects lagDays on Finish-to-Start dependency", () => {
    const nodes: SchedulableWorkPackage[] = [
      { id: "a", parentId: null, type: "TASK", startDate: toUtcDay("2026-12-01"), dueDate: toUtcDay("2026-12-03"), progress: 0 },
      { id: "b", parentId: null, type: "TASK", startDate: toUtcDay("2026-12-04"), dueDate: toUtcDay("2026-12-05"), progress: 0 },
    ];
    const edges: DependencyEdge[] = [
      { predecessorId: "a", successorId: "b", type: "FINISH_TO_START", lagDays: 2 },
    ];

    const patches = computeCascadedSchedule(nodes, edges);
    const bPatch = patches.find((p) => p.id === "b");
    expect(formatUtcDateString(bPatch?.startDate)).toBe("2026-12-06");
    expect(formatUtcDateString(bPatch?.dueDate)).toBe("2026-12-07");
  });

  it("shifts all leaf descendants forward and backward when moving a Summary Task", () => {
    const nodes: SchedulableWorkPackage[] = [
      { id: "sum", parentId: null, type: "PHASE", startDate: toUtcDay("2026-12-05"), dueDate: toUtcDay("2026-12-10"), progress: 50 },
      { id: "c1", parentId: "sum", type: "TASK", startDate: toUtcDay("2026-12-05"), dueDate: toUtcDay("2026-12-07"), progress: 100 },
      { id: "c2", parentId: "sum", type: "TASK", startDate: toUtcDay("2026-12-08"), dueDate: toUtcDay("2026-12-10"), progress: 0 },
    ];

    const backward = computeSubtreeShiftPatches(nodes, "sum", -2);
    const c1Back = backward.find((p) => p.id === "c1");
    const c2Back = backward.find((p) => p.id === "c2");
    expect(formatUtcDateString(c1Back?.startDate)).toBe("2026-12-03");
    expect(formatUtcDateString(c2Back?.dueDate)).toBe("2026-12-08");
  });
});
