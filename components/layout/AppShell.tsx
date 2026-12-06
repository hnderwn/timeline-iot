"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  ChevronDown,
  FolderKanban,
  GanttChartSquare,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import type { AuthenticatedUser } from "@/lib/auth/session";
import { canManageAdminSettings } from "@/lib/auth/permissions";
import { ROLE_LABELS, type ProjectSummary } from "@/lib/types/timeline";
import { cn } from "@/lib/utils";

interface AppShellProps {
  user: AuthenticatedUser;
  projects: ProjectSummary[];
  activeProjectSlug?: string;
  children: React.ReactNode;
}

/**
 * @description Kerangka aplikasi utama bergaya OpenProject Modern dengan Topbar Project Switcher & Collapsible Sidebar
 * @param {AppShellProps} props - User aktif, daftar proyek, slug proyek aktif, dan konten halaman
 * @returns {JSX.Element} Layout shell aplikasi
 */
export function AppShell({
  user,
  projects,
  activeProjectSlug,
  children,
}: AppShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectDesc, setNewProjectDesc] = useState("");
  const [creatingProject, setCreatingProject] = useState(false);
  const [projectError, setProjectError] = useState<string | null>(null);

  const isAdmin = canManageAdminSettings(user.role);
  const activeProject =
    projects.find((p) => p.slug === activeProjectSlug) ?? projects[0] ?? null;

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  async function handleCreateProject(event: React.FormEvent) {
    event.preventDefault();
    setProjectError(null);
    if (!newProjectName.trim()) {
      setProjectError("Nama proyek wajib diisi.");
      return;
    }

    setCreatingProject(true);
    try {
      const response = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newProjectName.trim(),
          description: newProjectDesc.trim() || null,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setProjectError(payload.error ?? "Gagal membuat proyek.");
        return;
      }

      setNewProjectName("");
      setNewProjectDesc("");
      setNewProjectOpen(false);
      router.push(`/projects/${payload.project.slug}`);
      router.refresh();
    } catch {
      setProjectError("Terjadi kesalahan jaringan saat membuat proyek.");
    } finally {
      setCreatingProject(false);
    }
  }

  const timelineHref = activeProject ? `/projects/${activeProject.slug}` : "/";
  const overviewHref = activeProject
    ? `/projects/${activeProject.slug}/overview`
    : "/";
  const historyHref = activeProject
    ? `/projects/${activeProject.slug}/history`
    : "/";

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-slate-50">
      {/* Topbar OpenProject Style */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-[#145282] bg-[#1A67A3] px-3 text-white shadow-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSidebarOpen((prev) => !prev)}
            className="rounded p-1.5 text-white/90 transition hover:bg-white/15"
            aria-label="Toggle Sidebar"
          >
            <Menu className="h-4 w-4" />
          </button>

          <Link
            href={timelineHref}
            className="flex items-center gap-2 font-semibold tracking-tight text-white"
          >
            <GanttChartSquare className="h-5 w-5 text-sky-200" />
            <span className="text-sm sm:text-base">OpenTimeline</span>
          </Link>

          <span className="hidden text-white/40 sm:inline">/</span>

          {/* Project Switcher Dropdown */}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                className="flex items-center gap-2 rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-white/20 sm:text-sm"
              >
                <FolderKanban className="h-3.5 w-3.5 text-sky-200" />
                <span className="max-w-[180px] truncate">
                  {activeProject ? activeProject.name : "Pilih Proyek"}
                </span>
                <ChevronDown className="h-3.5 w-3.5 opacity-80" />
              </button>
            </DropdownMenu.Trigger>

            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="start"
                sideOffset={6}
                className="z-50 min-w-[240px] rounded-lg border border-slate-200 bg-white p-1.5 text-slate-800 shadow-lg"
              >
                <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Daftar Proyek ({projects.length})
                </div>
                {projects.map((project) => (
                  <DropdownMenu.Item
                    key={project.id}
                    onSelect={() => router.push(`/projects/${project.slug}`)}
                    className={cn(
                      "flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 text-sm outline-none hover:bg-sky-50 hover:text-sky-800",
                      project.slug === activeProject?.slug &&
                        "bg-sky-50 font-medium text-sky-800"
                    )}
                  >
                    <span className="truncate">{project.name}</span>
                    {project._count && (
                      <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">
                        {project._count.workPackages}
                      </span>
                    )}
                  </DropdownMenu.Item>
                ))}

                {isAdmin && (
                  <>
                    <DropdownMenu.Separator className="my-1 h-px bg-slate-100" />
                    <DropdownMenu.Item
                      onSelect={() => setNewProjectOpen(true)}
                      className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-sm font-medium text-[#1A67A3] outline-none hover:bg-sky-50"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Buat Proyek Baru</span>
                    </DropdownMenu.Item>
                  </>
                )}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="hidden items-center gap-2 rounded-md bg-white/10 px-2.5 py-1 text-xs md:flex">
            <ShieldCheck className="h-3.5 w-3.5 text-sky-200" />
            <span className="font-medium">{user.name}</span>
            <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
              {user.role}
            </span>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-white/20"
            title="Keluar"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Keluar</span>
          </button>
        </div>
      </header>

      {/* Main Container: Sidebar + Content */}
      <div className="flex flex-1 overflow-hidden">
        {sidebarOpen && (
          <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white">
            <div className="flex-1 overflow-y-auto p-3">
              {activeProject && (
                <div className="mb-5">
                  <div className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Menu Proyek
                  </div>
                  <nav className="space-y-1">
                    <Link
                      href={timelineHref}
                      className={cn(
                        "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition",
                        pathname === timelineHref
                          ? "bg-sky-50 text-[#1A67A3]"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      )}
                    >
                      <GanttChartSquare className="h-4 w-4" />
                      <span>Timeline &amp; Gantt</span>
                    </Link>

                    <Link
                      href={overviewHref}
                      className={cn(
                        "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition",
                        pathname === overviewHref
                          ? "bg-sky-50 text-[#1A67A3]"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      )}
                    >
                      <LayoutDashboard className="h-4 w-4" />
                      <span>Overview Proyek</span>
                    </Link>

                    <Link
                      href={historyHref}
                      className={cn(
                        "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition",
                        pathname === historyHref
                          ? "bg-sky-50 text-[#1A67A3]"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      )}
                    >
                      <History className="h-4 w-4" />
                      <span>Latest Activity</span>
                    </Link>
                  </nav>
                </div>
              )}

              <div>
                <div className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Workspace Internal
                </div>
                <nav className="space-y-1">
                  <Link
                    href="/dashboard"
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition",
                      pathname === "/dashboard"
                        ? "bg-sky-50 text-[#1A67A3]"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    )}
                  >
                    <FolderKanban className="h-4 w-4" />
                    <span>Dashboard Proyek</span>
                  </Link>

                  <Link
                    href="/team"
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition",
                      pathname === "/team"
                        ? "bg-sky-50 text-[#1A67A3]"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    )}
                  >
                    <Users className="h-4 w-4" />
                    <span>Tim &amp; Hak Akses</span>
                  </Link>
                </nav>
              </div>
            </div>

            {/* Footer Info Hak Akses */}
            <div className="border-t border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              <div className="font-semibold text-slate-800">{user.name}</div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Akses: {ROLE_LABELS[user.role]}
              </div>
            </div>
          </aside>
        )}

        <main className="flex flex-1 flex-col overflow-hidden">{children}</main>
      </div>

      {/* Modal Buat Proyek Baru (Khusus ADMIN) */}
      <Dialog.Root open={newProjectOpen} onOpenChange={setNewProjectOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <Dialog.Title className="text-base font-semibold text-slate-900">
                Buat Proyek Baru
              </Dialog.Title>
              <Dialog.Close className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>

            <form onSubmit={handleCreateProject} className="space-y-4">
              {projectError && (
                <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {projectError}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Nama Proyek
                </label>
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="Misal: Migrasi ERP Internal Q1"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#1A67A3] focus:outline-none focus:ring-1 focus:ring-[#1A67A3]"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Deskripsi Singkat (Opsional)
                </label>
                <textarea
                  value={newProjectDesc}
                  onChange={(e) => setNewProjectDesc(e.target.value)}
                  rows={3}
                  placeholder="Ringkasan target proyek..."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#1A67A3] focus:outline-none focus:ring-1 focus:ring-[#1A67A3]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Dialog.Close asChild>
                  <button
                    type="button"
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Batal
                  </button>
                </Dialog.Close>
                <button
                  type="submit"
                  disabled={creatingProject}
                  className="rounded-md bg-[#1A67A3] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#145282] disabled:opacity-60"
                >
                  {creatingProject ? "Menyimpan..." : "Simpan Proyek"}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
