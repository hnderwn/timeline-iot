import { flattenWorkPackageTree } from "@/lib/gantt/tree-utils";
import { prisma } from "@/lib/prisma";
import { formatUtcDateString, toUtcDay } from "@/lib/scheduler/date-utils";
import { recordProjectActivity } from "@/lib/services/activity-log-service";
import { createProjectSnapshot } from "@/lib/services/versioning-service";
import { syncProjectSchedule } from "@/lib/services/work-package-service";
import type { WorkPackageRowItem } from "@/lib/types/timeline";
import {
  createNotionDatabasePage,
  fetchNotionDatabaseSchema,
  queryAllNotionDatabasePages,
  throttleNotionRateLimit,
  updateNotionPageProperties,
} from "./notion-client";
import { decryptNotionToken, maskNotionToken } from "./notion-crypto";
import {
  buildNotionPropertiesPayload,
  detectDefaultNotionMapping,
  mapNotionPagesToWorkPackages,
  type NormalizedNotionRow,
  type NotionColumnMapping,
} from "./notion-mapper";

export interface PublicNotionConfigStatus {
  configured: boolean;
  databaseId: string | null;
  databaseTitle: string | null;
  databaseUrl: string | null;
  maskedToken: string | null;
  propertyMapping: NotionColumnMapping | null;
  lastSyncedAt: string | null;
  lastSyncDirection: string | null;
}

/**
 * @description Mengambil status integrasi Notion proyek tanpa membocorkan plaintext/ciphertext token ke client
 * @param {string} projectId - ID proyek target
 * @returns {Promise<PublicNotionConfigStatus>} Status koneksi Notion aman untuk ditampilkan pada UI
 */
export async function getProjectNotionStatus(
  projectId: string
): Promise<PublicNotionConfigStatus> {
  const cfg = await prisma.projectNotionConfig.findUnique({
    where: { projectId },
  });

  if (!cfg) {
    return {
      configured: false,
      databaseId: null,
      databaseTitle: null,
      databaseUrl: null,
      maskedToken: null,
      propertyMapping: null,
      lastSyncedAt: null,
      lastSyncDirection: null,
    };
  }

  let maskedToken = "••••••••";
  try {
    maskedToken = maskNotionToken(decryptNotionToken(cfg.encryptedToken));
  } catch {
    maskedToken = "Token tidak terbaca (perlu input ulang)";
  }

  return {
    configured: true,
    databaseId: cfg.databaseId,
    databaseTitle: cfg.databaseTitle,
    databaseUrl: cfg.databaseUrl,
    maskedToken,
    propertyMapping: (cfg.propertyMappingJson as NotionColumnMapping | null) ?? null,
    lastSyncedAt: cfg.lastSyncedAt ? cfg.lastSyncedAt.toISOString() : null,
    lastSyncDirection: cfg.lastSyncDirection,
  };
}

function isSameWorkPackageSnapshot(
  existing: {
    subject: string;
    type: string;
    status: string;
    priority: string;
    startDate: Date | null;
    dueDate: Date | null;
    progress: number;
    description: string | null;
  },
  incoming: NormalizedNotionRow
): boolean {
  const prevStart = existing.startDate
    ? formatUtcDateString(existing.startDate)
    : null;
  const prevDue = existing.dueDate ? formatUtcDateString(existing.dueDate) : null;
  return (
    existing.subject === incoming.subject &&
    existing.type === incoming.type &&
    existing.status === incoming.status &&
    existing.priority === incoming.priority &&
    prevStart === incoming.startDate &&
    prevDue === incoming.dueDate &&
    existing.progress === incoming.progress &&
    (existing.description ?? null) === (incoming.description ?? null)
  );
}

export interface NotionPullPreviewItem {
  action: "CREATE" | "UPDATE" | "UNCHANGED";
  subject: string;
  externalPageId: string;
  type: string;
  status: string;
  startDate: string | null;
  dueDate: string | null;
  progress: number;
}

