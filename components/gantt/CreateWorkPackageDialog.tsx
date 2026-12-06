"use client";

import React, { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import {
  PRIORITY_LABELS,
  STATUS_LABELS,
  TYPE_LABELS,
  type TeamMemberSummary,
  type WorkPackageRowItem,
} from "@/lib/types/timeline";
import type {
  PriorityValue,
  WorkPackageStatusValue,
  WorkPackageTypeValue,
} from "@/lib/validation/work-package";

interface CreateWorkPackageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectSlug: string;
  defaultParentId: string | null;
  workPackages: WorkPackageRowItem[];
  users: TeamMemberSummary[];
  onCreated: () => Promise<void>;
}

/**
 * @description Dialog modal untuk membuat Work Package baru (Summary Task, Task, Milestone, atau Issue)
 * @param {CreateWorkPackageDialogProps} props - State modal, opsi parent, member tim, dan callback refresh
 * @returns {JSX.Element} Dialog pembuatan Work Package
 */
export function CreateWorkPackageDialog({
  open,
  onOpenChange,
  projectSlug,
  defaultParentId,
  workPackages,
  users,
  onCreated,
}: CreateWorkPackageDialogProps) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [subject, setSubject] = useState("");
  const [type, setType] = useState<WorkPackageTypeValue>("TASK");
  const [status, setStatus] = useState<WorkPackageStatusValue>("NEW");
  const [priority, setPriority] = useState<PriorityValue>("NORMAL");
  const [parentId, setParentId] = useState<string>(defaultParentId ?? "");
  const [assigneeId, setAssigneeId] = useState<string>("");
  const [startDate, setStartDate] = useState(todayIso);
  const [dueDate, setDueDate] = useState(todayIso);
  const [progress, setProgress] = useState(0);
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (!subject.trim()) {
      setError("Subject wajib diisi.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(`/api/projects/${projectSlug}/work-packages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: subject.trim(),
          type,
          status,
          priority,
          parentId: parentId || null,
          assigneeId: assigneeId || null,
          startDate: type === "PHASE" ? null : startDate || null,
          dueDate: type === "PHASE" ? null : dueDate || null,
          progress: Number(progress) || 0,
          description: description.trim() || null,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error ?? "Gagal menyimpan Work Package.");
        return;
      }

      setSubject("");
      setDescription("");
      setProgress(0);
      onOpenChange(false);
      await onCreated();
    } catch {
      setError("Terjadi kesalahan jaringan.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
          <div className="mb-4 flex items-center justify-between">
            <Dialog.Title className="text-base font-semibold text-slate-900">
              Tambah Work Package
            </Dialog.Title>
            <Dialog.Close className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {error && (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Subject / Judul Task
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Misal: Integrasi API Endpoint Gantt"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#1A67A3] focus:outline-none focus:ring-1 focus:ring-[#1A67A3]"
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Type
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as WorkPackageTypeValue)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium focus:border-[#1A67A3] focus:outline-none"
                >
                  {(Object.keys(TYPE_LABELS) as WorkPackageTypeValue[]).map((t) => (
                    <option key={t} value={t}>
                      {TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as WorkPackageStatusValue)
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium focus:border-[#1A67A3] focus:outline-none"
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
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as PriorityValue)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium focus:border-[#1A67A3] focus:outline-none"
                >
                  {(Object.keys(PRIORITY_LABELS) as PriorityValue[]).map((p) => (
                    <option key={p} value={p}>
                      {PRIORITY_LABELS[p]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Parent (Opsional)
                </label>
                <select
                  value={parentId}
                  onChange={(e) => setParentId(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs focus:border-[#1A67A3] focus:outline-none"
                >
                  <option value="">-- Root (Tanpa Parent) --</option>
                  {workPackages.map((wp) => (
                    <option key={wp.id} value={wp.id}>
                      [{TYPE_LABELS[wp.type]}] {wp.subject}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Assignee
                </label>
                <select
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs focus:border-[#1A67A3] focus:outline-none"
                >
                  <option value="">-- Belum Ditugaskan --</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {type !== "PHASE" && (
              <div className="grid grid-cols-3 gap-3">
                {type !== "MILESTONE" && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Start Date
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#1A67A3] focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {type === "MILESTONE" ? "Target Date" : "Due Date"}
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#1A67A3] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Progress ({progress}%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={progress}
                    onChange={(e) => setProgress(Number(e.target.value))}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#1A67A3] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Catatan Singkat (Opsional)
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="Catatan singkat MVP..."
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
                disabled={submitting}
                className="rounded-md bg-[#1A67A3] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#145282] disabled:opacity-60"
              >
                {submitting ? "Menyimpan..." : "Buat Work Package"}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
