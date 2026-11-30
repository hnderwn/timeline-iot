"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Clock,
  GitBranch,
  History,
  Link2,
  MessageSquare,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { canEditWorkPackages, canPostComments, type AccessRole } from "@/lib/auth/permissions";
import { formatUtcDateString } from "@/lib/scheduler/date-utils";
import {
  PRIORITY_LABELS,
  ROLE_LABELS,
  STATUS_BADGE_CLASSES,
  STATUS_LABELS,
  TYPE_BADGE_CLASSES,
  TYPE_LABELS,
  type TeamMemberSummary,
  type WorkPackageDetail,
  type WorkPackageRowItem,
} from "@/lib/types/timeline";
import type {
  PriorityValue,
  WorkPackageStatusValue,
  WorkPackageTypeValue,
} from "@/lib/validation/work-package";
import { cn } from "@/lib/utils";

interface WorkPackageDrawerProps {
  workPackageId: string | null;
  userRole: AccessRole;
  allWorkPackages: WorkPackageRowItem[];
  users: TeamMemberSummary[];
  onClose: () => void;
  onRefreshProject: () => Promise<void>;
}

/**
 * @description Format perubahan JSON dari ActivityLog menjadi teks yang mudah dibaca tim
 * @param {string} action - Tipe aksi log
 * @param {Record<string, { from: string | number | null; to: string | number | null }> | null} changes - Peta perubahan
 * @returns {string} Ringkasan teks aktivitas
 */
function formatActivitySummary(
  action: string,
  changes: Record<string, { from: string | number | null; to: string | number | null }> | null
): string {
  if (action === "CREATED") return "membuat Work Package ini";
  if (action === "COMMENTED") return "menambahkan komentar baru";
  if (action === "SHIFTED_SUBTREE") {
    const days = changes?.subtreeShiftDays?.to ?? 0;
    return `menggeser Summary Task beserta seluruh sub-task (${Number(days) > 0 ? `+${days}` : days} hari)`;
  }
  if (action === "ADDED_DEPENDENCY") {
    const pred = changes?.predecessor?.to ?? "";
    return `menambahkan predecessor "${pred}"`;
  }
  if (action === "REMOVED_DEPENDENCY") {
    const pred = changes?.predecessor?.from ?? "";
    return `menghapus predecessor "${pred}"`;
  }

  const prefix =
    action === "AUTO_SCHEDULED"
      ? "Auto-Schedule (Cascade/Roll-up): "
      : "Memperbarui ";

  if (!changes || Object.keys(changes).length === 0) {
    return `${prefix}atribut`;
  }

  const parts = Object.entries(changes).map(([field, diff]) => {
    const fromVal = diff.from ?? "—";
    const toVal = diff.to ?? "—";
    return `${field}: ${fromVal} → ${toVal}`;
  });
  return `${prefix}${parts.join(", ")}`;
}

/**
 * @description Split-Screen Detail Drawer untuk melihat & mengedit atribut task, dependensi, komentar, dan activity log
 * @param {WorkPackageDrawerProps} props - ID WP terpilih, role user, daftar WP, daftar user, dan callback
 * @returns {JSX.Element | null} Drawer detail atau null saat tertutup
 */
