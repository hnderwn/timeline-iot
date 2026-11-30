import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { fetchAllProjects } from "@/lib/services/project-queries";
import { AppShell } from "@/components/layout/AppShell";
import { WorkspaceLoading } from "@/components/layout/WorkspaceLoading";

async function RootWorkspaceRedirect() {
  const user = await requireAuthenticatedUser();
  const projects = await fetchAllProjects();

  if (projects.length > 0) {
    redirect(`/projects/${projects[0].slug}`);
  }

  return (
    <AppShell user={user} projects={[]}>
      <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
        <h1 className="text-lg font-semibold text-slate-800">
          Belum Ada Proyek
        </h1>
        <p className="mt-1 max-w-md text-sm text-slate-500">
          {user.role === "ADMIN"
            ? "Silakan buat proyek pertama melalui menu Project Switcher di topbar atau jalankan seed database."
            : "Hubungi Admin tim untuk membuat proyek pertama."}
        </p>
      </div>
    </AppShell>
  );
}

/**
 * @description Entry page aplikasi yang mengarahkan user terautentikasi ke timeline proyek pertama
 * @returns {JSX.Element} Halaman root dengan Suspense boundary
 */
export default function HomePage() {
  return (
    <Suspense fallback={<WorkspaceLoading />}>
      <RootWorkspaceRedirect />
    </Suspense>
  );
}
