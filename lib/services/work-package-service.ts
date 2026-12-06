import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { recordProjectActivity } from "@/lib/services/activity-log-service";
import {
  computeCascadedSchedule,
  computeSubtreeShiftPatches,
  hasDependencyCycle,
} from "@/lib/scheduler/engine";
import { diffUtcDays, formatUtcDateString } from "@/lib/scheduler/date-utils";
import {
  buildActivityChanges,
  parseProgressValue,
  validateWorkPackageDates,
  type PriorityValue,
  type WorkPackageStatusValue,
  type WorkPackageTypeValue,
} from "@/lib/validation/work-package";

type TxClient = Prisma.TransactionClient;

/**
 * @description Menjalankan ulang kalkulasi Auto-Cascade & Auto Roll-up untuk seluruh Work Package dalam suatu proyek
 * @param {TxClient} tx - Transaksi Prisma aktif
 * @param {string} projectId - ID proyek
 * @param {string} actorId - ID user yang memicu perubahan
 * @param {Set<string>} skipLogIds - ID yang sudah dicatat log perubahannya secara langsung
 * @returns {Promise<void>}
 */
export async function syncProjectSchedule(
  tx: TxClient,
  projectId: string,
  actorId: string,
  skipLogIds: Set<string> = new Set()
): Promise<void> {
  const workPackages = await tx.workPackage.findMany({
    where: { projectId },
    select: {
      id: true,
      parentId: true,
      type: true,
      subject: true,
      startDate: true,
      dueDate: true,
      progress: true,
    },
  });

  const wpIds = workPackages.map((wp) => wp.id);
  const relations =
    wpIds.length === 0
      ? []
      : await tx.workPackageRelation.findMany({
          where: {
            predecessorId: { in: wpIds },
            successorId: { in: wpIds },
          },
          select: {
            id: true,
            predecessorId: true,
            successorId: true,
            type: true,
            lagDays: true,
          },
        });

  const beforeById = new Map(workPackages.map((wp) => [wp.id, wp]));
  const patches = computeCascadedSchedule(workPackages, relations);

  for (const patch of patches) {
    const previous = beforeById.get(patch.id);
    await tx.workPackage.update({
      where: { id: patch.id },
      data: {
        startDate: patch.startDate,
        dueDate: patch.dueDate,
        progress: patch.progress,
      },
    });

    if (previous && !skipLogIds.has(patch.id)) {
      const changes: Record<string, { from: string | number | null; to: string | number | null }> = {};
      const prevStart = formatUtcDateString(previous.startDate) || null;
      const nextStart = formatUtcDateString(patch.startDate) || null;
      const prevDue = formatUtcDateString(previous.dueDate) || null;
      const nextDue = formatUtcDateString(patch.dueDate) || null;

      if (prevStart !== nextStart) changes.startDate = { from: prevStart, to: nextStart };
      if (prevDue !== nextDue) changes.dueDate = { from: prevDue, to: nextDue };
      if (previous.progress !== patch.progress) {
        changes.progress = { from: previous.progress, to: patch.progress };
      }

      if (Object.keys(changes).length > 0) {
        await recordProjectActivity(tx, {
          projectId,
          workPackageId: patch.id,
          targetSubject: previous.subject,
          userId: actorId,
          scope: "SCHEDULER",
          action: "AUTO_SCHEDULED",
          changesJson: changes,
        });
      }
    }
  }
}

export interface CreateWorkPackagePayload {
  projectId: string;
  authorId: string;
  parentId?: string | null;
  type?: WorkPackageTypeValue;
  subject: string;
  description?: string | null;
  status?: WorkPackageStatusValue;
  priority?: PriorityValue;
  assigneeId?: string | null;
  startDate?: string | null;
  dueDate?: string | null;
  progress?: number;
}

/**
 * @description Membuat Work Package baru lalu menghitung ulang roll-up parent dan cascade jadwal
 * @param {CreateWorkPackagePayload} input - Data Work Package baru
 * @returns {Promise<{ id: string }>} ID Work Package yang baru dibuat
 */
