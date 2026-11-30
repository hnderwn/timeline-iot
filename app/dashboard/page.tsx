import { Suspense } from "react";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import {
  fetchAllProjects,
  fetchProjectsDashboardSummary,
} from "@/lib/services/project-queries";
import { AppShell } from "@/components/layout/AppShell";
import { WorkspaceLoading } from "@/components/layout/WorkspaceLoading";
import { ProjectsDashboard } from "@/components/dashboard/ProjectsDashboard";

async function DashboardLoader() {
  const user = await requireAuthenticatedUser();
  const [projects, dashboardStats] = await Promise.all([
    fetchAllProjects(),
    fetchProjectsDashboardSummary(),
  ]);

  return (
    <AppShell user={user} projects={projects}>
      <ProjectsDashboard projects={dashboardStats} userRole={user.role} />
    </AppShell>
  );
}

/**
 * @description Halaman Dashboard Proyek untuk melihat progres lintas proyek serta membuat/menghapus proyek (Admin)
 * @returns {JSX.Element} Halaman dashboard proyek
 */
export default function DashboardPage() {
  return (
    <Suspense fallback={<WorkspaceLoading />}>
      <DashboardLoader />
    </Suspense>
  );
}
