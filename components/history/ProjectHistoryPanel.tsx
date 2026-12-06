"use client";

import React, { useState } from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ArrowLeft,
  BookmarkPlus,
  CheckCircle2,
  Clock,
  GitCompareArrows,
  History,
  Layers,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  User as UserIcon,
  X,
} from "lucide-react";
import type { SnapshotDiffSummary } from "@/lib/gantt/version-diff";
import type { ProjectActivityFeedItem } from "@/lib/services/activity-log-service";
import type { ProjectVersionSummary } from "@/lib/services/versioning-service";
import type { TeamMemberSummary } from "@/lib/types/timeline";
import { cn } from "@/lib/utils";

interface ProjectHistoryPanelProps {
  project: {
    id: string;
    name: string;
    slug: string;
  };
  initialLogs: ProjectActivityFeedItem[];
  initialVersions: ProjectVersionSummary[];
  users: TeamMemberSummary[];
  canEdit: boolean;
}

const SCOPE_LABELS: Record<string, string> = {
  ALL: "Semua Aktivitas",
  WORK_PACKAGE: "Tugas & Struktur",
  SCHEDULER: "Auto-Schedule / Geser",
  DEPENDENCY: "Dependensi",
  IMPORT: "Import File",
  NOTION: "Notion Sync",
  SNAPSHOT: "Backup & Restore",
  COMMENT: "Komentar",
  PROJECT: "Undo / Redo",
};

