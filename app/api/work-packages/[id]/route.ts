import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { recordProjectActivity } from "@/lib/services/activity-log-service";
import {
  syncProjectSchedule,
  updateWorkPackageWithSchedule,
} from "@/lib/services/work-package-service";

/**
 * @description Mengambil detail lengkap Work Package beserta komentar, riwayat aktivitas, dan dependensi
 * @param {Request} _request - HTTP request
 * @param {{ params: Promise<{ id: string }> }} context - Parameter ID Work Package
 * @returns {Promise<NextResponse>} Detail Work Package
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const auth = await requireApiAuth("VIEW");
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const workPackage = await prisma.workPackage.findUnique({
    where: { id },
    include: {
      assignee: { select: { id: true, name: true, email: true, role: true } },
      author: { select: { id: true, name: true } },
      parent: { select: { id: true, subject: true, type: true } },
      children: {
        orderBy: { position: "asc" },
        select: { id: true, subject: true, type: true, status: true, progress: true },
      },
      predecessors: {
        include: {
          predecessor: {
            select: { id: true, subject: true, type: true, startDate: true, dueDate: true },
          },
        },
      },
      successors: {
        include: {
          successor: {
            select: { id: true, subject: true, type: true, startDate: true, dueDate: true },
          },
        },
      },
      comments: {
        orderBy: { createdAt: "asc" },
        include: {
          author: { select: { id: true, name: true, role: true } },
        },
      },
      activities: {
        orderBy: { createdAt: "desc" },
        take: 40,
        include: {
          user: { select: { id: true, name: true } },
        },
      },
    },
  });

  if (!workPackage) {
    return NextResponse.json(
      { error: "Work Package tidak ditemukan." },
      { status: 404 }
    );
  }

  return NextResponse.json({ workPackage });
}

/**
 * @description Memperbarui Work Package (atribut atau jadwal dari drag Gantt) beserta Auto-Cascade & Auto Roll-up
 * @param {Request} request - HTTP request JSON
 * @param {{ params: Promise<{ id: string }> }} context - Parameter ID Work Package
 * @returns {Promise<NextResponse>} Status sukses
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const auth = await requireApiAuth("EDIT");
  if (auth.error) return auth.error;

  try {
    const { id } = await context.params;
    const body = await request.json();

    await updateWorkPackageWithSchedule({
      id,
      actorId: auth.user.id,
      parentId: body?.parentId,
      type: body?.type,
      subject: body?.subject,
      description: body?.description,
      status: body?.status,
      priority: body?.priority,
      assigneeId: body?.assigneeId,
      startDate: body?.startDate,
      dueDate: body?.dueDate,
      progress: body?.progress,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal memperbarui Work Package.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/**
 * @description Menghapus Work Package dan menghitung ulang roll-up proyek
 * @param {Request} _request - HTTP request
 * @param {{ params: Promise<{ id: string }> }} context - Parameter ID Work Package
 * @returns {Promise<NextResponse>} Status sukses
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const auth = await requireApiAuth("DELETE");
  if (auth.error) return auth.error;

  try {
    const { id } = await context.params;
    await prisma.$transaction(async (tx) => {
      const existing = await tx.workPackage.findUnique({
        where: { id },
        select: { id: true, projectId: true, subject: true, type: true },
      });
      if (!existing) {
        throw new Error("Work Package tidak ditemukan.");
      }

      await recordProjectActivity(tx, {
        projectId: existing.projectId,
        workPackageId: null,
        targetSubject: existing.subject,
        userId: auth.user.id,
        scope: "WORK_PACKAGE",
        action: "DELETED",
        changesJson: {
          subject: { from: existing.subject, to: null },
          type: { from: existing.type, to: null },
        },
      });

      await tx.workPackage.delete({ where: { id } });
      await syncProjectSchedule(tx, existing.projectId, auth.user.id);
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal menghapus Work Package.";
    return NextResponse.json({ error: message }, { status: 404 });
  }
}
