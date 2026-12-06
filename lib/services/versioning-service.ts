import type { Prisma, PrismaClient } from "@prisma/client";
import {
  buildTimelineSnapshotPayload,
  type TimelineSnapshotPayload,
} from "@/lib/gantt/version-diff";
import { prisma } from "@/lib/prisma";
import { toUtcDay } from "@/lib/scheduler/date-utils";
import { recordProjectActivity } from "./activity-log-service";

type DbClient = PrismaClient | Prisma.TransactionClient;

export const AUTO_SNAPSHOT_RETENTION_LIMIT = 20;

export type SnapshotTriggerType =
  | "MANUAL"
  | "AUTO_PRE_IMPORT"
  | "AUTO_PRE_NOTION_PULL"
  | "AUTO_PRE_RESTORE";

export interface ProjectVersionSummary {
  id: string;
  versionNumber: number;
  label: string;
  notes: string | null;
  triggerType: string;
  itemCount: number;
  createdAt: string;
  createdBy: {
    id: string;
    name: string;
  };
}

/**
 * @description Menjaga batas retensi auto-snapshot per proyek maksimal keepLimit terbaru (snapshot MANUAL tidak dihapus)
 * @param {DbClient} db - PrismaClient atau TransactionClient
 * @param {string} projectId - ID proyek target
 * @param {number} keepLimit - Jumlah maksimal auto-snapshot tersimpan (default 20)
 * @returns {Promise<number>} Jumlah auto-snapshot lama yang dipangkas
 */
export async function enforceAutoSnapshotRetention(
  db: DbClient,
  projectId: string,
  keepLimit = AUTO_SNAPSHOT_RETENTION_LIMIT
): Promise<number> {
  const autoSnapshots = await db.projectVersion.findMany({
    where: {
      projectId,
      triggerType: { not: "MANUAL" },
    },
    orderBy: [{ createdAt: "desc" }, { versionNumber: "desc" }],
    select: { id: true },
  });

  if (autoSnapshots.length <= keepLimit) {
    return 0;
  }

  const staleIds = autoSnapshots.slice(keepLimit).map((s) => s.id);
  const deleted = await db.projectVersion.deleteMany({
    where: { id: { in: staleIds } },
  });
  return deleted.count;
}

/**
 * @description Mengambil snapshot kondisi Work Package & relasi proyek saat ini lalu menyimpannya sebagai ProjectVersion
 * @param {DbClient} db - PrismaClient atau TransactionClient
 * @param {{ projectId: string; actorId: string; label?: string; notes?: string | null; triggerType?: SnapshotTriggerType }} input - Parameter pembuatan snapshot
 * @returns {Promise<ProjectVersionSummary>} Ringkasan snapshot yang baru dibuat
 */
