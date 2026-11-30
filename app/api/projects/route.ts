import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { fetchProjectsDashboardSummary } from "@/lib/services/project-queries";

/**
 * @description Mengambil daftar semua proyek beserta jumlah Work Package atau ringkasan dashboard
 * @param {Request} request - HTTP request (opsional ?summary=1 untuk statistik dashboard)
 * @returns {Promise<NextResponse>} Array proyek
 */
export async function GET(request: Request): Promise<NextResponse> {
  const auth = await requireApiAuth("VIEW");
  if (auth.error) return auth.error;

  const url = new URL(request.url);
  if (url.searchParams.get("summary") === "1") {
    const summary = await fetchProjectsDashboardSummary();
    return NextResponse.json({ projects: summary });
  }

  const projects = await prisma.project.findMany({
    orderBy: { createdAt: "asc" },
    include: {
      _count: {
        select: { workPackages: true },
      },
    },
  });

  return NextResponse.json({ projects });
}

/**
 * @description Membuat proyek baru (khusus role ADMIN)
 * @param {Request} request - HTTP request JSON { name, description }
 * @returns {Promise<NextResponse>} Proyek yang dibuat
 */
export async function POST(request: Request): Promise<NextResponse> {
  const auth = await requireApiAuth("ADMIN");
  if (auth.error) return auth.error;

  try {
    const body = await request.json();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const description =
      typeof body?.description === "string" ? body.description.trim() : null;

    if (!name) {
      return NextResponse.json(
        { error: "Nama proyek wajib diisi." },
        { status: 400 }
      );
    }

    const baseSlug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const rawSlug = baseSlug || "project";

    const existingCount = await prisma.project.count({
      where: { slug: { startsWith: rawSlug } },
    });
    const slug = existingCount > 0 ? `${rawSlug}-${existingCount + 1}` : rawSlug;

    const project = await prisma.project.create({
      data: {
        name,
        slug,
        description,
      },
    });

    return NextResponse.json({ project }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Gagal membuat proyek baru." },
      { status: 500 }
    );
  }
}