export function WorkPackageDrawer({
  workPackageId,
  userRole,
  allWorkPackages,
  users,
  onClose,
  onRefreshProject,
}: WorkPackageDrawerProps) {
  const [detail, setDetail] = useState<WorkPackageDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"comments" | "activity">("comments");

  // Form states
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<WorkPackageTypeValue>("TASK");
  const [status, setStatus] = useState<WorkPackageStatusValue>("NEW");
  const [priority, setPriority] = useState<PriorityValue>("NORMAL");
  const [assigneeId, setAssigneeId] = useState("");
  const [parentId, setParentId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [progress, setProgress] = useState(0);

  // Dependency & Comment states
  const [newPredecessorId, setNewPredecessorId] = useState("");
  const [newLagDays, setNewLagDays] = useState(0);
  const [commentInput, setCommentInput] = useState("");
  const [postingComment, setPostingComment] = useState(false);

  const canEdit = canEditWorkPackages(userRole);
  const canComment = canPostComments(userRole);

  const applyDetailState = useCallback((wp: WorkPackageDetail) => {
    setDetail(wp);
    setSubject(wp.subject);
    setDescription(wp.description ?? "");
    setType(wp.type);
    setStatus(wp.status);
    setPriority(wp.priority);
    setAssigneeId(wp.assigneeId ?? "");
    setParentId(wp.parentId ?? "");
    setStartDate(
      formatUtcDateString(wp.startDate ? new Date(wp.startDate) : null)
    );
    setDueDate(formatUtcDateString(wp.dueDate ? new Date(wp.dueDate) : null));
    setProgress(wp.progress);
  }, []);

  const loadDetail = useCallback(
    async (id: string) => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(`/api/work-packages/${id}`);
        const payload = await response.json();
        if (!response.ok) {
          setError(payload.error ?? "Gagal memuat detail Work Package.");
          return;
        }
        applyDetailState(payload.workPackage as WorkPackageDetail);
      } catch {
        setError("Terjadi kesalahan jaringan saat memuat detail.");
      } finally {
        setLoading(false);
      }
    },
    [applyDetailState]
  );

  useEffect(() => {
    if (!workPackageId) return;
    let cancelled = false;

    fetch(`/api/work-packages/${workPackageId}`)
      .then(async (response) => {
        const payload = await response.json();
        if (cancelled) return;
        if (!response.ok) {
          setError(payload.error ?? "Gagal memuat detail Work Package.");
          return;
        }
        applyDetailState(payload.workPackage as WorkPackageDetail);
      })
      .catch(() => {
        if (!cancelled) {
          setError("Terjadi kesalahan jaringan saat memuat detail.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [workPackageId, applyDetailState]);

  if (!workPackageId) return null;

  const hasChildren = (detail?.children?.length ?? 0) > 0;

  async function handleSaveAttributes(event: React.FormEvent) {
    event.preventDefault();
    if (!detail || !canEdit) return;

    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/work-packages/${detail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: subject.trim(),
          description: description.trim() || null,
          type,
          status,
          priority,
          assigneeId: assigneeId || null,
          parentId: parentId || null,
          ...(hasChildren
            ? {}
            : {
                startDate: startDate || null,
                dueDate: dueDate || null,
                progress: Number(progress) || 0,
              }),
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error ?? "Gagal menyimpan perubahan.");
        return;
      }

      await Promise.all([loadDetail(detail.id), onRefreshProject()]);
    } catch {
      setError("Gagal menghubungi server.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAddDependency(event: React.FormEvent) {
    event.preventDefault();
    if (!detail || !canEdit || !newPredecessorId) return;

    setError(null);
    try {
      const response = await fetch(`/api/work-packages/${detail.id}/relations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          predecessorId: newPredecessorId,
          lagDays: Number(newLagDays) || 0,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error ?? "Gagal menambahkan dependensi.");
        return;
      }

      setNewPredecessorId("");
      setNewLagDays(0);
      await Promise.all([loadDetail(detail.id), onRefreshProject()]);
    } catch {
      setError("Gagal menambahkan relasi dependensi.");
    }
  }

  async function handleRemoveDependency(relationId: string) {
    if (!detail || !canEdit) return;
    setError(null);
    try {
      const response = await fetch(
        `/api/work-packages/${detail.id}/relations?relationId=${relationId}`,
        { method: "DELETE" }
      );
      if (!response.ok) {
        const payload = await response.json();
        setError(payload.error ?? "Gagal menghapus dependensi.");
        return;
      }
      await Promise.all([loadDetail(detail.id), onRefreshProject()]);
    } catch {
      setError("Gagal menghapus dependensi.");
    }
  }

  async function handlePostComment(event: React.FormEvent) {
    event.preventDefault();
    if (!detail || !canComment || !commentInput.trim()) return;

    setPostingComment(true);
    setError(null);
    try {
      const response = await fetch(`/api/work-packages/${detail.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: commentInput.trim() }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error ?? "Gagal mengirim komentar.");
        return;
      }

      setCommentInput("");
      await Promise.all([loadDetail(detail.id), onRefreshProject()]);
    } catch {
      setError("Gagal mengirim komentar.");
    } finally {
      setPostingComment(false);
    }
  }

  async function handleDeleteWorkPackage() {
    if (!detail || !canEdit) return;
    if (!window.confirm(`Hapus "${detail.subject}"?`)) return;

    setError(null);
    const response = await fetch(`/api/work-packages/${detail.id}`, {
      method: "DELETE",
    });
    if (!response.ok) {
      const payload = await response.json();
      setError(payload.error ?? "Gagal menghapus Work Package.");
      return;
    }

    onClose();
    await onRefreshProject();
  }

  const availablePredecessors = allWorkPackages.filter(
    (wp) =>
      wp.id !== detail?.id &&
      !detail?.predecessors.some((p) => p.predecessor.id === wp.id)
  );

  return (
    <aside className="flex h-full w-full max-w-[460px] shrink-0 flex-col border-l border-slate-200 bg-white shadow-xl">
      {/* Drawer Header */}
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div className="flex items-center gap-2">
          {detail && (
            <span
              className={cn(
                "rounded border px-2 py-0.5 text-[11px] font-semibold",
                TYPE_BADGE_CLASSES[detail.type]
              )}
            >
              {TYPE_LABELS[detail.type]}
            </span>
          )}
          {detail && (
            <span
              className={cn(
                "rounded border px-2 py-0.5 text-[11px] font-medium",
                STATUS_BADGE_CLASSES[detail.status]
              )}
            >
              {STATUS_LABELS[detail.status]}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {canEdit && detail && (
            <button
              type="button"
              onClick={handleDeleteWorkPackage}
              className="rounded p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
              title="Hapus Work Package"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1.5 text-slate-500 transition hover:bg-slate-200"
            aria-label="Tutup panel detail"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      {loading && !detail ? (
        <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
          Memuat detail Work Package...
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-4">
          {error && (
            <div className="mb-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          {detail && (
            <>
              {!canEdit && (
                <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Mode Viewer (Read-Only): Anda hanya dapat melihat detail dan riwayat.
                </div>
              )}

              {/* Form Atribut */}
              <form onSubmit={handleSaveAttributes} className="space-y-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Subject
                  </label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    disabled={!canEdit}
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-900 focus:border-[#1A67A3] focus:outline-none disabled:bg-slate-50"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Catatan Singkat
                  </label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    disabled={!canEdit}
                    rows={2}
                    placeholder="Tambahkan catatan ringkas..."
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-700 focus:border-[#1A67A3] focus:outline-none disabled:bg-slate-50"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">
                      Status
                    </label>
                    <select
                      value={status}
                      disabled={!canEdit}
                      onChange={(e) =>
                        setStatus(e.target.value as WorkPackageStatusValue)
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs disabled:bg-slate-50"
                    >
                      {(Object.keys(STATUS_LABELS) as WorkPackageStatusValue[]).map(
                        (s) => (
                          <option key={s} value={s}>
                            {STATUS_LABELS[s]}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">
                      Priority
                    </label>
                    <select
                      value={priority}
                      disabled={!canEdit}
                      onChange={(e) => setPriority(e.target.value as PriorityValue)}
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs disabled:bg-slate-50"
                    >
                      {(Object.keys(PRIORITY_LABELS) as PriorityValue[]).map(
                        (p) => (
                          <option key={p} value={p}>
                            {PRIORITY_LABELS[p]}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">
                      Type
                    </label>
                    <select
                      value={type}
                      disabled={!canEdit}
                      onChange={(e) =>
                        setType(e.target.value as WorkPackageTypeValue)
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs disabled:bg-slate-50"
                    >
                      {(Object.keys(TYPE_LABELS) as WorkPackageTypeValue[]).map(
                        (t) => (
                          <option key={t} value={t}>
                            {TYPE_LABELS[t]}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">
                      Assignee
                    </label>
                    <select
                      value={assigneeId}
                      disabled={!canEdit}
                      onChange={(e) => setAssigneeId(e.target.value)}
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs disabled:bg-slate-50"
                    >
                      <option value="">Belum ditugaskan</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-500">
                    Parent Work Package
                  </label>
                  <select
                    value={parentId}
                    disabled={!canEdit}
                    onChange={(e) => setParentId(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs disabled:bg-slate-50"
                  >
                    <option value="">Root (Tanpa Parent)</option>
                    {allWorkPackages
                      .filter((wp) => wp.id !== detail.id)
                      .map((wp) => (
                        <option key={wp.id} value={wp.id}>
                          [{TYPE_LABELS[wp.type]}] {wp.subject}
                        </option>
                      ))}
                  </select>
                </div>

                {/* Jadwal & Progress */}
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <Clock className="h-3.5 w-3.5 text-[#1A67A3]" />
                      Jadwal &amp; Progres
                    </span>
                    {hasChildren && (
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-white">
                        Auto Roll-up ({detail.children.length} Sub-task)
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-500">
                        Start Date
                      </label>
                      <input
                        type="date"
                        value={startDate}
                        disabled={!canEdit || hasChildren || type === "MILESTONE"}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-500">
                        Due Date
                      </label>
                      <input
                        type="date"
                        value={dueDate}
                        disabled={!canEdit || hasChildren}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-500">
                        % Done ({progress}%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={progress}
                        disabled={!canEdit || hasChildren}
                        onChange={(e) => setProgress(Number(e.target.value))}
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs disabled:bg-slate-100"
                      />
                    </div>
                  </div>
                </div>

                {canEdit && (
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-md bg-[#1A67A3] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#145282] disabled:opacity-60"
                    >
                      {saving ? "Menyimpan..." : "Simpan Perubahan"}
                    </button>
                  </div>
                )}
              </form>

              {/* Dependencies Section */}
              <div className="mt-5 border-t border-slate-200 pt-4">
                <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <GitBranch className="h-3.5 w-3.5 text-[#1A67A3]" />
                  Dependensi (Finish-to-Start)
                </h3>

                {detail.predecessors.length === 0 &&
                detail.successors.length === 0 ? (
                  <p className="mb-2 text-xs text-slate-400">
                    Belum ada relasi dependensi pada task ini.
                  </p>
                ) : (
                  <div className="mb-3 space-y-1.5">
                    {detail.predecessors.map((rel) => (
                      <div
                        key={rel.id}
                        className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex items-center gap-1.5 truncate">
                          <Link2 className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                          <span className="font-medium text-slate-500">
                            Follows:
                          </span>
                          <span className="truncate font-medium text-slate-800">
                            {rel.predecessor.subject}
                          </span>
                          {rel.lagDays > 0 && (
                            <span className="rounded bg-slate-200 px-1 text-[10px] text-slate-600">
                              +{rel.lagDays}d
                            </span>
                          )}
                        </div>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleRemoveDependency(rel.id)}
                            className="ml-2 rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Hapus relasi"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}

                    {detail.successors.map((rel) => (
                      <div
                        key={rel.id}
                        className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex items-center gap-1.5 truncate">
                          <Link2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          <span className="font-medium text-slate-500">
                            Precedes:
                          </span>
                          <span className="truncate font-medium text-slate-800">
                            {rel.successor.subject}
                          </span>
                        </div>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleRemoveDependency(rel.id)}
                            className="ml-2 rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Hapus relasi"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {canEdit && (
                  <form
                    onSubmit={handleAddDependency}
                    className="flex items-center gap-1.5"
                  >
                    <select
                      value={newPredecessorId}
                      onChange={(e) => setNewPredecessorId(e.target.value)}
                      className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                    >
                      <option value="">+ Tambah Predecessor...</option>
                      {availablePredecessors.map((wp) => (
                        <option key={wp.id} value={wp.id}>
                          [{TYPE_LABELS[wp.type]}] {wp.subject}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={newLagDays}
                      onChange={(e) => setNewLagDays(Number(e.target.value))}
                      title="Lag (hari)"
                      className="w-14 rounded border border-slate-300 px-2 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={!newPredecessorId}
                      className="flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </form>
                )}
              </div>

              {/* Tabs: Komentar & Activity Log */}
              <div className="mt-5 border-t border-slate-200 pt-4">
                <div className="mb-3 flex border-b border-slate-200">
                  <button
                    type="button"
                    onClick={() => setActiveTab("comments")}
                    className={cn(
                      "flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition",
                      activeTab === "comments"
                        ? "border-[#1A67A3] text-[#1A67A3]"
                        : "border-transparent text-slate-500 hover:text-slate-700"
                    )}
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>Komentar ({detail.comments.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab("activity")}
                    className={cn(
                      "flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition",
                      activeTab === "activity"
                        ? "border-[#1A67A3] text-[#1A67A3]"
                        : "border-transparent text-slate-500 hover:text-slate-700"
                    )}
                  >
                    <History className="h-3.5 w-3.5" />
                    <span>Activity Log ({detail.activities.length})</span>
                  </button>
                </div>

                {activeTab === "comments" ? (
                  <div className="space-y-3">
                    {detail.comments.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        Belum ada komentar pada task ini.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {detail.comments.map((comment) => (
                          <div
                            key={comment.id}
                            className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                          >
                            <div className="mb-1 flex items-center justify-between text-[11px]">
                              <span className="font-semibold text-slate-800">
                                {comment.author.name}
                              </span>
                              <span className="text-slate-400">
                                {new Date(comment.createdAt).toLocaleString("id-ID", {
                                  day: "2-digit",
                                  month: "short",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </div>
                            <p className="whitespace-pre-wrap text-xs text-slate-700">
                              {comment.content}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {canComment ? (
                      <form onSubmit={handlePostComment} className="flex gap-2 pt-1">
                        <input
                          type="text"
                          value={commentInput}
                          onChange={(e) => setCommentInput(e.target.value)}
                          placeholder="Tulis komentar untuk tim..."
                          className="flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-xs focus:border-[#1A67A3] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={postingComment || !commentInput.trim()}
                          className="flex items-center gap-1 rounded-md bg-[#1A67A3] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#145282] disabled:opacity-50"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>Kirim</span>
                        </button>
                      </form>
                    ) : (
                      <div className="text-[11px] text-slate-400">
                        Role {ROLE_LABELS[userRole]} tidak dapat mengirim komentar.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {detail.activities.map((activity) => (
                      <div
                        key={activity.id}
                        className="rounded border-l-2 border-sky-400 bg-slate-50 px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-800">
                            {activity.user.name}
                          </span>
                          <span className="text-slate-400">
                            {new Date(activity.createdAt).toLocaleString("id-ID", {
                              day: "2-digit",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          {formatActivitySummary(
                            activity.action,
                            activity.changesJson
                          )}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </aside>
  );
}
