import { prisma } from "@/lib/prisma";
import type {
  ProjectSummary,
  TeamMemberSummary,
  WorkPackageRelationItem,
  WorkPackageRowItem,
} from "@/lib/types/timeline";

/**
 * @description Mengambil seluruh daftar proyek beserta jumlah Work Package untuk Project Switcher
 * @returns {Promise<ProjectSummary[]>} Daftar proyek
 */
export async function fetchAllProjects(): Promise<ProjectSummary[]> {
  return prisma.project.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      _count: {
        select: { workPackages: true },
      },
    },
  });
}

/**
 * @description Mengambil daftar anggota tim internal tanpa field sensitif
 * @returns {Promise<TeamMemberSummary[]>} Daftar anggota tim
 */
export async function fetchTeamMembers(): Promise<TeamMemberSummary[]> {
  return prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
    },
  });
}

export interface SerializedWorkspaceData {
  project: ProjectSummary;
  workPackages: WorkPackageRowItem[];
  relations: WorkPackageRelationItem[];
  users: TeamMemberSummary[];
}

/**
 * @description Mengambil seluruh data proyek, Work Package terserialisasi, relasi dependensi, dan anggota tim
 * @param {string} slug - Slug unik proyek
 * @returns {Promise<SerializedWorkspaceData | null>} Data workspace atau null jika proyek tidak ada
 */
export async function fetchProjectWorkspaceData(
  slug: string
): Promise<SerializedWorkspaceData | null> {
  const project = await prisma.project.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
    },
  });

  if (!project) return null;

  const [rawWorkPackages, users] = await Promise.all([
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
    fetchTeamMembers(),
  ]);

  const wpIds = rawWorkPackages.map((wp) => wp.id);
  const relations =
    wpIds.length === 0
      ? []
      : await prisma.workPackageRelation.findMany({
          where: {
            predecessorId: { in: wpIds },
            successorId: { in: wpIds },
          },
          select: {
            id: true,
            predecessorId: true,
            successorId: true,
            type: true,
            lagDays: true,
          },
        });

  const workPackages: WorkPackageRowItem[] = rawWorkPackages.map((wp) => ({
    id: wp.id,
    projectId: wp.projectId,
    parentId: wp.parentId,
    type: wp.type,
    subject: wp.subject,
    description: wp.description,
    status: wp.status,
    priority: wp.priority,
    assigneeId: wp.assigneeId,
    assignee: wp.assignee,
    authorId: wp.authorId,
    author: wp.author,
    startDate: wp.startDate ? wp.startDate.toISOString() : null,
    dueDate: wp.dueDate ? wp.dueDate.toISOString() : null,
    progress: wp.progress,
    position: wp.position,
    _count: wp._count,
  }));

  return {
    project,
    workPackages,
    relations,
    users,
  };
}

export interface DashboardProjectStats {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  createdAt: string;
  totalWorkPackages: number;
  doneCount: number;
  inProgressCount: number;
  blockedCount: number;
  avgProgress: number;
}

/**
 * @description Mengambil daftar proyek beserta ringkasan statistik untuk halaman Dashboard Proyek
 * @returns {Promise<DashboardProjectStats[]>} Array ringkasan metrik per proyek
 */
export async function fetchProjectsDashboardSummary(): Promise<
  DashboardProjectStats[]
> {
  const projects = await prisma.project.findMany({
    orderBy: { createdAt: "asc" },
    include: {
      workPackages: {
        select: {
          status: true,
          progress: true,
        },
      },
    },
  });

  return projects.map((project) => {
    const total = project.workPackages.length;
    const doneCount = project.workPackages.filter((w) => w.status === "DONE").length;
    const inProgressCount = project.workPackages.filter(
      (w) => w.status === "IN_PROGRESS"
    ).length;
    const blockedCount = project.workPackages.filter(
      (w) => w.status === "BLOCKED"
    ).length;
    const avgProgress =
      total > 0
        ? Math.round(
            project.workPackages.reduce((sum, w) => sum + w.progress, 0) / total
          )
        : 0;

    return {
      id: project.id,
      name: project.name,
      slug: project.slug,
      description: project.description,
      createdAt: project.createdAt.toISOString(),
      totalWorkPackages: total,
      doneCount,
      inProgressCount,
      blockedCount,
      avgProgress,
    };
  });
}
