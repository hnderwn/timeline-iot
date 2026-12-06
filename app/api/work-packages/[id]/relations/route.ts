import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { recordProjectActivity } from "@/lib/services/activity-log-service";
import {
  createWorkPackageRelationWithCascade,
  syncProjectSchedule,
} from "@/lib/services/work-package-service";

/**
 * @description Menambahkan relasi dependensi Finish-to-Start dengan deteksi siklus & Auto-Cascade
 * @param {Request} request - HTTP request JSON { predecessorId, lagDays }
 * @param {{ params: Promise<{ id: string }> }} context - ID Work Package successor
 * @returns {Promise<NextResponse>} ID relasi yang dibuat
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const auth = await requireApiAuth("EDIT");
  if (auth.error) return auth.error;

  try {
    const { id: successorId } = await context.params;
    const body = await request.json();
    const predecessorId =
      typeof body?.predecessorId === "string" ? body.predecessorId : "";
    const lagDays = typeof body?.lagDays === "number" ? body.lagDays : 0;

    if (!predecessorId) {
      return NextResponse.json(
        { error: "Predecessor wajib dipilih." },
        { status: 400 }
      );
    }

    const relation = await createWorkPackageRelationWithCascade(
      predecessorId,
      successorId,
      lagDays,
      auth.user.id
    );

    return NextResponse.json({ id: relation.id }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gagal menambahkan dependensi.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/**
 * @description Menghapus relasi dependensi berdasarkan query param relationId
 * @param {Request} request - HTTP request dengan query ?relationId=...
 * @param {{ params: Promise<{ id: string }> }} context - ID Work Package terkait
 * @returns {Promise<NextResponse>} Status sukses
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const auth = await requireApiAuth("EDIT");
  if (auth.error) return auth.error;

  try {
    const { id: workPackageId } = await context.params;
    const url = new URL(request.url);
    const relationId = url.searchParams.get("relationId");

    if (!relationId) {
      return NextResponse.json(
        { error: "Parameter relationId wajib disertakan." },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      const relation = await tx.workPackageRelation.findUnique({
        where: { id: relationId },
        include: {
          successor: { select: { projectId: true, subject: true } },
          predecessor: { select: { subject: true } },
        },
      });

      if (
        !relation ||
        (relation.predecessorId !== workPackageId &&
          relation.successorId !== workPackageId)
      ) {
        throw new Error("Relasi dependensi tidak ditemukan.");
      }

      await tx.workPackageRelation.delete({ where: { id: relationId } });

      await recordProjectActivity(tx, {
        projectId: relation.successor.projectId,
        workPackageId: relation.successorId,
        targetSubject: relation.successor.subject,
        userId: auth.user.id,
        scope: "DEPENDENCY",
        action: "REMOVED_DEPENDENCY",
        changesJson: {
          predecessor: { from: relation.predecessor.subject, to: null },
        },
      });

      await syncProjectSchedule(tx, relation.successor.projectId, auth.user.id);
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gagal menghapus dependensi.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
