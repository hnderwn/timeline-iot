import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Flag,
  History,
  Layers,
} from "lucide-react";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { fetchProjectActivityLogs } from "@/lib/services/activity-log-service";
import {
  fetchAllProjects,
  fetchProjectWorkspaceData,
} from "@/lib/services/project-queries";
import {
  STATUS_BADGE_CLASSES,
  STATUS_LABELS,
} from "@/lib/types/timeline";
import type { WorkPackageStatusValue } from "@/lib/validation/work-package";
import { formatUtcDateString } from "@/lib/scheduler/date-utils";
import { AppShell } from "@/components/layout/AppShell";
import { WorkspaceLoading } from "@/components/layout/WorkspaceLoading";
import { DeleteProjectButton } from "@/components/project/DeleteProjectButton";
import { cn } from "@/lib/utils";

async function ProjectOverviewLoader({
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

  const { project, workPackages, users } = workspace;
  const latestLogs = await fetchProjectActivityLogs({
    projectId: project.id,
    limit: 5,
  });
  const totalCount = workPackages.length;
  const doneCount = workPackages.filter((wp) => wp.status === "DONE").length;
  const blockedCount = workPackages.filter((wp) => wp.status === "BLOCKED").length;
  const milestones = workPackages.filter((wp) => wp.type === "MILESTONE");
  const avgProgress =
    totalCount > 0
      ? Math.round(
          workPackages.reduce((acc, wp) => acc + wp.progress, 0) / totalCount
        )
      : 0;

  const statusCounts: Record<WorkPackageStatusValue, number> = {
    NEW: 0,
    IN_PROGRESS: 0,
    IN_REVIEW: 0,
    DONE: 0,
    BLOCKED: 0,
  };
  for (const wp of workPackages) {
    statusCounts[wp.status] += 1;
  }

  return (
    <AppShell user={user} projects={projects} activeProjectSlug={slug}>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                Overview: {project.name}
              </h1>
              {project.description && (
                <p className="mt-1 text-sm text-slate-500">
                  {project.description}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {user.role === "ADMIN" && (
                <DeleteProjectButton
                  projectSlug={project.slug}
                  projectName={project.name}
                />
              )}
              <Link
                href={`/projects/${project.slug}`}
                className="flex items-center gap-1.5 rounded-md bg-[#1A67A3] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#145282]"
              >
                <span>Buka Gantt Timeline</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Total Work Packages</span>
                <Layers className="h-4 w-4 text-[#1A67A3]" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {totalCount}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Selesai / Rata-rata Progres</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {doneCount} / {avgProgress}%
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Milestones</span>
                <Flag className="h-4 w-4 text-amber-500" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {milestones.length}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Blocked Items</span>
                <AlertTriangle className="h-4 w-4 text-rose-500" />
              </div>
              <div className="mt-2 text-2xl font-bold text-rose-600">
                {blockedCount}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Distribusi Status */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold text-slate-800">
                Distribusi Status Work Package
              </h2>
              <div className="space-y-2.5">
                {(Object.keys(STATUS_LABELS) as WorkPackageStatusValue[]).map(
                  (statusKey) => {
                    const count = statusCounts[statusKey];
                    const pct =
                      totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
                    return (
                      <div key={statusKey} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span
                            className={cn(
                              "rounded border px-2 py-0.5 text-[11px] font-medium",
                              STATUS_BADGE_CLASSES[statusKey]
                            )}
                          >
                            {STATUS_LABELS[statusKey]}
                          </span>
                          <span className="font-mono text-slate-600">
                            {count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                          <div
                            style={{ width: `${pct}%` }}
                            className="h-full rounded-full bg-[#1A67A3]"
                          />
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            </div>

            {/* Milestones & Team Summary */}
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="mb-3 text-sm font-semibold text-slate-800">
                  Target Milestones
                </h2>
                {milestones.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Belum ada milestone pada proyek ini.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {milestones.map((ms) => (
                      <div
                        key={ms.id}
                        className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 font-medium text-slate-800">
                          <span className="inline-block h-2.5 w-2.5 rotate-45 bg-amber-500" />
                          <span>{ms.subject}</span>
                        </div>
                        <span className="font-mono text-slate-500">
                          {ms.dueDate
                            ? formatUtcDateString(new Date(ms.dueDate))
                            : "Belum dijadwalkan"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="mb-3 text-sm font-semibold text-slate-800">
                  Anggota Tim Internal ({users.length})
                </h2>
                <div className="flex flex-wrap gap-2">
                  {users.map((member) => (
                    <span
                      key={member.id}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
                    >
                      {member.name} ·{" "}
                      <span className="font-semibold text-[#1A67A3]">
                        {member.role}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Latest Activity Ringkas */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <History className="h-4 w-4 text-[#1A67A3]" />
                <span>Latest Activity Proyek</span>
              </h2>
              <Link
                href={`/projects/${project.slug}/history`}
                className="flex items-center gap-1 text-xs font-semibold text-[#1A67A3] hover:underline"
              >
                <span>Lihat Semua &amp; Snapshot</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {latestLogs.length === 0 ? (
              <p className="text-xs text-slate-400">
                Belum ada aktivitas tercatat pada proyek ini.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {latestLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                        {log.action}
                      </span>
                      <span className="font-medium text-slate-800">
                        {log.workPackage?.subject ??
                          log.targetSubject ??
                          "Aktivitas Proyek"}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {log.user.name} ·{" "}
                      {new Date(log.createdAt).toLocaleString("id-ID", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

/**
 * @description Halaman ringkasan/overview proyek
 * @param {{ params: Promise<{ slug: string }> }} props - Parameter route slug proyek
 * @returns {JSX.Element} Halaman Project Overview
 */
export default function ProjectOverviewPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={<WorkspaceLoading />}>
      <ProjectOverviewLoader params={params} />
    </Suspense>
  );
}
