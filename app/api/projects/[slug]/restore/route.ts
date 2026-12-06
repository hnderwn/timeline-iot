import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/api-guard";
import type { TimelineSnapshotPayload } from "@/lib/gantt/version-diff";
import { prisma } from "@/lib/prisma";
import { restoreProjectSnapshot } from "@/lib/services/versioning-service";

/**
 * @description Memulihkan kondisi Work Package & relasi proyek dari snapshot tersimpan atau payload Undo/Redo
 * @param {Request} request - JSON { versionId?, snapshot?, mode?: "RESTORE" | "UNDO" | "REDO", label? }
 * @param {{ params: Promise<{ slug: string }> }} context - Slug proyek
 * @returns {Promise<NextResponse>} Ringkasan hasil restore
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

    const body = (await request.json()) as {
      versionId?: string;
      snapshot?: TimelineSnapshotPayload;
      mode?: "RESTORE" | "UNDO" | "REDO";
      label?: string;
    };

    const mode =
      body.mode === "UNDO" || body.mode === "REDO" ? body.mode : "RESTORE";

    const result = await restoreProjectSnapshot({
      projectId: project.id,
      actorId: auth.user.id,
      versionId: body.versionId,
      directSnapshot: body.snapshot,
      mode,
      label: body.label,
    });

    return NextResponse.json({ result });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gagal memulihkan data proyek.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
