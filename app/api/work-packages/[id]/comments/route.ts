import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { recordProjectActivity } from "@/lib/services/activity-log-service";

/**
 * @description Menambahkan komentar tim pada suatu Work Package dan mencatat ActivityLog
 * @param {Request} request - HTTP request JSON { content }
 * @param {{ params: Promise<{ id: string }> }} context - Parameter ID Work Package
 * @returns {Promise<NextResponse>} Komentar yang baru dibuat
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const auth = await requireApiAuth("COMMENT");
  if (auth.error) return auth.error;

  try {
    const { id } = await context.params;
    const body = await request.json();
    const content = typeof body?.content === "string" ? body.content.trim() : "";

    if (!content) {
      return NextResponse.json(
        { error: "Isi komentar tidak boleh kosong." },
        { status: 400 }
      );
    }

    const workPackage = await prisma.workPackage.findUnique({
      where: { id },
      select: { id: true, projectId: true, subject: true },
    });

    if (!workPackage) {
      return NextResponse.json(
        { error: "Work Package tidak ditemukan." },
        { status: 404 }
      );
    }

    const comment = await prisma.$transaction(async (tx) => {
      const created = await tx.comment.create({
        data: {
          workPackageId: id,
          authorId: auth.user.id,
          content,
        },
        include: {
          author: { select: { id: true, name: true, role: true } },
        },
      });

      await recordProjectActivity(tx, {
        projectId: workPackage.projectId,
        workPackageId: id,
        targetSubject: workPackage.subject,
        userId: auth.user.id,
        scope: "COMMENT",
        action: "COMMENTED",
        changesJson: {
          comment: { from: null, to: content.slice(0, 120) },
        },
      });

      return created;
    });

    return NextResponse.json({ comment }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Gagal mengirim komentar." },
      { status: 500 }
    );
  }
}
