"use client";

import React, { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Database,
  ExternalLink,
  Eye,
  Link2,
  RefreshCw,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import type { NotionPropertySchema } from "@/lib/notion/notion-client";
import type { NotionColumnMapping } from "@/lib/notion/notion-mapper";
import type {
  NotionPullPreviewItem,
  PublicNotionConfigStatus,
} from "@/lib/notion/notion-sync-service";
import { STATUS_LABELS, TYPE_LABELS } from "@/lib/types/timeline";
import { cn } from "@/lib/utils";

interface NotionSyncDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectSlug: string;
  canEdit: boolean;
  onSynced: () => Promise<void>;
}

const MAPPING_FIELD_CONFIG: Array<{
  key: keyof NotionColumnMapping;
  label: string;
  hint: string;
}> = [
  { key: "subjectProp", label: "Subject / Judul *", hint: "Kolom title utama" },
  { key: "typeProp", label: "Tipe Kegiatan", hint: "Select / Status" },
  { key: "statusProp", label: "Status", hint: "Status / Select" },
  { key: "priorityProp", label: "Prioritas", hint: "Select / Status" },
  {
    key: "startDateProp",
    label: "Start / Timeline Date",
    hint: "Bisa 1 kolom Date rentang",
  },
  {
    key: "dueDateProp",
    label: "Due Date (Opsional)",
    hint: "Kosongkan bila pakai 1 Date",
  },
  { key: "progressProp", label: "Progress (%)", hint: "Number / Percent" },
  { key: "parentProp", label: "Parent / Induk", hint: "Relation / Text" },
  { key: "descriptionProp", label: "Deskripsi / Catatan", hint: "Text / Rich Text" },
];

/**
 * @description Dialog modal untuk menghubungkan proyek OpenTimeline ke Notion Database dan menjalankan Push/Pull on-demand
 * @param {NotionSyncDialogProps} props - State buka dialog, slug proyek, izin edit, dan callback refresh data
 * @returns {JSX.Element} Dialog manajemen koneksi dan sinkronisasi Notion
 */
