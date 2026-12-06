import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { recordProjectActivity } from "@/lib/services/activity-log-service";
import { syncProjectSchedule } from "@/lib/services/work-package-service";

/**
 * @description Menduplikasi Work Package terpilih tepat di bawah item aslinya dan menghitung ulang roll-up parent
 * @param {Request} _request - HTTP request
 * @param {{ params: Promise<{ id: string }> }} context - Parameter ID Work Package sumber
 * @returns {Promise<NextResponse>} ID Work Package hasil duplikasi
 */
export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const auth = await requireApiAuth("EDIT");
  if (auth.error) return auth.error;

  try {
    const { id } = await context.params;

    const duplicatedId = await prisma.$transaction(async (tx) => {
      const source = await tx.workPackage.findUnique({ where: { id } });
      if (!source) {
        throw new Error("Work Package tidak ditemukan.");
      }

      // Geser posisi sibling di bawah sumber agar salinan muncul tepat di bawah aslinya
      await tx.workPackage.updateMany({
        where: {
          projectId: source.projectId,
          parentId: source.parentId,
          position: { gt: source.position },
        },
        data: {
          position: { increment: 1 },
        },
      });

      const created = await tx.workPackage.create({
        data: {
          projectId: source.projectId,
          parentId: source.parentId,
          type: source.type,
          subject: `${source.subject} (Copy)`,
          description: source.description,
          status: source.status,
          priority: source.priority,
          assigneeId: source.assigneeId,
          authorId: auth.user.id,
          startDate: source.startDate,
          dueDate: source.dueDate,
          progress: source.progress,
          position: source.position + 1,
        },
      });

      await recordProjectActivity(tx, {
        projectId: source.projectId,
        workPackageId: created.id,
        targetSubject: created.subject,
        userId: auth.user.id,
        scope: "WORK_PACKAGE",
        action: "DUPLICATED",
        changesJson: {
          subject: { from: source.subject, to: created.subject },
        },
      });

      await syncProjectSchedule(tx, source.projectId, auth.user.id, new Set([created.id]));
      return created.id;
    });

    return NextResponse.json({ id: duplicatedId }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gagal menduplikasi Work Package.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