export async function createProjectSnapshot(
  db: DbClient,
  input: {
    projectId: string;
    actorId: string;
    label?: string;
    notes?: string | null;
    triggerType?: SnapshotTriggerType;
  }
): Promise<ProjectVersionSummary> {
  const triggerType: SnapshotTriggerType = input.triggerType ?? "MANUAL";

  const [workPackages, maxVerAgg] = await Promise.all([
    db.workPackage.findMany({
      where: { projectId: input.projectId },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    }),
    db.projectVersion.aggregate({
      where: { projectId: input.projectId },
      _max: { versionNumber: true },
    }),
  ]);

  const wpIds = workPackages.map((w) => w.id);
  const relations =
    wpIds.length === 0
      ? []
      : await db.workPackageRelation.findMany({
          where: {
            predecessorId: { in: wpIds },
            successorId: { in: wpIds },
          },
          select: {
            predecessorId: true,
            successorId: true,
            type: true,
            lagDays: true,
          },
        });

  const snapshot = buildTimelineSnapshotPayload(workPackages, relations);
  const nextNumber = (maxVerAgg._max.versionNumber ?? 0) + 1;
  const defaultLabel =
    triggerType === "AUTO_PRE_IMPORT"
      ? `Auto-Backup Sebelum Import (#${nextNumber})`
      : triggerType === "AUTO_PRE_NOTION_PULL"
        ? `Auto-Backup Sebelum Fetch Notion (#${nextNumber})`
        : triggerType === "AUTO_PRE_RESTORE"
          ? `Auto-Backup Sebelum Restore (#${nextNumber})`
          : `Checkpoint #${nextNumber}`;

  const label = input.label?.trim() || defaultLabel;

  const created = await db.projectVersion.create({
    data: {
      projectId: input.projectId,
      versionNumber: nextNumber,
      label,
      notes: input.notes?.trim() || null,
      triggerType,
      snapshotJson: snapshot as unknown as Prisma.InputJsonValue,
      itemCount: snapshot.workPackages.length,
      createdById: input.actorId,
    },
    include: {
      createdBy: { select: { id: true, name: true } },
    },
  });

  if (triggerType !== "MANUAL") {
    await enforceAutoSnapshotRetention(db, input.projectId);
  } else {
    await recordProjectActivity(db, {
      projectId: input.projectId,
      targetSubject: label,
      userId: input.actorId,
      scope: "SNAPSHOT",
      action: "SNAPSHOT_SAVED",
      changesJson: {
        snapshot: { from: null, to: `${label} (${snapshot.workPackages.length} item)` },
      },
    });
  }

  return {
    id: created.id,
    versionNumber: created.versionNumber,
    label: created.label,
    notes: created.notes,
    triggerType: created.triggerType,
    itemCount: created.itemCount,
    createdAt: created.createdAt.toISOString(),
    createdBy: created.createdBy,
  };
}

/**
 * @description Mengambil daftar snapshot proyek tanpa memuat payload JSON besar
 * @param {string} projectId - ID proyek target
 * @returns {Promise<ProjectVersionSummary[]>} Daftar snapshot terbaru ke terlama
 */
export async function listProjectSnapshots(
  projectId: string
): Promise<ProjectVersionSummary[]> {
  const rows = await prisma.projectVersion.findMany({
    where: { projectId },
    orderBy: [{ createdAt: "desc" }, { versionNumber: "desc" }],
    select: {
      id: true,
      versionNumber: true,
      label: true,
      notes: true,
      triggerType: true,
      itemCount: true,
      createdAt: true,
      createdBy: { select: { id: true, name: true } },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    versionNumber: row.versionNumber,
    label: row.label,
    notes: row.notes,
    triggerType: row.triggerType,
    itemCount: row.itemCount,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
  }));
}

/**
 * @description Memulihkan kondisi proyek secara atomik dari sebuah snapshot tersimpan atau payload Undo/Redo
 * @param {{ projectId: string; actorId: string; versionId?: string; directSnapshot?: TimelineSnapshotPayload; mode?: "RESTORE" | "UNDO" | "REDO"; label?: string }} params - Target restore atau Undo/Redo
 * @returns {Promise<{ restoredCount: number; relationsCount: number; label: string }>} Ringkasan hasil pemulihan
 */
