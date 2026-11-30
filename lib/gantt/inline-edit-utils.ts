import { formatUtcDateString } from "@/lib/scheduler/date-utils";
import type { WorkPackageRowItem } from "@/lib/types/timeline";

export type InlineEditField =
  | "type"
  | "subject"
  | "status"
  | "assignee"
  | "startDate"
  | "dueDate"
  | "progress";

/**
 * @description Menentukan apakah sebuah kolom inline edit tersedia untuk Work Package tertentu
 * @param {InlineEditField} field - Field yang hendak diedit
 * @param {boolean} hasChildren - Apakah item merupakan Summary Task yang punya sub-task
 * @returns {boolean} True jika field dapat diedit langsung dari tabel
 */
export function isInlineFieldEditable(
  field: InlineEditField,
  hasChildren: boolean
): boolean {
  if (
    hasChildren &&
    (field === "startDate" || field === "dueDate" || field === "progress")
  ) {
    return false;
  }
  return true;
}

/**
 * @description Membaca nilai awal string untuk kontrol input/dropdown inline edit dari sebuah baris Work Package
 * @param {WorkPackageRowItem} item - Baris Work Package target
 * @param {InlineEditField} field - Field yang diedit
 * @returns {string} Nilai string awal untuk kontrol inline
 */
export function getInitialInlineValue(
  item: WorkPackageRowItem,
  field: InlineEditField
): string {
  switch (field) {
    case "type":
      return item.type;
    case "subject":
      return item.subject;
    case "status":
      return item.status;
    case "assignee":
      return item.assigneeId ?? "";
    case "startDate":
      return item.startDate ? formatUtcDateString(new Date(item.startDate)) : "";
    case "dueDate":
      return item.dueDate ? formatUtcDateString(new Date(item.dueDate)) : "";
    case "progress":
      return String(item.progress);
  }
}

/**
 * @description Menyusun payload JSON untuk PATCH Work Package dari edit inline tabel (atau null jika tidak ada perubahan valid)
 * @param {WorkPackageRowItem} item - Baris Work Package asal
 * @param {InlineEditField} field - Field yang diubah
 * @param {string} rawValue - Nilai baru dari kontrol input/select
 * @param {boolean} hasChildren - Apakah item punya sub-task (roll-up otomatis)
 * @returns {Record<string, unknown> | null} Payload PATCH atau null bila batal/tidak berubah
 */
export function buildInlineEditPatch(
  item: WorkPackageRowItem,
  field: InlineEditField,
  rawValue: string,
  hasChildren: boolean
): Record<string, unknown> | null {
  if (!isInlineFieldEditable(field, hasChildren)) {
    return null;
  }

  switch (field) {
    case "type":
      return rawValue && rawValue !== item.type ? { type: rawValue } : null;

    case "subject": {
      const trimmed = rawValue.trim();
      if (!trimmed || trimmed === item.subject) return null;
      return { subject: trimmed };
    }

    case "status":
      return rawValue && rawValue !== item.status ? { status: rawValue } : null;

    case "assignee": {
      const nextAssignee = rawValue || null;
      const currentAssignee = item.assigneeId ?? null;
      return nextAssignee !== currentAssignee ? { assigneeId: nextAssignee } : null;
    }

    case "startDate": {
      const nextStart = rawValue || null;
      const currentStart = item.startDate
        ? formatUtcDateString(new Date(item.startDate))
        : null;
      if (nextStart === currentStart) return null;
      if (item.type === "MILESTONE") {
        return { startDate: nextStart, dueDate: nextStart };
      }
      return { startDate: nextStart };
    }

    case "dueDate": {
      const nextDue = rawValue || null;
      const currentDue = item.dueDate
        ? formatUtcDateString(new Date(item.dueDate))
        : null;
      if (nextDue === currentDue) return null;
      if (item.type === "MILESTONE") {
        return { startDate: nextDue, dueDate: nextDue };
      }
      return { dueDate: nextDue };
    }

    case "progress": {
      if (rawValue.trim() === "") return null;
      const parsed = Number(rawValue);
      if (!Number.isFinite(parsed)) return null;
      const clamped = Math.max(0, Math.min(100, Math.round(parsed)));
      return clamped !== item.progress ? { progress: clamped } : null;
    }
  }
}
