import { describe, expect, it } from "vitest";
import {
  buildTimelineSnapshotPayload,
  compareSnapshotWithCurrent,
  computeSnapshotFingerprint,
} from "@/lib/gantt/version-diff";
import type {
  WorkPackageRelationItem,
  WorkPackageRowItem,
} from "@/lib/types/timeline";

const makeWp = (overrides: Partial<WorkPackageRowItem>): WorkPackageRowItem => ({
  id: "wp-1",
  projectId: "proj-1",
  parentId: null,
  type: "TASK",
  subject: "Task Awal",
  description: null,
  status: "NEW",
  priority: "NORMAL",
  assigneeId: null,
  assignee: null,
  authorId: "u1",
  author: { id: "u1", name: "albert" },
  startDate: "2026-12-01T00:00:00.000Z",
  dueDate: "2026-12-05T00:00:00.000Z",
  progress: 0,
  position: 1,
  ...overrides,
});

describe("version-diff & snapshot helpers", () => {
  it("creates order-independent fingerprints to detect real state mutations", () => {
    const wpA = makeWp({ id: "a", position: 1 });
    const wpB = makeWp({ id: "b", position: 2, subject: "Task Kedua" });
    const rel: WorkPackageRelationItem = {
      id: "r1",
      predecessorId: "a",
      successorId: "b",
      type: "FINISH_TO_START",
      lagDays: 0,
    };

    const snap1 = buildTimelineSnapshotPayload([wpA, wpB], [rel]);
    const snap2 = buildTimelineSnapshotPayload([wpB, wpA], [rel]);

    expect(computeSnapshotFingerprint(snap1)).toBe(
      computeSnapshotFingerprint(snap2)
    );

    const wpBChanged = makeWp({ id: "b", position: 2, status: "DONE", progress: 100 });
    const snap3 = buildTimelineSnapshotPayload([wpA, wpBChanged], [rel]);
    expect(computeSnapshotFingerprint(snap3)).not.toBe(
      computeSnapshotFingerprint(snap1)
    );
  });

  it("identifies added, removed, and modified work packages accurately", () => {
    const prevA = makeWp({ id: "a", subject: "Setup Repo" });
    const prevB = makeWp({ id: "b", subject: "Migrasi DB", progress: 20 });
    const snapshot = buildTimelineSnapshotPayload([prevA, prevB], []);

    const currA = makeWp({
      id: "a",
      subject: "Setup Repo",
      status: "DONE",
      progress: 100,
    });
    const currC = makeWp({ id: "c", subject: "Unit Test Baru", position: 3 });

    const diff = compareSnapshotWithCurrent(snapshot, [currA, currC]);
    expect(diff.addedInCurrent).toEqual([
      { id: "c", subject: "Unit Test Baru", type: "TASK" },
    ]);
    expect(diff.removedFromCurrent).toEqual([
      { id: "b", subject: "Migrasi DB", type: "TASK" },
    ]);
    expect(diff.modified).toHaveLength(1);
    expect(diff.modified[0].id).toBe("a");
    expect(diff.modified[0].changes).toEqual([
      { field: "Status", from: "NEW", to: "DONE" },
      { field: "Progress", from: "0%", to: "100%" },
    ]);
  });
});