export async function createWorkPackageWithSchedule(
  input: CreateWorkPackagePayload
): Promise<{ id: string }> {
  const type: WorkPackageTypeValue = input.type ?? "TASK";
  const dateResult = validateWorkPackageDates(type, input.startDate, input.dueDate);
  if (!dateResult.ok) {
    throw new Error(dateResult.error);
  }

  const progress =
    input.progress !== undefined ? parseProgressValue(input.progress) : 0;
  if (progress === null) {
    throw new Error("Nilai progres harus antara 0 hingga 100.");
  }

  return prisma.$transaction(async (tx) => {
    if (input.parentId) {
      const parent = await tx.workPackage.findFirst({
        where: { id: input.parentId, projectId: input.projectId },
        select: { id: true },
      });
      if (!parent) {
        throw new Error("Parent Work Package tidak ditemukan pada proyek ini.");
      }
    }

    const maxPos = await tx.workPackage.aggregate({
      where: { projectId: input.projectId },
      _max: { position: true },
    });

    const created = await tx.workPackage.create({
      data: {
        projectId: input.projectId,
        parentId: input.parentId ?? null,
        type,
        subject: input.subject.trim(),
        description: input.description?.trim() || null,
        status: input.status ?? "NEW",
        priority: input.priority ?? "NORMAL",
        assigneeId: input.assigneeId || null,
        authorId: input.authorId,
        startDate: dateResult.data.startDate,
        dueDate: dateResult.data.dueDate,
        progress,
        position: (maxPos._max.position ?? 0) + 1,
      },
    });

    await recordProjectActivity(tx, {
      projectId: input.projectId,
      workPackageId: created.id,
      targetSubject: created.subject,
      userId: input.authorId,
      scope: "WORK_PACKAGE",
      action: "CREATED",
      changesJson: {
        subject: { from: null, to: created.subject },
        type: { from: null, to: created.type },
      },
    });

    await syncProjectSchedule(tx, input.projectId, input.authorId, new Set([created.id]));
    return { id: created.id };
  });
}

export interface UpdateWorkPackagePayload {
  id: string;
  actorId: string;
  parentId?: string | null;
  type?: WorkPackageTypeValue;
  subject?: string;
  description?: string | null;
  status?: WorkPackageStatusValue;
  priority?: PriorityValue;
  assigneeId?: string | null;
  startDate?: string | null;
  dueDate?: string | null;
  progress?: number;
}

/**
 * @description Memperbarui atribut/jadwal Work Package, mencatat ActivityLog, dan menjalankan Auto-Cascade & Auto Roll-up
 * @param {UpdateWorkPackagePayload} input - Field yang diperbarui
 * @returns {Promise<void>}
 */
export async function updateWorkPackageWithSchedule(
  input: UpdateWorkPackagePayload
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.workPackage.findUnique({
      where: { id: input.id },
    });

    if (!existing) {
      throw new Error("Work Package tidak ditemukan.");
    }

    const nextType: WorkPackageTypeValue = input.type ?? existing.type;
    const rawStart =
      input.startDate !== undefined ? input.startDate : existing.startDate;
    const rawDue =
      input.dueDate !== undefined ? input.dueDate : existing.dueDate;

    const dateResult = validateWorkPackageDates(nextType, rawStart, rawDue);
    if (!dateResult.ok) {
      throw new Error(dateResult.error);
    }

    const nextProgress =
      input.progress !== undefined
        ? parseProgressValue(input.progress)
        : existing.progress;
    if (nextProgress === null) {
      throw new Error("Nilai progres harus antara 0 hingga 100.");
    }

    const nextParentId =
      input.parentId !== undefined ? input.parentId : existing.parentId;

    if (nextParentId) {
      if (nextParentId === existing.id) {
        throw new Error("Work Package tidak bisa menjadi parent dirinya sendiri.");
      }

      // Pastikan parent baru bukan keturunan dari node ini agar tree tetap acyclic
      const projectNodes = await tx.workPackage.findMany({
        where: { projectId: existing.projectId },
        select: { id: true, parentId: true },
      });
      const parentById = new Map(projectNodes.map((n) => [n.id, n.parentId]));
      if (!parentById.has(nextParentId)) {
        throw new Error("Parent Work Package tidak ditemukan.");
      }
      let cursor: string | null = nextParentId;
      const visited = new Set<string>();
      while (cursor && !visited.has(cursor)) {
        if (cursor === existing.id) {
          throw new Error("Hierarki tidak boleh membentuk siklus parent-child.");
        }
        visited.add(cursor);
        cursor = parentById.get(cursor) ?? null;
      }
    }

    const nextSubject =
      input.subject !== undefined ? input.subject.trim() : existing.subject;
    if (!nextSubject) {
      throw new Error("Subject wajib diisi.");
    }

    const nextStatus = input.status ?? existing.status;
    const nextPriority = input.priority ?? existing.priority;
    const nextAssigneeId =
      input.assigneeId !== undefined ? input.assigneeId || null : existing.assigneeId;
    const nextDescription =
      input.description !== undefined
        ? input.description?.trim() || null
        : existing.description;

    const childrenCount = await tx.workPackage.count({
      where: { parentId: existing.id },
    });

    const isShiftingParentSubtree =
      childrenCount > 0 &&
      input.startDate !== undefined &&
      existing.startDate !== null &&
      dateResult.data.startDate !== null;

    if (isShiftingParentSubtree) {
      const deltaDays = diffUtcDays(existing.startDate!, dateResult.data.startDate!);
      if (deltaDays !== 0) {
        const allNodes = await tx.workPackage.findMany({
          where: { projectId: existing.projectId },
          select: {
            id: true,
            parentId: true,
            type: true,
            startDate: true,
            dueDate: true,
            progress: true,
          },
        });
        const shiftPatches = computeSubtreeShiftPatches(
          allNodes,
          existing.id,
          deltaDays
        );
        for (const patch of shiftPatches) {
          await tx.workPackage.update({
            where: { id: patch.id },
            data: {
              startDate: patch.startDate,
              dueDate: patch.dueDate,
            },
          });
        }
      }
    }

    const updated = await tx.workPackage.update({
      where: { id: existing.id },
      data: {
        parentId: nextParentId,
        type: nextType,
        subject: nextSubject,
        description: nextDescription,
        status: nextStatus,
        priority: nextPriority,
        assigneeId: nextAssigneeId,
        startDate: isShiftingParentSubtree
          ? existing.startDate
          : dateResult.data.startDate,
        dueDate: isShiftingParentSubtree
          ? existing.dueDate
          : dateResult.data.dueDate,
        progress: nextProgress,
      },
    });

    const changes = buildActivityChanges(existing, updated);
    if (isShiftingParentSubtree && dateResult.data.startDate) {
      const deltaDays = diffUtcDays(existing.startDate!, dateResult.data.startDate);
      if (deltaDays !== 0) {
        changes.subtreeShiftDays = { from: 0, to: deltaDays };
      }
    }

    if (Object.keys(changes).length > 0) {
      await recordProjectActivity(tx, {
        projectId: existing.projectId,
        workPackageId: existing.id,
        targetSubject: updated.subject,
        userId: input.actorId,
        scope: isShiftingParentSubtree ? "SCHEDULER" : "WORK_PACKAGE",
        action: isShiftingParentSubtree ? "SHIFTED_SUBTREE" : "UPDATED",
        changesJson: changes,
      });
    }

    await syncProjectSchedule(
      tx,
      existing.projectId,
      input.actorId,
      new Set([existing.id])
    );
  });
}

