import { formatUtcDateString } from "@/lib/scheduler/date-utils";
import type { WorkPackageRelationItem } from "@/lib/types/timeline";
import type {
  PriorityValue,
  WorkPackageStatusValue,
  WorkPackageTypeValue,
} from "@/lib/validation/work-package";

export interface TimelineSnapshotWorkPackage {
  id: string;
  parentId: string | null;
  type: WorkPackageTypeValue;
  subject: string;
  description: string | null;
  status: WorkPackageStatusValue;
  priority: PriorityValue;
  assigneeId: string | null;
  startDate: string | null;
  dueDate: string | null;
  progress: number;
  position: number;
  externalSource?: string | null;
  externalPageId?: string | null;
}

export interface TimelineSnapshotRelation {
  predecessorId: string;
  successorId: string;
  type: "FINISH_TO_START";
  lagDays: number;
}

export interface TimelineSnapshotPayload {
  workPackages: TimelineSnapshotWorkPackage[];
  relations: TimelineSnapshotRelation[];
}

export interface SnapshotDiffModifiedItem {
  id: string;
  subject: string;
  changes: Array<{
    field: string;
    from: string;
    to: string;
  }>;
}

export interface SnapshotDiffSummary {
  addedInCurrent: Array<{ id: string; subject: string; type: WorkPackageTypeValue }>;
  removedFromCurrent: Array<{ id: string; subject: string; type: WorkPackageTypeValue }>;
  modified: SnapshotDiffModifiedItem[];
}

function toIsoDateOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const formatted = formatUtcDateString(new Date(value));
  return formatted || null;
}

export interface SnapshotInputWorkPackage {
  id: string;
  parentId: string | null;
  type: WorkPackageTypeValue;
  subject: string;
  description: string | null;
  status: WorkPackageStatusValue;
  priority: PriorityValue;
  assigneeId: string | null;
  startDate: Date | string | null;
  dueDate: Date | string | null;
  progress: number;
  position: number;
  externalSource?: string | null;
  externalPageId?: string | null;
}

export interface DiffComparableWorkPackage {
  id: string;
  type: WorkPackageTypeValue;
  subject: string;
  status: WorkPackageStatusValue;
  priority: PriorityValue;
  startDate: Date | string | null;
  dueDate: Date | string | null;
  progress: number;
  parentId: string | null;
  assigneeId: string | null;
}

/**
 * @description Mengubah daftar Work Package dan relasi proyek menjadi objek snapshot JSON deterministik siap simpan atau Undo/Redo
 * @param {SnapshotInputWorkPackage[]} workPackages - Daftar Work Package proyek
 * @param {Array<Pick<WorkPackageRelationItem, "predecessorId" | "successorId" | "type" | "lagDays">>} relations - Daftar relasi dependensi proyek
 * @returns {TimelineSnapshotPayload} Objek snapshot terserialisasi
 */
export function buildTimelineSnapshotPayload(
  workPackages: SnapshotInputWorkPackage[],
  relations: Array<
    Pick<
      WorkPackageRelationItem,
      "predecessorId" | "successorId" | "type" | "lagDays"
    >
  >
): TimelineSnapshotPayload {
  const sortedWps = [...workPackages]
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
    .map((wp) => ({
      id: wp.id,
      parentId: wp.parentId ?? null,
      type: wp.type,
      subject: wp.subject,
      description: wp.description ?? null,
      status: wp.status,
      priority: wp.priority,
      assigneeId: wp.assigneeId ?? null,
      startDate: toIsoDateOrNull(wp.startDate),
      dueDate: toIsoDateOrNull(wp.dueDate),
      progress: wp.progress,
      position: wp.position,
      externalSource: wp.externalSource ?? null,
      externalPageId: wp.externalPageId ?? null,
    }));

  const sortedRelations = [...relations]
    .sort((a, b) =>
      `${a.predecessorId}:${a.successorId}`.localeCompare(
        `${b.predecessorId}:${b.successorId}`
      )
    )
    .map((rel) => ({
      predecessorId: rel.predecessorId,
      successorId: rel.successorId,
      type: rel.type,
      lagDays: rel.lagDays,
    }));

  return {
    workPackages: sortedWps,
    relations: sortedRelations,
  };
}