export interface NotionPullResult {
  dryRun: boolean;
  totalNotionRows: number;
  createdCount: number;
  updatedCount: number;
  unchangedCount: number;
  previewItems?: NotionPullPreviewItem[];
}

/**
 * @description Menarik (fetch) data terbaru dari Notion Database dan menyinkronkannya ke Master PostgreSQL (dengan opsi preview dry-run)
 * @param {{ projectId: string; actorId: string; dryRun?: boolean }} params - ID proyek, actor user, dan flag dryRun
 * @returns {Promise<NotionPullResult>} Ringkasan jumlah baris dibuat/diperbarui/sama
 */
export async function pullFromNotionToProject({
  projectId,
  actorId,
  dryRun = false,
}: {
  projectId: string;
  actorId: string;
  dryRun?: boolean;
}): Promise<NotionPullResult> {
  const cfg = await prisma.projectNotionConfig.findUnique({
    where: { projectId },
  });
  if (!cfg) {
    throw new Error("Integrasi Notion belum dikonfigurasi untuk proyek ini.");
  }

  const token = decryptNotionToken(cfg.encryptedToken);
  const schema = await fetchNotionDatabaseSchema(token, cfg.databaseId);
  const mapping =
    (cfg.propertyMappingJson as NotionColumnMapping | null) ??
    detectDefaultNotionMapping(schema.properties);

  const pages = await queryAllNotionDatabasePages(token, cfg.databaseId);
  const incomingRows = mapNotionPagesToWorkPackages(
    pages,
    schema.properties,
    mapping
  );

  const existingWps = await prisma.workPackage.findMany({
    where: { projectId },
    select: {
      id: true,
      parentId: true,
      subject: true,
      type: true,
      status: true,
      priority: true,
      startDate: true,
      dueDate: true,
      progress: true,
      description: true,
      externalPageId: true,
      position: true,
    },
  });

  const existingByExternalId = new Map<string, (typeof existingWps)[number]>();
  const existingByLowerSubject = new Map<string, (typeof existingWps)[number]>();
  for (const wp of existingWps) {
    if (wp.externalPageId) {
      existingByExternalId.set(wp.externalPageId, wp);
    }
    const key = wp.subject.trim().toLowerCase();
    if (!existingByLowerSubject.has(key)) {
      existingByLowerSubject.set(key, wp);
    }
  }

  let createdCount = 0;
  let updatedCount = 0;
  let unchangedCount = 0;
  const previewItems: NotionPullPreviewItem[] = [];

  const matchedOperations = incomingRows.map((row) => {
    const byExt = existingByExternalId.get(row.externalPageId);
    const bySubj = existingByLowerSubject.get(row.subject.trim().toLowerCase());
    const target = byExt ?? (bySubj && !bySubj.externalPageId ? bySubj : undefined);

    if (!target) {
      createdCount += 1;
      previewItems.push({
        action: "CREATE",
        subject: row.subject,
        externalPageId: row.externalPageId,
        type: row.type,
        status: row.status,
        startDate: row.startDate,
        dueDate: row.dueDate,
        progress: row.progress,
      });
      return { action: "CREATE" as const, row, targetId: null };
    }

    const unchanged =
      isSameWorkPackageSnapshot(target, row) &&
      target.externalPageId === row.externalPageId;
    if (unchanged) {
      unchangedCount += 1;
      previewItems.push({
        action: "UNCHANGED",
        subject: row.subject,
        externalPageId: row.externalPageId,
        type: row.type,
        status: row.status,
        startDate: row.startDate,
        dueDate: row.dueDate,
        progress: row.progress,
      });
      return { action: "UNCHANGED" as const, row, targetId: target.id };
    }

    updatedCount += 1;
    previewItems.push({
      action: "UPDATE",
      subject: row.subject,
      externalPageId: row.externalPageId,
      type: row.type,
      status: row.status,
      startDate: row.startDate,
      dueDate: row.dueDate,
      progress: row.progress,
    });
    return { action: "UPDATE" as const, row, targetId: target.id };
  });

  if (dryRun) {
    return {
      dryRun: true,
      totalNotionRows: incomingRows.length,
      createdCount,
      updatedCount,
      unchangedCount,
      previewItems,
    };
  }

  await prisma.$transaction(async (tx) => {
    if (createdCount > 0 || updatedCount > 0) {
      await createProjectSnapshot(tx, {
        projectId,
        actorId,
        triggerType: "AUTO_PRE_NOTION_PULL",
      });
    }

    const maxPosAgg = await tx.workPackage.aggregate({
      where: { projectId },
      _max: { position: true },
    });
    let nextPos = (maxPosAgg._max.position ?? 0) + 1;

    const wpIdByExternalId = new Map<string, string>();
    const wpIdBySubject = new Map<string, string>();
    for (const wp of existingWps) {
      if (wp.externalPageId) wpIdByExternalId.set(wp.externalPageId, wp.id);
      wpIdBySubject.set(wp.subject.trim().toLowerCase(), wp.id);
    }

    // Pass 1: Buat atau perbarui baris dasar dari Notion
    for (const op of matchedOperations) {
      const { row } = op;
      const startDt = row.startDate ? toUtcDay(row.startDate) : null;
      const dueDt = row.dueDate ? toUtcDay(row.dueDate) : null;

      if (op.action === "CREATE") {
        const created = await tx.workPackage.create({
          data: {
            projectId,
            type: row.type,
            subject: row.subject,
            description: row.description,
            status: row.status,
            priority: row.priority,
            authorId: actorId,
            startDate: startDt,
            dueDate: dueDt,
            progress: row.progress,
            position: nextPos++,
            externalSource: "NOTION",
            externalPageId: row.externalPageId,
            externalUpdatedAt: row.lastEditedTime
              ? new Date(row.lastEditedTime)
              : new Date(),
          },
        });
        await recordProjectActivity(tx, {
          projectId,
          workPackageId: created.id,
          targetSubject: row.subject,
          userId: actorId,
          scope: "NOTION",
          action: "CREATED",
          changesJson: {
            source: { from: null, to: "Notion Pull" },
            subject: { from: null, to: row.subject },
          },
        });
        wpIdByExternalId.set(row.externalPageId, created.id);
        wpIdBySubject.set(row.subject.trim().toLowerCase(), created.id);
      } else if (op.action === "UPDATE" && op.targetId) {
        await tx.workPackage.update({
          where: { id: op.targetId },
          data: {
            type: row.type,
            subject: row.subject,
            description: row.description,
            status: row.status,
            priority: row.priority,
            startDate: startDt,
            dueDate: dueDt,
            progress: row.progress,
            externalSource: "NOTION",
            externalPageId: row.externalPageId,
            externalUpdatedAt: row.lastEditedTime
              ? new Date(row.lastEditedTime)
              : new Date(),
          },
        });
        await recordProjectActivity(tx, {
          projectId,
          workPackageId: op.targetId,
          targetSubject: row.subject,
          userId: actorId,
          scope: "NOTION",
          action: "UPDATED",
          changesJson: {
            source: { from: "Local", to: "Notion Pull" },
          },
        });
        wpIdByExternalId.set(row.externalPageId, op.targetId);
        wpIdBySubject.set(row.subject.trim().toLowerCase(), op.targetId);
      }
    }

    // Pass 2: Tautkan parentId hierarki dengan pengaman anti-siklus
    const projectParentMap = new Map<string, string | null>();
    for (const wp of existingWps) {
      projectParentMap.set(wp.id, wp.parentId);
    }

    for (const op of matchedOperations) {
      const { row } = op;
      if (!row.parentExternalPageId && !row.parentSubject) continue;
      const childId = wpIdByExternalId.get(row.externalPageId);
      if (!childId) continue;

      const resolvedParentId =
        (row.parentExternalPageId
          ? wpIdByExternalId.get(row.parentExternalPageId)
          : undefined) ??
        (row.parentSubject
          ? wpIdBySubject.get(row.parentSubject.trim().toLowerCase())
          : undefined);

      if (!resolvedParentId || resolvedParentId === childId) continue;

      let cursor: string | null = resolvedParentId;
      const visited = new Set<string>();
      let cycle = false;
      while (cursor && !visited.has(cursor)) {
        if (cursor === childId) {
          cycle = true;
          break;
        }
        visited.add(cursor);
        cursor = projectParentMap.get(cursor) ?? null;
      }
      if (cycle) continue;

      await tx.workPackage.update({
        where: { id: childId },
        data: { parentId: resolvedParentId },
      });
      projectParentMap.set(childId, resolvedParentId);
    }

    await syncProjectSchedule(tx, projectId, actorId);

    await recordProjectActivity(tx, {
      projectId,
      targetSubject: schema.title,
      userId: actorId,
      scope: "NOTION",
      action: "NOTION_PULL",
      changesJson: {
        sync: {
          from: schema.title,
          to: `${createdCount} baru, ${updatedCount} diperbarui, ${unchangedCount} sama`,
        },
      },
    });

    await tx.projectNotionConfig.update({
      where: { projectId },
      data: {
        databaseTitle: schema.title,
        databaseUrl: schema.url,
        lastSyncedAt: new Date(),
        lastSyncDirection: "PULL",
      },
    });
  });

  return {
    dryRun: false,
    totalNotionRows: incomingRows.length,
    createdCount,
    updatedCount,
    unchangedCount,
  };
}