export function NotionSyncDialog({
  open,
  onOpenChange,
  projectSlug,
  canEdit,
  onSynced,
}: NotionSyncDialogProps) {
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [config, setConfig] = useState<PublicNotionConfigStatus | null>(null);
  const [schemaProps, setSchemaProps] = useState<NotionPropertySchema[]>([]);

  const [tokenInput, setTokenInput] = useState("");
  const [databaseInput, setDatabaseInput] = useState("");
  const [mapping, setMapping] = useState<NotionColumnMapping>({});

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewItems, setPreviewItems] = useState<NotionPullPreviewItem[] | null>(
    null
  );
  const [previewStats, setPreviewStats] = useState<{
    total: number;
    createCount: number;
    updateCount: number;
    unchangedCount: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const loadInitial = async () => {
      setLoadingStatus(true);
      setError(null);
      setNotice(null);
      setPreviewItems(null);
      setPreviewStats(null);
      try {
        const res = await fetch(`/api/projects/${projectSlug}/notion`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!cancelled && res.ok && data.config) {
          const cfg = data.config as PublicNotionConfigStatus;
          setConfig(cfg);
          setDatabaseInput(cfg.databaseId ?? "");
          setMapping(cfg.propertyMapping ?? {});
          setTokenInput("");
        }
      } catch {
        if (!cancelled) {
          setError("Gagal memuat status integrasi Notion.");
        }
      } finally {
        if (!cancelled) {
          setLoadingStatus(false);
        }
      }
    };

    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [open, projectSlug]);

  async function handleDiscoverSchema(setupStandardColumns: boolean) {
    setBusyAction(setupStandardColumns ? "setup" : "discover");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/projects/${projectSlug}/notion/discover`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: tokenInput.trim() || undefined,
          databaseInput: databaseInput.trim() || undefined,
          setupStandardColumns,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error ?? "Gagal menghubungkan ke database Notion.");
        return;
      }

      const props = (payload.schema?.properties ?? []) as NotionPropertySchema[];
      setSchemaProps(props);
      setDatabaseInput(payload.schema?.id ?? databaseInput);
      setMapping((prev) => ({
        ...(payload.detectedMapping ?? {}),
        ...prev,
      }));
      if (setupStandardColumns) {
        setMapping(payload.detectedMapping ?? {});
        setNotice(
          `Kolom standar siap di database "${payload.schema?.title ?? "Notion"}" (${props.length} properti terdeteksi). Klik Simpan Koneksi.`
        );
      } else {
        setNotice(
          `Terhubung ke "${payload.schema?.title ?? "Notion"}" — ${props.length} kolom terdeteksi. Sesuaikan pemetaan lalu klik Simpan Koneksi.`
        );
      }
    } catch {
      setError("Gagal menghubungi server Notion.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveConfig(event: React.FormEvent) {
    event.preventDefault();
    setBusyAction("save");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/projects/${projectSlug}/notion`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: tokenInput.trim() || undefined,
          databaseInput: databaseInput.trim(),
          propertyMapping: mapping,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error ?? "Gagal menyimpan koneksi Notion.");
        return;
      }
      setConfig(payload.config);
      if (payload.schema?.properties) {
        setSchemaProps(payload.schema.properties);
      }
      setTokenInput("");
      setNotice("Koneksi & pemetaan kolom Notion berhasil disimpan.");
    } catch {
      setError("Gagal menyimpan koneksi ke server.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDisconnect() {
    if (
      !window.confirm(
        "Putuskan koneksi Notion untuk proyek ini? Data lokal PostgreSQL tetap aman dan tidak dihapus."
      )
    ) {
      return;
    }

    setBusyAction("disconnect");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/projects/${projectSlug}/notion`, {
        method: "DELETE",
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error ?? "Gagal memutuskan koneksi.");
        return;
      }
      setConfig(payload.config);
      setSchemaProps([]);
      setDatabaseInput("");
      setMapping({});
      setTokenInput("");
      setPreviewItems(null);
      setPreviewStats(null);
      setNotice("Koneksi Notion diputus.");
    } catch {
      setError("Gagal memutuskan koneksi Notion.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSyncAction(action: "preview_pull" | "pull" | "push") {
    setBusyAction(action);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/projects/${projectSlug}/notion/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error ?? "Sinkronisasi Notion gagal.");
        return;
      }

      if (action === "preview_pull") {
        setPreviewItems(payload.result.previewItems ?? []);
        setPreviewStats({
          total: payload.result.totalNotionRows,
          createCount: payload.result.createdCount,
          updateCount: payload.result.updatedCount,
          unchangedCount: payload.result.unchangedCount,
        });
        setNotice("Preview fetch dari Notion selesai. Periksa perubahan di bawah sebelum menarik data.");
      } else if (action === "pull") {
        setPreviewItems(null);
        setPreviewStats(null);
        setNotice(
          `Fetch selesai: ${payload.result.createdCount} baru, ${payload.result.updatedCount} diperbarui, ${payload.result.unchangedCount} sama.`
        );
        const statusRes = await fetch(`/api/projects/${projectSlug}/notion`, {
          cache: "no-store",
        });
        if (statusRes.ok) {
          const statusPayload = await statusRes.json();
          setConfig(statusPayload.config);
        }
        await onSynced();
      } else if (action === "push") {
        setNotice(
          `Push ke Notion selesai: ${payload.result.createdInNotionCount} baris baru dibuat, ${payload.result.updatedInNotionCount} baris diperbarui di Notion Database.`
        );
        const statusRes = await fetch(`/api/projects/${projectSlug}/notion`, {
          cache: "no-store",
        });
        if (statusRes.ok) {
          const statusPayload = await statusRes.json();
          setConfig(statusPayload.config);
        }
        await onSynced();
      }
    } catch {
      setError("Gagal berkomunikasi dengan endpoint sinkronisasi Notion.");
    } finally {
      setBusyAction(null);
    }
  }

  const allSelectableProps =
    schemaProps.length > 0
      ? schemaProps
      : Object.values(mapping)
          .filter((v): v is string => Boolean(v))
          .map((name) => ({ id: name, name, type: "custom" }));

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[96vw] max-w-3xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
          <div className="mb-4 flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
            <div>
              <Dialog.Title className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Database className="h-4 w-4 text-[#1A67A3]" />
                <span>Integrasi Notion Database</span>
              </Dialog.Title>
              <Dialog.Description className="mt-0.5 text-xs text-slate-500">
                Master data &amp; backup tetap berada di PostgreSQL lokal. Sinkronisasi ke Notion berjalan manual (Push untuk tampilan dokumen tim / Fetch untuk tarik pembaruan).
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Tutup dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          {/* Banner Status Koneksi */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "inline-block h-2.5 w-2.5 rounded-full",
                  config?.configured ? "bg-emerald-500" : "bg-slate-300"
                )}
              />
              <div>
                <div className="font-semibold text-slate-800">
                  {loadingStatus
                    ? "Memuat status..."
                    : config?.configured
                      ? `Terhubung ke "${config.databaseTitle ?? "Notion Database"}"`
                      : "Belum terhubung ke Notion"}
                </div>
                {config?.configured && (
                  <div className="text-[11px] text-slate-500">
                    Token: <span className="font-mono">{config.maskedToken}</span>
                    {config.lastSyncedAt && (
                      <span>
                        {" · "}Sync terakhir ({config.lastSyncDirection ?? "-"}):{" "}
                        {new Date(config.lastSyncedAt).toLocaleString("id-ID")}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {config?.databaseUrl && (
              <a
                href={config.databaseUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-[#1A67A3] hover:bg-sky-50"
              >
                <span>Buka Database Notion</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{notice}</span>
            </div>
          )}

          {/* Panel Sinkronisasi On-Demand (muncul saat sudah terhubung) */}
          {config?.configured && canEdit && (
            <div className="mb-5 rounded-lg border border-sky-200 bg-sky-50/50 p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">
                  Sinkronisasi On-Demand (Manual)
                </span>
                <span className="text-[11px] text-slate-500">
                  Rate-limit aman • Zero overwrite otomatis
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleSyncAction("push")}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#1A67A3] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#145282] disabled:opacity-50"
                >
                  <ArrowUpFromLine className="h-3.5 w-3.5" />
                  <span>
                    {busyAction === "push"
                      ? "Mengirim ke Notion..."
                      : "Push Data Master → Notion"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleSyncAction("preview_pull")}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                >
                  <Eye className="h-3.5 w-3.5 text-[#1A67A3]" />
                  <span>
                    {busyAction === "preview_pull"
                      ? "Memeriksa Notion..."
                      : "Cek Perubahan dari Notion"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleSyncAction("pull")}
                  className="inline-flex items-center gap-1.5 rounded-md border border-emerald-600 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  <ArrowDownToLine className="h-3.5 w-3.5" />
                  <span>
                    {busyAction === "pull"
                      ? "Menarik dari Notion..."
                      : "Fetch Notion → Master SQL"}
                  </span>
                </button>
              </div>

              {previewStats && previewItems && (
                <div className="mt-3 rounded-md border border-slate-200 bg-white p-2.5">
                  <div className="mb-2 flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-600">
                    <span>Total di Notion: {previewStats.total}</span>
                    <span className="text-emerald-700">
                      + Baru: {previewStats.createCount}
                    </span>
                    <span className="text-amber-700">
                      ↻ Diperbarui: {previewStats.updateCount}
                    </span>
                    <span className="text-slate-400">
                      = Sama: {previewStats.unchangedCount}
                    </span>
                  </div>
                  <div className="max-h-40 overflow-y-auto rounded border border-slate-100">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="px-2 py-1">Aksi</th>
                          <th className="px-2 py-1">Subject</th>
                          <th className="px-2 py-1">Tipe</th>
                          <th className="px-2 py-1">Status</th>
                          <th className="px-2 py-1">Tanggal</th>
                          <th className="px-2 py-1 text-right">%</th>
                        </tr>
                      </thead>
                      <tbody>
                        {previewItems.slice(0, 30).map((item) => (
                          <tr
                            key={item.externalPageId}
                            className="border-t border-slate-100"
                          >
                            <td className="px-2 py-1 font-semibold">
                              {item.action === "CREATE" ? (
                                <span className="text-emerald-600">BARU</span>
                              ) : item.action === "UPDATE" ? (
                                <span className="text-amber-600">UPDATE</span>
                              ) : (
                                <span className="text-slate-400">SAMA</span>
                              )}
                            </td>
                            <td className="max-w-[200px] truncate px-2 py-1 font-medium text-slate-800">
                              {item.subject}
                            </td>
                            <td className="px-2 py-1 text-slate-600">
                              {TYPE_LABELS[item.type as keyof typeof TYPE_LABELS] ?? item.type}
                            </td>
                            <td className="px-2 py-1 text-slate-600">
                              {STATUS_LABELS[item.status as keyof typeof STATUS_LABELS] ?? item.status}
                            </td>
                            <td className="px-2 py-1 font-mono text-[10px] text-slate-500">
                              {item.startDate ?? "—"} → {item.dueDate ?? "—"}
                            </td>
                            <td className="px-2 py-1 text-right font-mono text-slate-700">
                              {item.progress}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Form Pengaturan Koneksi & Column Mapping */}
          {canEdit ? (
            <form onSubmit={handleSaveConfig} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Internal Integration Token
                  </label>
                  <input
                    type="password"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder={
                      config?.configured
                        ? `Tersimpan (${config.maskedToken}) — kosongkan jika tetap`
                        : "ntn_... atau secret_..."
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs focus:border-[#1A67A3] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    URL atau Database ID Notion
                  </label>
                  <input
                    type="text"
                    required
                    value={databaseInput}
                    onChange={(e) => setDatabaseInput(e.target.value)}
                    placeholder="https://www.notion.so/.../xxxxxxxx?v=..."
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs focus:border-[#1A67A3] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleDiscoverSchema(false)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[#1A67A3]" />
                  <span>Deteksi Kolom Database</span>
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleDiscoverSchema(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Wand2 className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Auto-Buat Kolom Standar di Notion</span>
                </button>
              </div>

              {/* Pemetaan Kolom */}
              {allSelectableProps.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Pemetaan Kolom Notion ↔ OpenTimeline
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    {MAPPING_FIELD_CONFIG.map((field) => (
                      <div key={field.key}>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          {field.label}
                        </label>
                        <select
                          value={mapping[field.key] ?? ""}
                          onChange={(e) =>
                            setMapping((prev) => ({
                              ...prev,
                              [field.key]: e.target.value || undefined,
                            }))
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700"
                        >
                          <option value="">— Tidak dipetakan —</option>
                          {allSelectableProps.map((prop) => (
                            <option key={prop.id} value={prop.name}>
                              {prop.name} ({prop.type})
                            </option>
                          ))}
                        </select>
                        <span className="mt-0.5 block text-[10px] text-slate-400">
                          {field.hint}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <div>
                  {config?.configured && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleDisconnect()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Putuskan Koneksi</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Tutup
                    </button>
                  </Dialog.Close>
                  <button
                    type="submit"
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>
                      {busyAction === "save"
                        ? "Menyimpan..."
                        : "Simpan Koneksi Notion"}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              Anda login dengan role <strong>Viewer</strong>. Hanya Admin / Member yang dapat mengatur koneksi atau menjalankan sinkronisasi Notion.
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
