import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type DbClient = PrismaClient | Prisma.TransactionClient;

export type ActivityLogScope =
  | "WORK_PACKAGE"
  | "SCHEDULER"
  | "DEPENDENCY"
  | "COMMENT"
  | "IMPORT"
  | "NOTION"
  | "SNAPSHOT"
  | "PROJECT";

export interface RecordProjectActivityInput {
  projectId: string;
  workPackageId?: string | null;
  targetSubject?: string | null;
  userId: string;
  scope?: ActivityLogScope;
  action: string;
  changesJson?: Prisma.InputJsonValue;
}

export interface ProjectActivityFeedItem {
  id: string;
  projectId: string | null;
  workPackageId: string | null;
  targetSubject: string | null;
  scope: string;
  action: string;
  changesJson: Record<
    string,
    { from: string | number | null; to: string | number | null }
  > | null;
  createdAt: string;
  user: {
    id: string;
    name: string;
    role: string;
  };
  workPackage: {
    id: string;
    subject: string;
    type: string;
  } | null;
}

/**
 * @description Mencatat aktivitas audit ke tabel ActivityLog untuk level proyek maupun Work Package
 * @param {DbClient} db - Instance PrismaClient atau transaksi Prisma aktif
 * @param {RecordProjectActivityInput} input - Metadata aktivitas, user pelaku, dan diff perubahan
 * @returns {Promise<void>}
 */
export async function recordProjectActivity(
  db: DbClient,
  input: RecordProjectActivityInput
): Promise<void> {
  await db.activityLog.create({
    data: {
      projectId: input.projectId,
      workPackageId: input.workPackageId ?? null,
      targetSubject: input.targetSubject ?? null,
      userId: input.userId,
      scope: input.scope ?? "WORK_PACKAGE",
      action: input.action,
      changesJson: input.changesJson,
    },
  });
}

/**
 * @description Mengambil feed Latest Activity milik suatu proyek dengan dukungan filter user, scope, dan aksi
 * @param {{ projectId: string; scope?: string; userId?: string; limit?: number }} params - Filter query activity log
 * @returns {Promise<ProjectActivityFeedItem[]>} Daftar aktivitas terbaru terurut desc
 */
export async function fetchProjectActivityLogs({
  projectId,
  scope,
  userId,
  limit = 100,
}: {
  projectId: string;
  scope?: string;
  userId?: string;
  limit?: number;
}): Promise<ProjectActivityFeedItem[]> {
  const safeLimit = Math.min(300, Math.max(1, limit));

  const rows = await prisma.activityLog.findMany({
    where: {
      OR: [{ projectId }, { workPackage: { projectId } }],
      ...(scope && scope !== "ALL" ? { scope } : {}),
      ...(userId && userId !== "ALL" ? { userId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: safeLimit,
    include: {
      user: { select: { id: true, name: true, role: true } },
      workPackage: { select: { id: true, subject: true, type: true } },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    projectId: row.projectId,
    workPackageId: row.workPackageId,
    targetSubject: row.targetSubject ?? row.workPackage?.subject ?? null,
    scope: row.scope,
    action: row.action,
    changesJson:
      (row.changesJson as ProjectActivityFeedItem["changesJson"]) ?? null,
    createdAt: row.createdAt.toISOString(),
    user: row.user,
    workPackage: row.workPackage,
  }));
}