export async function restoreProjectSnapshot({
  projectId,
  actorId,
  versionId,
  directSnapshot,
  mode = "RESTORE",
  label,
}: {
  projectId: string;
  actorId: string;
  versionId?: string;
  directSnapshot?: TimelineSnapshotPayload;
  mode?: "RESTORE" | "UNDO" | "REDO";
  label?: string;
}): Promise<{ restoredCount: number; relationsCount: number; label: string }> {
  return prisma.$transaction(async (tx) => {
    let targetSnapshot: TimelineSnapshotPayload;
    let resolvedLabel = label ?? mode;

    if (versionId) {
      const version = await tx.projectVersion.findFirst({
        where: { id: versionId, projectId },
      });
      if (!version) {
        throw new Error("Snapshot proyek tidak ditemukan.");
      }
      targetSnapshot = version.snapshotJson as unknown as TimelineSnapshotPayload;
      resolvedLabel = version.label;
    } else if (directSnapshot) {
      targetSnapshot = directSnapshot;
    } else {
      throw new Error("Sumber snapshot restore wajib disediakan.");
    }

    if (mode === "RESTORE") {
      await createProjectSnapshot(tx, {
        projectId,
        actorId,
        triggerType: "AUTO_PRE_RESTORE",
      });
    }

    const users = await tx.user.findMany({ select: { id: true } });
    const validUserIds = new Set(users.map((u) => u.id));

    const currentWps = await tx.workPackage.findMany({
      where: { projectId },
      select: { id: true },
    });
    const currentWpIds = currentWps.map((w) => w.id);

    if (currentWpIds.length > 0) {
      await tx.workPackageRelation.deleteMany({
        where: {
          OR: [
            { predecessorId: { in: currentWpIds } },
            { successorId: { in: currentWpIds } },
          ],
        },
      });
    }

    const targetIds = new Set(targetSnapshot.workPackages.map((w) => w.id));
    await tx.workPackage.deleteMany({
      where: {
        projectId,
        ...(targetIds.size > 0 ? { id: { notIn: [...targetIds] } } : {}),
      },
    });

    // Pass 1: Upsert tiap Work Package dengan parentId = null agar urutan parent-child aman
    for (const wp of targetSnapshot.workPackages) {
      const safeAssignee =
        wp.assigneeId && validUserIds.has(wp.assigneeId) ? wp.assigneeId : null;
      const startDate = wp.startDate ? toUtcDay(wp.startDate) : null;
      const dueDate = wp.dueDate ? toUtcDay(wp.dueDate) : null;

      await tx.workPackage.upsert({
        where: { id: wp.id },
        update: {
          parentId: null,
          type: wp.type,
          subject: wp.subject,
          description: wp.description,
          status: wp.status,
          priority: wp.priority,
          assigneeId: safeAssignee,
          startDate,
          dueDate,
          progress: wp.progress,
          position: wp.position,
          externalSource: wp.externalSource ?? null,
          externalPageId: wp.externalPageId ?? null,
        },
        create: {
          id: wp.id,
          projectId,
          parentId: null,
          type: wp.type,
          subject: wp.subject,
          description: wp.description,
          status: wp.status,
          priority: wp.priority,
          assigneeId: safeAssignee,
          authorId: actorId,
          startDate,
          dueDate,
          progress: wp.progress,
          position: wp.position,
          externalSource: wp.externalSource ?? null,
          externalPageId: wp.externalPageId ?? null,
        },
      });
    }

    // Pass 2: Pulihkan hierarki parentId
    for (const wp of targetSnapshot.workPackages) {
      if (wp.parentId && targetIds.has(wp.parentId) && wp.parentId !== wp.id) {
        await tx.workPackage.update({
          where: { id: wp.id },
          data: { parentId: wp.parentId },
        });
      }
    }

    // Pass 3: Pulihkan relasi dependensi
    let relationsCount = 0;
    for (const rel of targetSnapshot.relations) {
      if (
        targetIds.has(rel.predecessorId) &&
        targetIds.has(rel.successorId) &&
        rel.predecessorId !== rel.successorId
      ) {
        await tx.workPackageRelation.create({
          data: {
            predecessorId: rel.predecessorId,
            successorId: rel.successorId,
            type: rel.type,
            lagDays: rel.lagDays,
          },
        });
        relationsCount += 1;
      }
    }

    await recordProjectActivity(tx, {
      projectId,
      targetSubject: resolvedLabel,
      userId: actorId,
      scope: mode === "RESTORE" ? "SNAPSHOT" : "PROJECT",
      action: mode,
      changesJson: {
        target: {
          from: null,
          to: `${resolvedLabel} (${targetSnapshot.workPackages.length} item)`,
        },
      },
    });

    return {
      restoredCount: targetSnapshot.workPackages.length,
      relationsCount,
      label: resolvedLabel,
    };
  });
}
