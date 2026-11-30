import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import {
  fetchAllProjects,
  fetchProjectWorkspaceData,
} from "@/lib/services/project-queries";
import { AppShell } from "@/components/layout/AppShell";
import { WorkspaceLoading } from "@/components/layout/WorkspaceLoading";
import { GanttWorkspace } from "@/components/gantt/GanttWorkspace";

async function ProjectGanttLoader({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const user = await requireAuthenticatedUser();
  const { slug } = await params;

  const [projects, workspace] = await Promise.all([
    fetchAllProjects(),
    fetchProjectWorkspaceData(slug),
  ]);

  if (!workspace) {
    notFound();
  }

  return (
    <AppShell user={user} projects={projects} activeProjectSlug={slug}>
      <GanttWorkspace
        project={workspace.project}
        initialWorkPackages={workspace.workPackages}
        initialRelations={workspace.relations}
        users={workspace.users}
        userRole={user.role}
      />
    </AppShell>
  );
}

/**
 * @description Halaman utama Timeline & Gantt Chart untuk suatu proyek
 * @param {{ params: Promise<{ slug: string }> }} props - Parameter route dinamis slug proyek
 * @returns {JSX.Element} Halaman Gantt Workspace
 */
export default function ProjectTimelinePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={<WorkspaceLoading />}>
      <ProjectGanttLoader params={params} />
    </Suspense>
  );
}
