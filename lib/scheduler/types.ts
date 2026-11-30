import type { WorkPackageType } from "@prisma/client";

/**
 * @description Representasi node Work Package untuk kalkulasi penjadwalan dan roll-up
 */
export interface SchedulableWorkPackage {
  id: string;
  parentId: string | null;
  type: WorkPackageType | "PHASE" | "TASK" | "MILESTONE" | "BUG";
  startDate: Date | null;
  dueDate: Date | null;
  progress: number;
}

/**
 * @description Representasi relasi dependensi antar Work Package
 */
export interface DependencyEdge {
  id?: string;
  predecessorId: string;
  successorId: string;
  type: "FINISH_TO_START";
  lagDays: number;
}

/**
 * @description Perubahan field jadwal/progres hasil kalkulasi engine
 */
export interface SchedulePatch {
  id: string;
  startDate: Date | null;
  dueDate: Date | null;
  progress: number;
}
