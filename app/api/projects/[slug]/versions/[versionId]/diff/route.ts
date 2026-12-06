import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/api-guard";
import {
  compareSnapshotWithCurrent,
  type TimelineSnapshotPayload,
} from "@/lib/gantt/version-diff";
import { prisma } from "@/lib/prisma";

/**
 * @description Membandingkan isi snapshot proyek terhadap kondisi Work Package terkini
 * @param {Request} _request - HTTP request
 * @param {{ params: Promise<{ slug: string; versionId: string }> }} context - Slug proyek & ID snapshot
 * @returns {Promise<NextResponse>} Ringkasan diff (added, removed, modified)
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string; versionId: string }> }
): Promise<NextResponse> {
  const auth = await requireApiAuth("VIEW");
  if (auth.error) return auth.error;

  const { slug, versionId } = await context.params;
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

  const version = await prisma.projectVersion.findFirst({
    where: { id: versionId, projectId: project.id },
  });
  if (!version) {
    return NextResponse.json(
      { error: "Snapshot proyek tidak ditemukan." },
      { status: 404 }
    );
  }

  const currentWorkPackages = await prisma.workPackage.findMany({
    where: { projectId: project.id },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      type: true,
      subject: true,
      status: true,
      priority: true,
      startDate: true,
      dueDate: true,
      progress: true,
      parentId: true,
      assigneeId: true,
    },
  });

  const snapshot = version.snapshotJson as unknown as TimelineSnapshotPayload;
  const diff = compareSnapshotWithCurrent(snapshot, currentWorkPackages);

  return NextResponse.json({
    version: {
      id: version.id,
      versionNumber: version.versionNumber,
      label: version.label,
      triggerType: version.triggerType,
      createdAt: version.createdAt.toISOString(),
    },
    diff,
  });
}