const ACTION_BADGES: Record<string, { label: string; badgeClass: string }> = {
  CREATED: { label: "Dibuat", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  UPDATED: { label: "Diperbarui", badgeClass: "bg-sky-50 text-sky-700 border-sky-200" },
  DELETED: { label: "Dihapus", badgeClass: "bg-rose-50 text-rose-700 border-rose-200" },
  DUPLICATED: { label: "Duplikasi", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  REORDERED: { label: "Urutan Diubah", badgeClass: "bg-slate-100 text-slate-700 border-slate-200" },
  AUTO_SCHEDULED: { label: "Auto-Schedule", badgeClass: "bg-amber-50 text-amber-800 border-amber-200" },
  SHIFTED_SUBTREE: { label: "Geser Summary", badgeClass: "bg-violet-50 text-violet-700 border-violet-200" },
  ADDED_DEPENDENCY: { label: "+ Dependensi", badgeClass: "bg-orange-50 text-orange-700 border-orange-200" },
  REMOVED_DEPENDENCY: { label: "- Dependensi", badgeClass: "bg-orange-50 text-orange-800 border-orange-200" },
  COMMENTED: { label: "Komentar", badgeClass: "bg-cyan-50 text-cyan-700 border-cyan-200" },
  IMPORTED: { label: "Import Massal", badgeClass: "bg-teal-50 text-teal-700 border-teal-200" },
  NOTION_PULL: { label: "Fetch Notion", badgeClass: "bg-blue-50 text-blue-700 border-blue-200" },
  NOTION_PUSH: { label: "Push Notion", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  SNAPSHOT_SAVED: { label: "Backup Manual", badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  RESTORE: { label: "Restore", badgeClass: "bg-amber-100 text-amber-900 border-amber-300" },
  UNDO: { label: "Undo", badgeClass: "bg-slate-100 text-slate-800 border-slate-300" },
  REDO: { label: "Redo", badgeClass: "bg-slate-100 text-slate-800 border-slate-300" },
};

const TRIGGER_LABELS: Record<string, { label: string; className: string }> = {
  MANUAL: { label: "Checkpoint Manual", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  AUTO_PRE_IMPORT: { label: "Auto Pre-Import", className: "bg-sky-50 text-sky-700 border-sky-200" },
  AUTO_PRE_NOTION_PULL: { label: "Auto Pre-Notion Fetch", className: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  AUTO_PRE_RESTORE: { label: "Auto Pre-Restore", className: "bg-amber-50 text-amber-700 border-amber-200" },
};

/**
 * @description Panel utama Latest Activity (default) serta manajemen Snapshot Backup & Restore proyek
 * @param {ProjectHistoryPanelProps} props - Info proyek, log awal, daftar snapshot awal, user tim, dan izin edit
 * @returns {JSX.Element} Halaman Riwayat & Snapshot
 */
export function ProjectHistoryPanel({
  project,
  initialLogs,
  initialVersions,
  users,
  canEdit,
}: ProjectHistoryPanelProps) {
  const [activeTab, setActiveTab] = useState<"activity" | "snapshots">("activity");
  const [logs, setLogs] = useState<ProjectActivityFeedItem[]>(initialLogs);
  const [versions, setVersions] = useState<ProjectVersionSummary[]>(initialVersions);

  const [scopeFilter, setScopeFilter] = useState("ALL");
  const [userFilter, setUserFilter] = useState("ALL");
  const [loadingLogs, setLoadingLogs] = useState(false);

  const [checkpointOpen, setCheckpointOpen] = useState(false);
  const [checkpointLabel, setCheckpointLabel] = useState("");
  const [checkpointNotes, setCheckpointNotes] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [diffModal, setDiffModal] = useState<{
    versionLabel: string;
    diff: SnapshotDiffSummary;
  } | null>(null);

  async function refreshLogs(nextScope = scopeFilter, nextUser = userFilter) {
    setLoadingLogs(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        scope: nextScope,
        userId: nextUser,
        limit: "120",
      });
      const res = await fetch(`/api/projects/${project.slug}/logs?${params.toString()}`, {
        cache: "no-store",
      });
      const payload = await res.json();
      if (res.ok) {
        setLogs(payload.logs ?? []);
      }
    } catch {
      setError("Gagal menyegarkan Latest Activity.");
    } finally {
      setLoadingLogs(false);
    }
  }

  async function refreshVersions() {
    try {
      const res = await fetch(`/api/projects/${project.slug}/versions`, {
        cache: "no-store",
      });
      const payload = await res.json();
      if (res.ok) {
        setVersions(payload.versions ?? []);
      }
    } catch {
      setError("Gagal memuat daftar snapshot.");
    }
  }

  async function handleSaveCheckpoint(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit) return;
    setBusyAction("save");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/projects/${project.slug}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: checkpointLabel.trim() || undefined,
          notes: checkpointNotes.trim() || null,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error ?? "Gagal menyimpan checkpoint.");
        return;
      }
      setCheckpointLabel("");
      setCheckpointNotes("");
      setCheckpointOpen(false);
      setNotice(`Backup "${payload.version.label}" berhasil disimpan.`);
      await Promise.all([refreshVersions(), refreshLogs()]);
    } catch {
      setError("Gagal menyimpan checkpoint proyek.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleOpenDiff(version: ProjectVersionSummary) {
    setBusyAction(`diff-${version.id}`);
    setError(null);
    try {
      const res = await fetch(
        `/api/projects/${project.slug}/versions/${version.id}/diff`,
        { cache: "no-store" }
      );
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error ?? "Gagal menghitung perbandingan.");
        return;
      }
      setDiffModal({
        versionLabel: version.label,
        diff: payload.diff,
      });
    } catch {
      setError("Gagal memuat perbandingan snapshot.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRestoreSnapshot(version: ProjectVersionSummary) {
    if (!canEdit) return;
    if (
      !window.confirm(
        `Pulihkan timeline ke "${version.label}"?\n\nKondisi saat ini akan di-backup otomatis terlebih dahulu sebelum dipulihkan.`
      )
    ) {
      return;
    }

    setBusyAction(`restore-${version.id}`);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/projects/${project.slug}/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          versionId: version.id,
          mode: "RESTORE",
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error ?? "Gagal memulihkan snapshot.");
        return;
      }
      setNotice(
        `Berhasil memulihkan ${payload.result.restoredCount} Work Package dari "${payload.result.label}" (Auto-backup kondisi sebelumnya telah dibuat).`
      );
      await Promise.all([refreshVersions(), refreshLogs()]);
    } catch {
      setError("Gagal memulihkan snapshot proyek.");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
              <History className="h-5 w-5 text-[#1A67A3]" />
              <span>Latest Activity &amp; Backup Snapshot: {project.name}</span>
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Pantau seluruh perubahan tim secara kronologis (termasuk item yang telah dihapus) dan kelola backup otomatis maks 20 snapshot terbaru.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {canEdit && (
              <button
                type="button"
                onClick={() => setCheckpointOpen(true)}
                className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-100"
              >
                <BookmarkPlus className="h-3.5 w-3.5 text-[#1A67A3]" />
                <span>Simpan Checkpoint</span>
              </button>
            )}
            <Link
              href={`/projects/${project.slug}`}
              className="flex items-center gap-1.5 rounded-md bg-[#1A67A3] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#145282]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Kembali ke Timeline</span>
            </Link>
          </div>
        </div>

        {notice && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            {error}
          </div>
        )}

        {/* Tab Switcher — Focus on Latest Activity */}
        <div className="flex items-center gap-2 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab("activity")}
            className={cn(
              "flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-semibold transition",
              activeTab === "activity"
                ? "border-[#1A67A3] text-[#1A67A3]"
                : "border-transparent text-slate-500 hover:text-slate-700"
            )}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>Latest Activity ({logs.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("snapshots")}
            className={cn(
              "flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-semibold transition",
              activeTab === "snapshots"
                ? "border-[#1A67A3] text-[#1A67A3]"
                : "border-transparent text-slate-500 hover:text-slate-700"
            )}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Backup Snapshot &amp; Restore ({versions.length})</span>
          </button>
        </div>

        {activeTab === "activity" ? (
          <div className="space-y-4">
            {/* Filter Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={scopeFilter}
                  onChange={(e) => {
                    const next = e.target.value;
                    setScopeFilter(next);
                    void refreshLogs(next, userFilter);
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                >
                  {Object.entries(SCOPE_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>

                <select
                  value={userFilter}
                  onChange={(e) => {
                    const next = e.target.value;
                    setUserFilter(next);
                    void refreshLogs(scopeFilter, next);
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                >
                  <option value="ALL">Semua Anggota Tim</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={loadingLogs}
                onClick={() => void refreshLogs()}
                className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", loadingLogs && "animate-spin")}
                />
                <span>Segarkan</span>
              </button>
            </div>

            {/* Activity Feed */}
            {logs.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-400">
                Belum ada catatan aktivitas yang cocok dengan filter ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm">
                {logs.map((log) => {
                  const badge = ACTION_BADGES[log.action] ?? {
                    label: log.action,
                    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                  };
                  const subjectName =
                    log.workPackage?.subject ?? log.targetSubject ?? "Aktivitas Proyek";
                  const wasDeleted = !log.workPackage && log.action === "DELETED";

                  return (
                    <div
                      key={log.id}
                      className="flex flex-col gap-1.5 px-4 py-3 text-xs hover:bg-slate-50/70"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              "rounded border px-2 py-0.5 text-[10px] font-bold uppercase",
                              badge.badgeClass
                            )}
                          >
                            {badge.label}
                          </span>
                          <span className="font-semibold text-slate-800">
                            {subjectName}
                          </span>
                          {wasDeleted && (
                            <span className="text-[10px] italic text-rose-500">
                              (item telah dihapus)
                            </span>
                          )}
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                            {SCOPE_LABELS[log.scope] ?? log.scope}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 text-[11px] text-slate-400">
                          <span className="flex items-center gap-1 font-medium text-slate-600">
                            <UserIcon className="h-3 w-3 text-slate-400" />
                            {log.user.name}
                          </span>
                          <span>
                            {new Date(log.createdAt).toLocaleString("id-ID", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      </div>

                      {log.changesJson && Object.keys(log.changesJson).length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pl-1">
                          {Object.entries(log.changesJson).map(([field, diff]) => (
                            <span
                              key={field}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600"
                            >
                              <span className="font-semibold text-slate-700">
                                {field}:
                              </span>
                              <span className="text-slate-400">
                                {diff.from ?? "—"}
                              </span>
                              <span>→</span>
                              <span className="font-medium text-slate-900">
                                {diff.to ?? "—"}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#1A67A3]" />
              <span>
                Sistem otomatis menyimpan maksimal <strong>20 auto-backup terbaru</strong> sebelum operasi Import, Fetch Notion, atau Restore. Checkpoint Manual disimpan permanen.
              </span>
            </div>

            {versions.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-400">
                Belum ada snapshot backup tersimpan untuk proyek ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm">
                {versions.map((ver) => {
                  const trigger = TRIGGER_LABELS[ver.triggerType] ?? {
                    label: ver.triggerType,
                    className: "bg-slate-100 text-slate-700 border-slate-200",
                  };
                  return (
                    <div
                      key={ver.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                            #{ver.versionNumber}
                          </span>
                          <span className="font-semibold text-slate-900">
                            {ver.label}
                          </span>
                          <span
                            className={cn(
                              "rounded border px-2 py-0.5 text-[10px] font-medium",
                              trigger.className
                            )}
                          >
                            {trigger.label}
                          </span>
                        </div>
                        {ver.notes && (
                          <p className="text-[11px] text-slate-500">{ver.notes}</p>
                        )}
                        <div className="text-[11px] text-slate-400">
                          {ver.itemCount} Work Package · oleh {ver.createdBy.name} ·{" "}
                          {new Date(ver.createdAt).toLocaleString("id-ID", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleOpenDiff(ver)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          <GitCompareArrows className="h-3.5 w-3.5 text-[#1A67A3]" />
                          <span>Bandingkan</span>
                        </button>

                        {canEdit && (
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void handleRestoreSnapshot(ver)}
                            className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>
                              {busyAction === `restore-${ver.id}`
                                ? "Memulihkan..."
                                : "Restore"}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal Simpan Checkpoint Manual */}
      <Dialog.Root open={checkpointOpen} onOpenChange={setCheckpointOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <Dialog.Title className="text-base font-semibold text-slate-900">
                Simpan Checkpoint Backup
              </Dialog.Title>
              <Dialog.Close className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>

            <form onSubmit={handleSaveCheckpoint} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Label Checkpoint (Opsional)
                </label>
                <input
                  type="text"
                  value={checkpointLabel}
                  onChange={(e) => setCheckpointLabel(e.target.value)}
                  placeholder="Misal: Jadwal sebelum revisi klien"
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs focus:border-[#1A67A3] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Catatan (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={checkpointNotes}
                  onChange={(e) => setCheckpointNotes(e.target.value)}
                  placeholder="Catatan tambahan..."
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs focus:border-[#1A67A3] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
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
                  disabled={busyAction === "save"}
                  className="rounded-md bg-[#1A67A3] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#145282] disabled:opacity-50"
                >
                  {busyAction === "save" ? "Menyimpan..." : "Simpan Backup"}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Modal Diff Comparison */}
      <Dialog.Root
        open={diffModal !== null}
        onOpenChange={(open) => {
          if (!open) setDiffModal(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[85vh] w-[94vw] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
              <Dialog.Title className="text-base font-semibold text-slate-900">
                Perbandingan: &quot;{diffModal?.versionLabel}&quot; vs Saat Ini
              </Dialog.Title>
              <Dialog.Close className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>

            {diffModal && (
              <div className="flex-1 space-y-4 overflow-y-auto text-xs">
                <div className="flex flex-wrap gap-3 text-[11px] font-semibold">
                  <span className="rounded bg-emerald-50 px-2 py-1 text-emerald-700">
                    + Ditambahkan Sekarang: {diffModal.diff.addedInCurrent.length}
                  </span>
                  <span className="rounded bg-amber-50 px-2 py-1 text-amber-800">
                    ↻ Diubah: {diffModal.diff.modified.length}
                  </span>
                  <span className="rounded bg-rose-50 px-2 py-1 text-rose-700">
                    - Dihapus Sejak Backup: {diffModal.diff.removedFromCurrent.length}
                  </span>
                </div>

                {diffModal.diff.addedInCurrent.length === 0 &&
                diffModal.diff.removedFromCurrent.length === 0 &&
                diffModal.diff.modified.length === 0 ? (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-center text-slate-500">
                    Kondisi proyek saat ini identik dengan snapshot ini.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {diffModal.diff.modified.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-amber-200 bg-amber-50/40 p-2.5"
                      >
                        <div className="mb-1 font-semibold text-slate-800">
                          ↻ {item.subject}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {item.changes.map((c, idx) => (
                            <span
                              key={idx}
                              className="rounded border border-amber-200 bg-white px-2 py-0.5 text-[11px]"
                            >
                              <strong>{c.field}:</strong> {c.from} → {c.to}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}

                    {diffModal.diff.addedInCurrent.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-emerald-200 bg-emerald-50/40 px-3 py-2 text-emerald-800"
                      >
                        + <strong>{item.subject}</strong> ({item.type}) — ditambah setelah snapshot
                      </div>
                    ))}

                    {diffModal.diff.removedFromCurrent.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-rose-200 bg-rose-50/40 px-3 py-2 text-rose-800"
                      >
                        - <strong>{item.subject}</strong> ({item.type}) — telah dihapus sejak snapshot
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
