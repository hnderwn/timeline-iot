import { toUtcDay, formatUtcDateString } from "@/lib/scheduler/date-utils";

export type WorkPackageTypeValue = "PHASE" | "TASK" | "MILESTONE" | "BUG";
export type WorkPackageStatusValue =
  | "NEW"
  | "IN_PROGRESS"
  | "IN_REVIEW"
  | "DONE"
  | "BLOCKED";
export type PriorityValue = "LOW" | "NORMAL" | "HIGH" | "URGENT";

export interface WorkPackageValidationInput {
  subject?: unknown;
  type?: unknown;
  status?: unknown;
  priority?: unknown;
  startDate?: unknown;
  dueDate?: unknown;
  progress?: unknown;
}

export interface NormalizedWorkPackageDates {
  startDate: Date | null;
  dueDate: Date | null;
}

/**
 * @description Memvalidasi dan menormalkan rentang tanggal Work Package (Milestone menyamakan startDate dan dueDate)
 * @param {WorkPackageTypeValue} type - Tipe Work Package
 * @param {string | Date | null | undefined} rawStart - Tanggal mulai mentah
 * @param {string | Date | null | undefined} rawDue - Tanggal selesai mentah
 * @returns {{ ok: true; data: NormalizedWorkPackageDates } | { ok: false; error: string }} Hasil validasi
 */
export function validateWorkPackageDates(
  type: WorkPackageTypeValue,
  rawStart: string | Date | null | undefined,
  rawDue: string | Date | null | undefined
):
  | { ok: true; data: NormalizedWorkPackageDates }
  | { ok: false; error: string } {
  const startDate = rawStart ? toUtcDay(rawStart) : null;
  const dueDate = rawDue ? toUtcDay(rawDue) : null;

  if (startDate && Number.isNaN(startDate.getTime())) {
    return { ok: false, error: "Format Start Date tidak valid." };
  }
  if (dueDate && Number.isNaN(dueDate.getTime())) {
    return { ok: false, error: "Format Due Date tidak valid." };
  }

  if (type === "MILESTONE") {
    const milestoneDate = dueDate ?? startDate;
    return {
      ok: true,
      data: {
        startDate: milestoneDate,
        dueDate: milestoneDate,
      },
    };
  }

  if (startDate && dueDate && dueDate.getTime() < startDate.getTime()) {
    return {
      ok: false,
      error: "Due Date tidak boleh lebih awal dari Start Date.",
    };
  }

  return {
    ok: true,
    data: { startDate, dueDate },
  };
}

/**
 * @description Memvalidasi nilai progres agar berada pada rentang integer 0 sampai 100
 * @param {unknown} rawProgress - Nilai progres input
 * @returns {number | null} Nilai integer 0..100 atau null jika tidak valid
 */
export function parseProgressValue(rawProgress: unknown): number | null {
  if (typeof rawProgress !== "number" || Number.isNaN(rawProgress)) {
    return null;
  }
  const rounded = Math.round(rawProgress);
  if (rounded < 0 || rounded > 100) {
    return null;
  }
  return rounded;
}

export interface ActivityFieldSnapshot {
  subject: string;
  type: string;
  status: string;
  priority: string;
  assigneeId: string | null;
  parentId: string | null;
  startDate: Date | null;
  dueDate: Date | null;
  progress: number;
}

/**
 * @description Menghasilkan ringkasan perubahan field untuk disimpan pada ActivityLog
 * @param {ActivityFieldSnapshot} before - Snapshot sebelum perubahan
 * @param {ActivityFieldSnapshot} after - Snapshot setelah perubahan
 * @returns {Record<string, { from: string | number | null; to: string | number | null }>} Peta field yang berubah
 */
export function buildActivityChanges(
  before: ActivityFieldSnapshot,
  after: ActivityFieldSnapshot
): Record<string, { from: string | number | null; to: string | number | null }> {
  const changes: Record<
    string,
    { from: string | number | null; to: string | number | null }
  > = {};

  const scalarKeys: Array<keyof Pick<
    ActivityFieldSnapshot,
    "subject" | "type" | "status" | "priority" | "assigneeId" | "parentId" | "progress"
  >> = [
    "subject",
    "type",
    "status",
    "priority",
    "assigneeId",
    "parentId",
    "progress",
  ];

  for (const key of scalarKeys) {
    if (before[key] !== after[key]) {
      changes[key] = { from: before[key], to: after[key] };
    }
  }

  const beforeStart = formatUtcDateString(before.startDate) || null;
  const afterStart = formatUtcDateString(after.startDate) || null;
  if (beforeStart !== afterStart) {
    changes.startDate = { from: beforeStart, to: afterStart };
  }

  const beforeDue = formatUtcDateString(before.dueDate) || null;
  const afterDue = formatUtcDateString(after.dueDate) || null;
  if (beforeDue !== afterDue) {
    changes.dueDate = { from: beforeDue, to: afterDue };
  }

  return changes;
}
