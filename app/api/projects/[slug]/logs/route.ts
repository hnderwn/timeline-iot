import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { prisma } from "@/lib/prisma";
import { fetchProjectActivityLogs } from "@/lib/services/activity-log-service";

/**
 * @description Mengambil Latest Activity Log proyek dengan dukungan filter scope, userId, dan limit
 * @param {Request} request - HTTP request dengan query ?scope=...&userId=...&limit=...
 * @param {{ params: Promise<{ slug: string }> }} context - Slug proyek
 * @returns {Promise<NextResponse>} Daftar aktivitas terbaru proyek
 */
export async function GET(
  request: Request,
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

  const url = new URL(request.url);
  const scope = url.searchParams.get("scope") ?? "ALL";
  const userId = url.searchParams.get("userId") ?? "ALL";
  const rawLimit = Number(url.searchParams.get("limit") ?? "100");
  const limit = Number.isFinite(rawLimit) ? rawLimit : 100;

  const logs = await fetchProjectActivityLogs({
    projectId: project.id,
    scope,
    userId,
    limit,
  });

  return NextResponse.json({ logs });
}