/**
 * @description Menghasilkan sidik jari string stabil dari sebuah snapshot untuk mendeteksi perubahan sebelum menyimpan history Undo
 * @param {TimelineSnapshotPayload} snapshot - Payload snapshot proyek
 * @returns {string} String JSON terurut
 */
export function computeSnapshotFingerprint(
  snapshot: TimelineSnapshotPayload
): string {
  const normalized = buildTimelineSnapshotPayload(
    snapshot.workPackages,
    snapshot.relations
  );
  return JSON.stringify(normalized);
}

/**
 * @description Membandingkan snapshot masa lalu dengan daftar Work Package kondisi terkini (Added, Removed, Modified)
 * @param {TimelineSnapshotPayload} snapshot - Snapshot historis tersimpan
 * @param {DiffComparableWorkPackage[]} currentWorkPackages - Kondisi Work Package saat ini
 * @returns {SnapshotDiffSummary} Ringkasan perbedaan antar kondisi snapshot dan kondisi terkini
 */
export function compareSnapshotWithCurrent(
  snapshot: TimelineSnapshotPayload,
  currentWorkPackages: DiffComparableWorkPackage[]
): SnapshotDiffSummary {
  const snapById = new Map(snapshot.workPackages.map((w) => [w.id, w]));
  const currById = new Map(currentWorkPackages.map((w) => [w.id, w]));

  const addedInCurrent: SnapshotDiffSummary["addedInCurrent"] = [];
  const removedFromCurrent: SnapshotDiffSummary["removedFromCurrent"] = [];
  const modified: SnapshotDiffModifiedItem[] = [];

  for (const curr of currentWorkPackages) {
    const prev = snapById.get(curr.id);
    if (!prev) {
      addedInCurrent.push({
        id: curr.id,
        subject: curr.subject,
        type: curr.type,
      });
      continue;
    }

    const changes: Array<{ field: string; from: string; to: string }> = [];
    if (prev.subject !== curr.subject) {
      changes.push({ field: "Subject", from: prev.subject, to: curr.subject });
    }
    if (prev.type !== curr.type) {
      changes.push({ field: "Tipe", from: prev.type, to: curr.type });
    }
    if (prev.status !== curr.status) {
      changes.push({ field: "Status", from: prev.status, to: curr.status });
    }
    const prevStart = prev.startDate ?? "—";
    const currStart = toIsoDateOrNull(curr.startDate) ?? "—";
    if (prevStart !== currStart) {
      changes.push({ field: "Start Date", from: prevStart, to: currStart });
    }
    const prevDue = prev.dueDate ?? "—";
    const currDue = toIsoDateOrNull(curr.dueDate) ?? "—";
    if (prevDue !== currDue) {
      changes.push({ field: "Due Date", from: prevDue, to: currDue });
    }
    if (prev.progress !== curr.progress) {
      changes.push({
        field: "Progress",
        from: `${prev.progress}%`,
        to: `${curr.progress}%`,
      });
    }
    if ((prev.assigneeId ?? null) !== (curr.assigneeId ?? null)) {
      changes.push({
        field: "Assignee",
        from: prev.assigneeId ?? "Unassigned",
        to: curr.assigneeId ?? "Unassigned",
      });
    }

    if (changes.length > 0) {
      modified.push({ id: curr.id, subject: curr.subject, changes });
    }
  }

  for (const prev of snapshot.workPackages) {
    if (!currById.has(prev.id)) {
      removedFromCurrent.push({
        id: prev.id,
        subject: prev.subject,
        type: prev.type,
      });
    }
  }

  return {
    addedInCurrent,
    removedFromCurrent,
    modified,
  };
}