/**
 * @description Menambahkan relasi dependensi Finish-to-Start dengan validasi anti-siklus lalu menjalankan Auto-Cascade
 * @param {string} predecessorId - ID Work Package pendahulu
 * @param {string} successorId - ID Work Package penerus
 * @param {number} lagDays - Jeda hari tambahan (default 0)
 * @param {string} actorId - ID user yang menambahkan relasi
 * @returns {Promise<{ id: string }>} ID relasi yang dibuat
 */
export async function createWorkPackageRelationWithCascade(
  predecessorId: string,
  successorId: string,
  lagDays: number,
  actorId: string
): Promise<{ id: string }> {
  return prisma.$transaction(async (tx) => {
    const [pred, succ] = await Promise.all([
      tx.workPackage.findUnique({ where: { id: predecessorId } }),
      tx.workPackage.findUnique({ where: { id: successorId } }),
    ]);

    if (!pred || !succ || pred.projectId !== succ.projectId) {
      throw new Error("Kedua Work Package harus berada dalam proyek yang sama.");
    }

    const projectNodes = await tx.workPackage.findMany({
      where: { projectId: pred.projectId },
      select: {
        id: true,
        parentId: true,
        type: true,
        startDate: true,
        dueDate: true,
        progress: true,
      },
    });

    const wpIds = projectNodes.map((n) => n.id);
    const existingRelations = await tx.workPackageRelation.findMany({
      where: {
        predecessorId: { in: wpIds },
        successorId: { in: wpIds },
      },
      select: {
        id: true,
        predecessorId: true,
        successorId: true,
        type: true,
        lagDays: true,
      },
    });

    const alreadyExists = existingRelations.some(
      (r) => r.predecessorId === predecessorId && r.successorId === successorId
    );
    if (alreadyExists) {
      throw new Error("Relasi dependensi ini sudah ada.");
    }

    if (hasDependencyCycle(predecessorId, successorId, existingRelations, projectNodes)) {
      throw new Error(
        "Relasi ditolak karena akan membentuk siklus dependensi atau konflik parent-child."
      );
    }

    const relation = await tx.workPackageRelation.create({
      data: {
        predecessorId,
        successorId,
        type: "FINISH_TO_START",
        lagDays: Math.max(0, Math.round(lagDays || 0)),
      },
    });

    await recordProjectActivity(tx, {
      projectId: pred.projectId,
      workPackageId: successorId,
      targetSubject: succ.subject,
      userId: actorId,
      scope: "DEPENDENCY",
      action: "ADDED_DEPENDENCY",
      changesJson: {
        predecessor: { from: null, to: pred.subject },
      },
    });

    await syncProjectSchedule(tx, pred.projectId, actorId);
    return { id: relation.id };
  });
}
