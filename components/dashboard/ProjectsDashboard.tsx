"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileUp,
  FolderKanban,
  GanttChartSquare,
  Layers,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  canEditWorkPackages,
  canManageAdminSettings,
  type AccessRole,
} from "@/lib/auth/permissions";
import type { DashboardProjectStats } from "@/lib/services/project-queries";
import { ImportWorkPackagesDialog } from "@/components/gantt/ImportWorkPackagesDialog";
import { cn } from "@/lib/utils";

interface ProjectsDashboardProps {
  projects: DashboardProjectStats[];
  userRole: AccessRole;
}

/**
 * @description Dashboard ringkasan seluruh proyek beserta fitur Admin untuk membuat dan menghapus proyek
 * @param {ProjectsDashboardProps} props - Daftar statistik proyek dan role user aktif
 * @returns {JSX.Element} Halaman dashboard proyek
 */
export function ProjectsDashboard({
  projects: initialProjects,
  userRole,
}: ProjectsDashboardProps) {
  const router = useRouter();
  const [projects, setProjects] =
    useState<DashboardProjectStats[]>(initialProjects);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [creating, setCreating] = useState(false);

  const [deleteTarget, setDeleteTarget] =
    useState<DashboardProjectStats | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importTargetSlug, setImportTargetSlug] = useState<string | undefined>(
    undefined
  );
  const [importSuccessSlug, setImportSuccessSlug] = useState<string | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  const isAdmin = canManageAdminSettings(userRole);
  const canEdit = canEditWorkPackages(userRole);

  async function refreshDashboardProjects() {
    try {
      const response = await fetch("/api/projects?summary=1", {
        cache: "no-store",
      });
      if (!response.ok) return;
      const payload = await response.json();
      if (Array.isArray(payload.projects)) {
        setProjects(payload.projects);
      }
    } catch {
      // Ignore refresh error
    }
  }

  const totalWorkPackages = projects.reduce(
    (sum, p) => sum + p.totalWorkPackages,
    0
  );
  const totalDone = projects.reduce((sum, p) => sum + p.doneCount, 0);
  const totalBlocked = projects.reduce((sum, p) => sum + p.blockedCount, 0);

  async function handleCreateProject(event: React.FormEvent) {
    event.preventDefault();
    if (!isAdmin || !newName.trim()) return;
    setError(null);
    setCreating(true);
    try {
      const response = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim() || null,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error ?? "Gagal membuat proyek.");
        return;
      }

      setProjects((prev) => [
        ...prev,
        {
          id: payload.project.id,
          name: payload.project.name,
          slug: payload.project.slug,
          description: payload.project.description,
          createdAt: payload.project.createdAt,
          totalWorkPackages: 0,
          doneCount: 0,
          inProgressCount: 0,
          blockedCount: 0,
          avgProgress: 0,
        },
      ]);
      setNewName("");
      setNewDesc("");
      setCreateOpen(false);
      router.refresh();
    } catch {
      setError("Terjadi kesalahan jaringan saat membuat proyek.");
    } finally {
      setCreating(false);
    }
  }

  async function handleConfirmDelete() {
    if (!isAdmin || !deleteTarget) return;
    setError(null);
    setDeleting(true);
    try {
      const response = await fetch(`/api/projects/${deleteTarget.slug}`, {
        method: "DELETE",
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error ?? "Gagal menghapus proyek.");
        return;
      }

      setProjects((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setDeleteTarget(null);
      router.refresh();
    } catch {
      setError("Terjadi kesalahan jaringan saat menghapus proyek.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Dashboard Proyek
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Ringkasan progres seluruh proyek aktif dan pengelolaan proyek oleh Admin.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setImportTargetSlug(projects[0]?.slug);
                  setImportOpen(true);
                }}
                className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-100"
              >
                <FileUp className="h-4 w-4 text-[#1A67A3]" />
                <span>Import CSV / XLS / XLSX</span>
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="flex items-center gap-1.5 rounded-md bg-[#1A67A3] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#145282]"
              >
                <Plus className="h-4 w-4" />
                <span>Buat Proyek Baru</span>
              </button>
            )}
          </div>
        </div>

        {importSuccessSlug && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
            <span>
              Data Work Package berhasil diimpor ke proyek{" "}
              <strong>/{importSuccessSlug}</strong>.
            </span>
            <Link
              href={`/projects/${importSuccessSlug}`}
              className="flex items-center gap-1 font-semibold text-emerald-900 underline"
            >
              <span>Buka Gantt Timeline</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}

        {error && (
          <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
            {error}
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Proyek</span>
              <FolderKanban className="h-4 w-4 text-[#1A67A3]" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {projects.length}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Work Packages</span>
              <Layers className="h-4 w-4 text-sky-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {totalWorkPackages}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Item Selesai</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-emerald-700">
              {totalDone}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Item Blocked</span>
              <AlertTriangle className="h-4 w-4 text-rose-500" />
            </div>
            <div className="mt-2 text-2xl font-bold text-rose-600">
              {totalBlocked}
            </div>
          </div>
        </div>

        {/* Project Cards Grid */}
        {projects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              Belum ada proyek tersimpan.
            </p>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-[#1A67A3] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#145282]"
              >
                <Plus className="h-4 w-4" />
                <span>Buat Proyek Pertama</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {projects.map((project) => (
              <div
                key={project.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        {project.name}
                      </h2>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                        /{project.slug}
                      </p>
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(project)}
                        className="rounded-md border border-rose-200 bg-rose-50 p-1.5 text-rose-600 transition hover:bg-rose-100"
                        title={`Hapus proyek ${project.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <p className="mt-2 line-clamp-2 text-xs text-slate-600">
                    {project.description || "Tidak ada deskripsi proyek."}
                  </p>

                  {/* Progress bar */}
                  <div className="mt-4">
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-600">
                        Rata-rata Progres
                      </span>
                      <span className="font-mono font-semibold text-slate-800">
                        {project.avgProgress}%
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        style={{ width: `${project.avgProgress}%` }}
                        className={cn(
                          "h-full rounded-full transition-all",
                          project.avgProgress === 100
                            ? "bg-emerald-600"
                            : "bg-[#1A67A3]"
                        )}
                      />
                    </div>
                  </div>

                  {/* Badges */}
                  <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                      {project.totalWorkPackages} Work Package
                    </span>
                    <span className="rounded bg-blue-50 px-2 py-0.5 font-medium text-blue-700">
                      {project.inProgressCount} In Progress
                    </span>
                    <span className="rounded bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                      {project.doneCount} Selesai
                    </span>
                    {project.blockedCount > 0 && (
                      <span className="rounded bg-rose-50 px-2 py-0.5 font-medium text-rose-700">
                        {project.blockedCount} Blocked
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <div className="flex items-center gap-3">
                    <Link
                      href={`/projects/${project.slug}/overview`}
                      className="text-xs font-medium text-slate-600 hover:text-[#1A67A3] hover:underline"
                    >
                      Lihat Overview
                    </Link>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setImportTargetSlug(project.slug);
                          setImportOpen(true);
                        }}
                        className="flex items-center gap-1 text-xs font-medium text-[#1A67A3] hover:underline"
                      >
                        <FileUp className="h-3.5 w-3.5" />
                        <span>Import</span>
                      </button>
                    )}
                  </div>
                  <Link
                    href={`/projects/${project.slug}`}
                    className="flex items-center gap-1.5 rounded-md bg-[#1A67A3] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#145282]"
                  >
                    <GanttChartSquare className="h-3.5 w-3.5" />
                    <span>Buka Gantt</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal Buat Proyek Baru */}
      <Dialog.Root open={createOpen} onOpenChange={setCreateOpen}>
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
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Nama Proyek
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Misal: Roadmap Infrastruktur 2027"
                  required
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#1A67A3] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Deskripsi (Opsional)
                </label>
                <textarea
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  rows={3}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#1A67A3] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2">
                <Dialog.Close asChild>
                  <button
                    type="button"
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Batal
                  </button>
                </Dialog.Close>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-md bg-[#1A67A3] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#145282] disabled:opacity-60"
                >
                  {creating ? "Menyimpan..." : "Buat Proyek"}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Modal Konfirmasi Hapus Proyek (Admin Only) */}
      <Dialog.Root
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center gap-2 text-rose-600">
              <AlertTriangle className="h-5 w-5" />
              <Dialog.Title className="text-base font-bold text-slate-900">
                Hapus Proyek?
              </Dialog.Title>
            </div>

            <p className="text-xs leading-relaxed text-slate-600">
              Anda yakin ingin menghapus proyek{" "}
              <strong className="text-slate-900">{deleteTarget?.name}</strong>?
              Seluruh{" "}
              <strong>{deleteTarget?.totalWorkPackages ?? 0} Work Package</strong>,
              dependensi, dan komentar di dalamnya akan terhapus permanen.
            </p>

            <div className="mt-5 flex justify-end gap-2">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
              </Dialog.Close>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="rounded-md bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting ? "Menghapus..." : "Ya, Hapus Permanen"}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Modal Import dari Dashboard */}
      <ImportWorkPackagesDialog
        key={`${importOpen}-${importTargetSlug ?? "new"}`}
        open={importOpen}
        onOpenChange={setImportOpen}
        projectSlug={importTargetSlug}
        availableProjects={projects.map((p) => ({ slug: p.slug, name: p.name }))}
        allowCreateProject={isAdmin}
        onImported={async (targetSlug) => {
          setImportSuccessSlug(targetSlug);
          await refreshDashboardProjects();
          router.refresh();
        }}
      />
    </div>
  );
}
