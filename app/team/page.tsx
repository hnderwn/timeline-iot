import { Suspense } from "react";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import {
  fetchAllProjects,
  fetchTeamMembers,
} from "@/lib/services/project-queries";
import { AppShell } from "@/components/layout/AppShell";
import { WorkspaceLoading } from "@/components/layout/WorkspaceLoading";
import { TeamAccessPanel } from "@/components/team/TeamAccessPanel";

async function TeamPageLoader() {
  const user = await requireAuthenticatedUser();
  const [projects, users] = await Promise.all([
    fetchAllProjects(),
    fetchTeamMembers(),
  ]);

  return (
    <AppShell user={user} projects={projects}>
      <TeamAccessPanel
        initialUsers={users}
        currentUserId={user.id}
        currentUserRole={user.role}
      />
    </AppShell>
  );
}

/**
 * @description Halaman manajemen anggota tim internal dan 3 level hak akses
 * @returns {JSX.Element} Halaman Tim & Hak Akses
 */
export default function TeamPage() {
  return (
    <Suspense fallback={<WorkspaceLoading />}>
      <TeamPageLoader />
    </Suspense>
  );
}
