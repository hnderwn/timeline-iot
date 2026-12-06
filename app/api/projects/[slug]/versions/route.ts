import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { prisma } from "@/lib/prisma";
import {
  createProjectSnapshot,
  listProjectSnapshots,
} from "@/lib/services/versioning-service";

/**
 * @description Mengambil daftar snapshot backup (manual & auto-backup max 20 terbaru) untuk proyek tertentu
 * @param {Request} _request - HTTP request
 * @param {{ params: Promise<{ slug: string }> }} context - Slug proyek
 * @returns {Promise<NextResponse>} Daftar ProjectVersionSummary
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  const auth = await requireApiAuth("VIEW");
  if (auth.error) return auth.error;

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

  const versions = await listProjectSnapshots(project.id);
  return NextResponse.json({ versions });
}

/**
 * @description Membuat checkpoint snapshot manual proyek pada titik waktu saat ini
 * @param {Request} request - JSON { label?: string, notes?: string | null }
 * @param {{ params: Promise<{ slug: string }> }} context - Slug proyek
 * @returns {Promise<NextResponse>} Ringkasan snapshot yang baru dibuat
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

    const body = (await request.json().catch(() => ({}))) as {
      label?: string;
      notes?: string | null;
    };

    const version = await prisma.$transaction((tx) =>
      createProjectSnapshot(tx, {
        projectId: project.id,
        actorId: auth.user.id,
        label: body.label,
        notes: body.notes,
        triggerType: "MANUAL",
      })
    );

    return NextResponse.json({ version }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gagal membuat snapshot proyek.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