export interface NotionPushResult {
  totalLocalRows: number;
  createdInNotionCount: number;
  updatedInNotionCount: number;
}

/**
 * @description Mengirim (push) data Work Package beserta hasil jadwal & roll-up dari PostgreSQL ke Notion Database sebagai dokumen tampilan tim
 * @param {{ projectId: string }} params - ID proyek target
 * @returns {Promise<NotionPushResult>} Ringkasan hasil push ke Notion
 */
export async function pushFromProjectToNotion({
  projectId,
  actorId,
}: {
  projectId: string;
  actorId?: string;
}): Promise<NotionPushResult> {
  const cfg = await prisma.projectNotionConfig.findUnique({
    where: { projectId },
  });
  if (!cfg) {
    throw new Error("Integrasi Notion belum dikonfigurasi untuk proyek ini.");
  }

  const token = decryptNotionToken(cfg.encryptedToken);
  const schema = await fetchNotionDatabaseSchema(token, cfg.databaseId);
  const mapping =
    (cfg.propertyMappingJson as NotionColumnMapping | null) ??
    detectDefaultNotionMapping(schema.properties);

  const existingNotionPages = await queryAllNotionDatabasePages(
    token,
    cfg.databaseId
  );
  const activePageIds = new Set(existingNotionPages.map((p) => p.id));

  const titlePropName =
    mapping.subjectProp ??
    schema.properties.find((p) => p.type === "title")?.name;
  const existingPageIdByLowerTitle = new Map<string, string>();
  if (titlePropName) {
    for (const page of existingNotionPages) {
      const titleProp = page.properties?.[titlePropName] as
        | { title?: Array<{ plain_text?: string }> }
        | undefined;
      const text = (titleProp?.title ?? [])
        .map((t) => t.plain_text ?? "")
        .join("")
        .trim()
        .toLowerCase();
      if (text && !existingPageIdByLowerTitle.has(text)) {
        existingPageIdByLowerTitle.set(text, page.id);
      }
    }
  }

  const rawWps = await prisma.workPackage.findMany({
    where: { projectId },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    include: {
      assignee: { select: { id: true, name: true, email: true, role: true } },
      author: { select: { id: true, name: true } },
    },
  });

  const wpItems: (WorkPackageRowItem & { externalPageId: string | null })[] =
    rawWps.map((wp) => ({
      id: wp.id,
      projectId: wp.projectId,
      parentId: wp.parentId,
      type: wp.type,
      subject: wp.subject,
      description: wp.description,
      status: wp.status,
      priority: wp.priority,
      assigneeId: wp.assigneeId,
      assignee: wp.assignee,
      authorId: wp.authorId,
      author: wp.author,
      startDate: wp.startDate ? wp.startDate.toISOString() : null,
      dueDate: wp.dueDate ? wp.dueDate.toISOString() : null,
      progress: wp.progress,
      position: wp.position,
      externalPageId: wp.externalPageId,
    }));

  // Ratakan hierarki agar Summary Task / parent terkirim sebelum sub-task (menjaga relation externalPageId)
  const orderedRows = flattenWorkPackageTree(wpItems, new Set());
  const byId = new Map(wpItems.map((item) => [item.id, item]));
  const resolvedExtIdByWpId = new Map<string, string>();
  for (const item of wpItems) {
    if (item.externalPageId && activePageIds.has(item.externalPageId)) {
      resolvedExtIdByWpId.set(item.id, item.externalPageId);
    }
  }

  let createdInNotionCount = 0;
  let updatedInNotionCount = 0;

  for (let i = 0; i < orderedRows.length; i++) {
    const item = orderedRows[i].item;
    const parent = item.parentId ? byId.get(item.parentId) ?? null : null;
    const parentSubject = parent?.subject ?? null;
    const parentExtId = parent
      ? resolvedExtIdByWpId.get(parent.id) ?? null
      : null;

    const properties = buildNotionPropertiesPayload(
      item,
      parentSubject,
      parentExtId,
      schema.properties,
      mapping
    );

    const linkedPageId =
      resolvedExtIdByWpId.get(item.id) ??
      existingPageIdByLowerTitle.get(item.subject.trim().toLowerCase());

    if (linkedPageId && activePageIds.has(linkedPageId)) {
      const updatedPage = await updateNotionPageProperties(
        token,
        linkedPageId,
        properties
      );
      resolvedExtIdByWpId.set(item.id, updatedPage.id);
      updatedInNotionCount += 1;

      if (item.externalPageId !== updatedPage.id) {
        await prisma.workPackage.update({
          where: { id: item.id },
          data: {
            externalSource: "NOTION",
            externalPageId: updatedPage.id,
            externalUpdatedAt: new Date(),
          },
        });
      }
    } else {
      const createdPage = await createNotionDatabasePage(
        token,
        cfg.databaseId,
        properties
      );
      resolvedExtIdByWpId.set(item.id, createdPage.id);
      activePageIds.add(createdPage.id);
      createdInNotionCount += 1;

      await prisma.workPackage.update({
        where: { id: item.id },
        data: {
          externalSource: "NOTION",
          externalPageId: createdPage.id,
          externalUpdatedAt: new Date(),
        },
      });
    }

    if (i < orderedRows.length - 1) {
      await throttleNotionRateLimit(340);
    }
  }

  await prisma.projectNotionConfig.update({
    where: { projectId },
    data: {
      databaseTitle: schema.title,
      databaseUrl: schema.url,
      lastSyncedAt: new Date(),
      lastSyncDirection: "PUSH",
    },
  });

  if (actorId) {
    await recordProjectActivity(prisma, {
      projectId,
      targetSubject: schema.title,
      userId: actorId,
      scope: "NOTION",
      action: "NOTION_PUSH",
      changesJson: {
        sync: {
          from: `${orderedRows.length} item lokal`,
          to: `${createdInNotionCount} dibuat, ${updatedInNotionCount} diperbarui di Notion`,
        },
      },
    });
  }

  return {
    totalLocalRows: orderedRows.length,
    createdInNotionCount,
    updatedInNotionCount,
  };
}
