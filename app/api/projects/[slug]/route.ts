import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth/api-guard";

/**
 * @description Menghapus proyek beserta seluruh Work Package, relasi, dan komentar di dalamnya (khusus ADMIN)
 * @param {Request} _request - HTTP request
 * @param {{ params: Promise<{ slug: string }> }} context - Parameter slug proyek
 * @returns {Promise<NextResponse>} Status penghapusan
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  const auth = await requireApiAuth("ADMIN");
  if (auth.error) return auth.error;

  try {
    const { slug } = await context.params;
    const existing = await prisma.project.findUnique({
      where: { slug },
      select: { id: true },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Proyek tidak ditemukan." },
        { status: 404 }
      );
    }

    await prisma.project.delete({
      where: { id: existing.id },
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Gagal menghapus proyek." },
      { status: 500 }
    );
  }
}
