import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { createWorkPackageWithSchedule } from "@/lib/services/work-package-service";

/**
 * @description Mengambil data proyek, seluruh Work Package, relasi dependensi, dan anggota tim
 * @param {Request} _request - HTTP request
 * @param {{ params: Promise<{ slug: string }> }} context - Parameter dinamis slug proyek
 * @returns {Promise<NextResponse>} Payload lengkap untuk halaman Gantt & Work Packages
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
  });

  if (!project) {
    return NextResponse.json(
      { error: "Proyek tidak ditemukan." },
      { status: 404 }
    );
  }

  const [workPackages, users] = await Promise.all([
    prisma.workPackage.findMany({
      where: { projectId: project.id },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      include: {
        assignee: {
          select: { id: true, name: true, email: true, role: true },
        },
        author: {
          select: { id: true, name: true },
        },
        _count: {
          select: { comments: true },
        },
      },
    }),
    prisma.user.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true, role: true },
    }),
  ]);

  const wpIds = workPackages.map((wp) => wp.id);
  const relations =
    wpIds.length === 0
      ? []
      : await prisma.workPackageRelation.findMany({
          where: {
            predecessorId: { in: wpIds },
            successorId: { in: wpIds },
          },
          orderBy: { id: "asc" },
        });

  return NextResponse.json({
    project,
    workPackages,
    relations,
    users,
  });
}

/**
 * @description Membuat Work Package baru dalam proyek dan memicu roll-up parent
 * @param {Request} request - Body JSON Work Package baru
 * @param {{ params: Promise<{ slug: string }> }} context - Parameter dinamis slug proyek
 * @returns {Promise<NextResponse>} Status pembuatan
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

    const body = await request.json();
    const subject = typeof body?.subject === "string" ? body.subject.trim() : "";
    if (!subject) {
      return NextResponse.json(
        { error: "Subject Work Package wajib diisi." },
        { status: 400 }
      );
    }

    const created = await createWorkPackageWithSchedule({
      projectId: project.id,
      authorId: auth.user.id,
      parentId: typeof body?.parentId === "string" && body.parentId ? body.parentId : null,
      type: body?.type,
      subject,
      description: typeof body?.description === "string" ? body.description : null,
      status: body?.status,
      priority: body?.priority,
      assigneeId:
        typeof body?.assigneeId === "string" && body.assigneeId ? body.assigneeId : null,
      startDate: typeof body?.startDate === "string" ? body.startDate : null,
      dueDate: typeof body?.dueDate === "string" ? body.dueDate : null,
      progress: typeof body?.progress === "number" ? body.progress : 0,
    });

    return NextResponse.json({ id: created.id }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal membuat Work Package.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
