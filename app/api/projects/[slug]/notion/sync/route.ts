import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/api-guard";
import {
  pullFromNotionToProject,
  pushFromProjectToNotion,
} from "@/lib/notion/notion-sync-service";
import { prisma } from "@/lib/prisma";

/**
 * @description Menjalankan sinkronisasi on-demand antara Master PostgreSQL dan Notion Database (preview_pull, pull, atau push)
 * @param {Request} request - JSON { action: "preview_pull" | "pull" | "push" }
 * @param {{ params: Promise<{ slug: string }> }} context - Slug proyek
 * @returns {Promise<NextResponse>} Ringkasan hasil sinkronisasi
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
      action?: "preview_pull" | "pull" | "push";
    };

    if (body.action === "preview_pull") {
      const result = await pullFromNotionToProject({
        projectId: project.id,
        actorId: auth.user.id,
        dryRun: true,
      });
      return NextResponse.json({ result });
    }

    if (body.action === "pull") {
      const result = await pullFromNotionToProject({
        projectId: project.id,
        actorId: auth.user.id,
        dryRun: false,
      });
      return NextResponse.json({ result });
    }

    if (body.action === "push") {
      const result = await pushFromProjectToNotion({
        projectId: project.id,
        actorId: auth.user.id,
      });
      return NextResponse.json({ result });
    }

    return NextResponse.json(
      { error: "Aksi sinkronisasi harus berupa preview_pull, pull, atau push." },
      { status: 400 }
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal menjalankan sinkronisasi dengan Notion.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
