import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth/api-guard";
import {
  computeTreeReorder,
  type DropPosition,
} from "@/lib/gantt/reorder-utils";
import { recordProjectActivity } from "@/lib/services/activity-log-service";
import { syncProjectSchedule } from "@/lib/services/work-package-service";

const VALID_POSITIONS: DropPosition[] = ["before", "after", "inside"];

/**
 * @description Mengubah urutan dan/atau parent Work Package hasil drag-and-drop tabel lalu menghitung ulang Auto Roll-up
 * @param {Request} request - JSON { draggedId, targetId, dropPosition }
 * @param {{ params: Promise<{ slug: string }> }} context - Slug proyek
 * @returns {Promise<NextResponse>} Status sukses
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  const auth = await requireApiAuth("EDIT");
  if (auth.error) return auth.error;

  try {
    const { slug } = await context.params;
    const project = await prisma.project.findUnique({
      where: { slug },
      select: { id: true },
    });

    if (!project) {
      return NextResponse.json(
        { error: "Proyek tidak ditemukan." },
        { status: 404 }
      );
    }

    const body = await request.json();
    const draggedId = typeof body?.draggedId === "string" ? body.draggedId : "";
    const targetId = typeof body?.targetId === "string" ? body.targetId : "";
    const dropPosition = body?.dropPosition as DropPosition;

    if (!draggedId || !targetId || !VALID_POSITIONS.includes(dropPosition)) {
      return NextResponse.json(
        { error: "Parameter drag-and-drop tidak valid." },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      const nodes = await tx.workPackage.findMany({
        where: { projectId: project.id },
        select: { id: true, subject: true, parentId: true, position: true },
      });

      const originalDragged = nodes.find((n) => n.id === draggedId);
      const patches = computeTreeReorder(nodes, draggedId, targetId, dropPosition);

      if (!patches) {
        return;
      }

      for (const patch of patches) {
        await tx.workPackage.update({
          where: { id: patch.id },
          data: {
            parentId: patch.parentId,
            position: patch.position,
          },
        });
      }

      const movedPatch = patches.find((p) => p.id === draggedId);
      if (originalDragged && movedPatch) {
        await recordProjectActivity(tx, {
          projectId: project.id,
          workPackageId: draggedId,
          targetSubject: originalDragged.subject,
          userId: auth.user.id,
          scope: "WORK_PACKAGE",
          action: "REORDERED",
          changesJson: {
            position: { from: originalDragged.position, to: movedPatch.position },
          },
        });
      }

      await syncProjectSchedule(tx, project.id, auth.user.id, new Set([draggedId]));
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gagal mengubah urutan Work Package.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
