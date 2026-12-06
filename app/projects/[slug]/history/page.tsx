import { Suspense } from "react";
import { notFound } from "next/navigation";
import { canEditWorkPackages } from "@/lib/auth/permissions";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { fetchProjectActivityLogs } from "@/lib/services/activity-log-service";
import {
  fetchAllProjects,
  fetchTeamMembers,
} from "@/lib/services/project-queries";
import { listProjectSnapshots } from "@/lib/services/versioning-service";
import { prisma } from "@/lib/prisma";
import { ProjectHistoryPanel } from "@/components/history/ProjectHistoryPanel";
import { AppShell } from "@/components/layout/AppShell";
import { WorkspaceLoading } from "@/components/layout/WorkspaceLoading";

async function ProjectHistoryLoader({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const user = await requireAuthenticatedUser();
  const { slug } = await params;

  const project = await prisma.project.findUnique({
    where: { slug },
    select: { id: true, name: true, slug: true },
  });

  if (!project) {
    notFound();
  }

  const [projects, initialLogs, initialVersions, users] = await Promise.all([
    fetchAllProjects(),
    fetchProjectActivityLogs({ projectId: project.id, limit: 120 }),
    listProjectSnapshots(project.id),
    fetchTeamMembers(),
  ]);

  return (
    <AppShell user={user} projects={projects} activeProjectSlug={slug}>
      <ProjectHistoryPanel
        project={project}
        initialLogs={initialLogs}
        initialVersions={initialVersions}
        users={users}
        canEdit={canEditWorkPackages(user.role)}
      />
    </AppShell>
  );
}

/**
 * @description Halaman Latest Activity & Backup Snapshot proyek
 * @param {{ params: Promise<{ slug: string }> }} props - Parameter route slug proyek
 * @returns {JSX.Element} Halaman riwayat aktivitas dan restore backup
 */
export default function ProjectHistoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={<WorkspaceLoading />}>
      <ProjectHistoryLoader params={params} />
    </Suspense>
  );
}
