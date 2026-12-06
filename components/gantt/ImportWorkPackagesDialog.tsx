"use client";

import React, { useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  SlidersHorizontal,
  Upload,
  X,
} from "lucide-react";
import {
  detectColumnMapping,
  IMPORT_CSV_TEMPLATE,
  IMPORT_FIELD_LABELS,
  parseCsvMatrix,
  parseWorkPackageMatrix,
  type ColumnMapping,
  type ImportTargetField,
} from "@/lib/import/work-package-import";
import {
  STATUS_BADGE_CLASSES,
  STATUS_LABELS,
  TYPE_BADGE_CLASSES,
  TYPE_LABELS,
} from "@/lib/types/timeline";
import { cn } from "@/lib/utils";

interface ImportWorkPackagesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectSlug?: string;
  availableProjects?: Array<{ slug: string; name: string }>;
  allowCreateProject?: boolean;
  onImported: (targetSlug: string) => Promise<void> | void;
}

const MAPPABLE_FIELDS: ImportTargetField[] = [
  "subject",
  "type",
  "status",
  "startDate",
  "dueDate",
  "duration",
  "parent",
  "assignee",
  "progress",
  "predecessor",
];

/**
 * @description Modal import Work Package dari file CSV atau Excel (.xlsx) dengan pemetaan kolom, pilih proyek/buat baru, & tombol salin error
 * @param {ImportWorkPackagesDialogProps} props - State modal, proyek target/daftar proyek, dan callback refresh
 * @returns {JSX.Element} Dialog import data tabular
 */
export function ImportWorkPackagesDialog({
  open,
  onOpenChange,
  projectSlug,
  availableProjects,
  allowCreateProject = false,
  onImported,
}: ImportWorkPackagesDialogProps) {
  const showProjectSelector = Array.isArray(availableProjects);
  const [targetMode, setTargetMode] = useState<"existing" | "new">(
    availableProjects && availableProjects.length === 0 && allowCreateProject
      ? "new"
      : "existing"
  );
  const [selectedSlug, setSelectedSlug] = useState<string>(
    projectSlug ?? availableProjects?.[0]?.slug ?? ""
  );
  const [newProjectName, setNewProjectName] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [rawMatrix, setRawMatrix] = useState<string[][]>([]);
  const [columnMapping, setColumnMapping] = useState<ColumnMapping>({});
  const [showMapping, setShowMapping] = useState(false);
  const [parsingFile, setParsingFile] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [copiedErrors, setCopiedErrors] = useState(false);
  const [importing, setImporting] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const dragDepthRef = useRef(0);

  const headers = useMemo(() => rawMatrix[0] ?? [], [rawMatrix]);

  const parsedResult = useMemo(() => {
    if (rawMatrix.length === 0) {
      return { rows: [], errors: [] };
    }
    return parseWorkPackageMatrix(rawMatrix, columnMapping);
  }, [rawMatrix, columnMapping]);

  const parsedRows = parsedResult.rows;
  const rowErrors = parsedResult.errors;

  function handleDownloadCsvTemplate() {
    const blob = new Blob([IMPORT_CSV_TEMPLATE], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "template-work-packages.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function processSelectedFile(file: File) {
    const lower = file.name.toLowerCase();
    const isExcel = lower.endsWith(".xlsx") || lower.endsWith(".xls");
    const isCsv = lower.endsWith(".csv") || file.type === "text/csv";

    if (!isExcel && !isCsv) {
      setSubmitError(
        `Format file "${file.name}" tidak didukung. Gunakan file .csv, .xls, atau .xlsx.`
      );
      return;
    }

    setSubmitError(null);
    setCopiedErrors(false);
    setFileName(file.name);

    if (isExcel) {
      setParsingFile(true);
      try {
        const formData = new FormData();
        formData.append("file", file);
        const response = await fetch("/api/import/parse", {
          method: "POST",
          body: formData,
        });
        const payload = await response.json();
        if (!response.ok) {
          setRawMatrix([]);
          setColumnMapping({});
          setSubmitError(
            payload.error ?? "Gagal membaca file Excel (.xls / .xlsx)."
          );
          return;
        }
        const matrix = (payload.matrix ?? []) as string[][];
        const detected = detectColumnMapping(matrix[0] ?? []);
        setRawMatrix(matrix);
        setColumnMapping(detected);
        if (detected.subject === undefined) {
          setShowMapping(true);
        }
      } catch {
        setRawMatrix([]);
        setSubmitError("Terjadi kesalahan jaringan saat membaca file Excel.");
      } finally {
        setParsingFile(false);
      }
      return;
    }

    const text = await file.text();
    const matrix = parseCsvMatrix(text);
    const detected = detectColumnMapping(matrix[0] ?? []);
    setRawMatrix(matrix);
    setColumnMapping(detected);
    if (detected.subject === undefined) {
      setShowMapping(true);
    }
  }

  async function handleFileSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    await processSelectedFile(file);
  }

  function handleModalDragEnter(event: React.DragEvent) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current += 1;
    setIsDraggingFile(true);
  }

  function handleModalDragOver(event: React.DragEvent) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "copy";
  }

  function handleModalDragLeave(event: React.DragEvent) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFile(false);
    }
  }

  async function handleModalDrop(event: React.DragEvent) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setIsDraggingFile(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      await processSelectedFile(file);
    }
  }

  function handleMappingChange(field: ImportTargetField, value: string) {
    setColumnMapping((prev) => {
      const next = { ...prev };
      if (value === "") {
        delete next[field];
      } else {
        next[field] = Number(value);
      }
      return next;
    });
  }

  async function handleCopyErrors() {
    if (rowErrors.length === 0) return;
    const text = [
      `Ditemukan ${rowErrors.length} error pada file ${fileName ?? ""}:`,
      ...rowErrors.map((err) => `Baris ${err.rowNumber}: ${err.message}`),
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedErrors(true);
      setTimeout(() => setCopiedErrors(false), 2500);
    } catch {
      setSubmitError("Browser menolak akses clipboard.");
    }
  }

  async function handleConfirmImport() {
    if (parsedRows.length === 0 || rowErrors.length > 0) return;

    setImporting(true);
    setSubmitError(null);
    try {
      let targetSlug = projectSlug ?? selectedSlug;

      if (showProjectSelector && targetMode === "new") {
        if (!newProjectName.trim()) {
          setSubmitError("Nama proyek baru wajib diisi.");
          setImporting(false);
          return;
        }
        const createRes = await fetch("/api/projects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: newProjectName.trim(),
            description: fileName ? `Diimpor dari ${fileName}` : null,
          }),
        });
        const createPayload = await createRes.json();
        if (!createRes.ok) {
          setSubmitError(createPayload.error ?? "Gagal membuat proyek baru.");
          setImporting(false);
          return;
        }
        targetSlug = createPayload.project.slug;
      }

      if (!targetSlug) {
        setSubmitError("Pilih proyek tujuan terlebih dahulu.");
        setImporting(false);
        return;
      }

      const response = await fetch(`/api/projects/${targetSlug}/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: parsedRows }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setSubmitError(payload.error ?? "Gagal mengimpor data.");
        return;
      }

      setFileName(null);
      setNewProjectName("");
      setRawMatrix([]);
      setColumnMapping({});
      onOpenChange(false);
      await onImported(targetSlug);
    } catch {
      setSubmitError("Terjadi kesalahan jaringan saat mengimpor.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px]" />
        <Dialog.Content
          onDragEnter={handleModalDragEnter}
          onDragOver={handleModalDragOver}
          onDragLeave={handleModalDragLeave}
          onDrop={(e) => void handleModalDrop(e)}
          className={cn(
            "fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[95vw] max-w-6xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border bg-white p-5 shadow-xl transition",
            isDraggingFile
              ? "border-[#1A67A3] ring-4 ring-[#1A67A3]/20"
              : "border-slate-200"
          )}
        >
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-[#1A67A3]" />
              <Dialog.Title className="text-base font-semibold text-slate-900">
                Import Work Package (CSV / XLS / XLSX)
              </Dialog.Title>
            </div>
            <Dialog.Close className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs">
            <div className="text-slate-600">
              Mendukung file <span className="font-semibold text-slate-800">.csv</span>,{" "}
              <span className="font-semibold text-slate-800">.xls</span> &amp;{" "}
              <span className="font-semibold text-slate-800">.xlsx</span> termasuk format export OpenProject lengkap dengan relasinya.
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleDownloadCsvTemplate}
                className="flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Download className="h-3.5 w-3.5 text-[#1A67A3]" />
                <span>Template CSV</span>
              </button>
              <a
                href="/api/import/template?format=xlsx"
                className="flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Download className="h-3.5 w-3.5 text-emerald-600" />
                <span>Template XLSX</span>
              </a>
            </div>
          </div>

          {showProjectSelector && (
            <div className="mb-3 rounded-lg border border-slate-200 bg-white p-3 text-xs">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-700">
                  Tujuan Proyek Import
                </span>
                {allowCreateProject && (
                  <div className="flex overflow-hidden rounded-md border border-slate-300 bg-slate-50">
                    <button
                      type="button"
                      onClick={() => setTargetMode("existing")}
                      disabled={(availableProjects?.length ?? 0) === 0}
                      className={cn(
                        "px-2.5 py-1 text-[11px] font-medium transition disabled:opacity-40",
                        targetMode === "existing"
                          ? "bg-[#1A67A3] text-white"
                          : "text-slate-600 hover:bg-white"
                      )}
                    >
                      Proyek yang Ada
                    </button>
                    <button
                      type="button"
                      onClick={() => setTargetMode("new")}
                      className={cn(
                        "px-2.5 py-1 text-[11px] font-medium transition",
                        targetMode === "new"
                          ? "bg-[#1A67A3] text-white"
                          : "text-slate-600 hover:bg-white"
                      )}
                    >
                      + Proyek Baru
                    </button>
                  </div>
                )}
              </div>

              {targetMode === "existing" ? (
                <select
                  value={selectedSlug}
                  onChange={(e) => setSelectedSlug(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#1A67A3] focus:outline-none"
                >
                  {(availableProjects ?? []).map((proj) => (
                    <option key={proj.slug} value={proj.slug}>
                      {proj.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="Nama proyek baru (misal: Paket Penugasan Q4)"
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#1A67A3] focus:outline-none"
                />
              )}
            </div>
          )}

          {/* File Picker & Dropzone */}
          <label
            className={cn(
              "mb-3 flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-4 text-center transition",
              isDraggingFile
                ? "border-[#1A67A3] bg-sky-50/80 ring-2 ring-[#1A67A3]/25"
                : "border-slate-300 bg-slate-50/50 hover:border-[#1A67A3] hover:bg-sky-50/40"
            )}
          >
            <Upload className="mb-1 h-5 w-5 text-[#1A67A3]" />
            <span className="text-xs font-semibold text-slate-700">
              {parsingFile
                ? "Membaca file Excel..."
                : isDraggingFile
                  ? "Lepaskan file di sini untuk mengunggah (.csv, .xls, .xlsx)"
                  : fileName
                    ? `File dipilih: ${fileName} (tarik file baru atau klik untuk mengganti)`
                    : "Tarik & lepas file ke sini, atau klik untuk memilih (.csv, .xls, .xlsx)"}
            </span>
            <span className="mt-0.5 text-[11px] text-slate-400">
              Mendukung tanggal YYYY-MM-DD, DD/MM/YYYY, MM/DD/YYYY, maupun format Excel native
            </span>
            <input
              type="file"
              accept=".csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleFileSelect}
              className="hidden"
            />
          </label>

          {/* Column Mapping Toggle & Grid */}
          {headers.length > 0 && (
            <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50/60 p-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#1A67A3]" />
                  Pemetaan Kolom ({headers.length} kolom terdeteksi)
                </span>
                <button
                  type="button"
                  onClick={() => setShowMapping((prev) => !prev)}
                  className="text-xs font-medium text-[#1A67A3] hover:underline"
                >
                  {showMapping ? "Sembunyikan Mapping" : "Ubah Mapping Kolom"}
                </button>
              </div>

              {showMapping && (
                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {MAPPABLE_FIELDS.map((field) => (
                    <div key={field}>
                      <label className="mb-0.5 block truncate text-[10px] font-semibold text-slate-500">
                        {IMPORT_FIELD_LABELS[field]}
                      </label>
                      <select
                        value={
                          columnMapping[field] !== undefined
                            ? String(columnMapping[field])
                            : ""
                        }
                        onChange={(e) =>
                          handleMappingChange(field, e.target.value)
                        }
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700"
                      >
                        <option value="">-- Abaikan --</option>
                        {headers.map((headerName, idx) => (
                          <option key={`${headerName}-${idx}`} value={String(idx)}>
                            {headerName || `Kolom ${idx + 1}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {submitError && (
            <div className="mb-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {submitError}
            </div>
          )}

          {rowErrors.length > 0 && (
            <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>Ditemukan {rowErrors.length} error:</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyErrors}
                  className="flex items-center gap-1 rounded border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-100"
                >
                  {copiedErrors ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span className="text-emerald-700">Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Error</span>
                    </>
                  )}
                </button>
              </div>
              <ul className="max-h-48 list-disc space-y-1 overflow-y-auto pl-5 pr-1">
                {rowErrors.map((err, idx) => (
                  <li key={idx}>
                    <span className="font-semibold">Baris {err.rowNumber}:</span>{" "}
                    {err.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Preview Table */}
          {parsedRows.length > 0 && (
            <div className="mb-4 flex flex-1 flex-col overflow-hidden rounded-lg border border-slate-200">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  {parsedRows.length} baris siap diimpor
                </span>
              </div>
              <div className="flex-1 overflow-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-500">
                    <tr>
                      <th className="min-w-[220px] px-2.5 py-1.5">Subject / Perihal</th>
                      <th className="whitespace-nowrap px-2.5 py-1.5">Type</th>
                      <th className="whitespace-nowrap px-2.5 py-1.5">Status</th>
                      <th className="min-w-[140px] px-2.5 py-1.5">Parent</th>
                      <th className="whitespace-nowrap px-2.5 py-1.5">Start</th>
                      <th className="whitespace-nowrap px-2.5 py-1.5">Due</th>
                      <th className="whitespace-nowrap px-2.5 py-1.5 text-right">%</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedRows.map((row) => (
                      <tr key={row.rowNumber}>
                        <td className="px-2.5 py-1.5 font-medium text-slate-800">
                          {row.subject}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1.5">
                          <span
                            className={cn(
                              "inline-block whitespace-nowrap rounded border px-2 py-0.5 text-[10px] font-bold",
                              TYPE_BADGE_CLASSES[row.type]
                            )}
                          >
                            {TYPE_LABELS[row.type]}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1.5">
                          <span
                            className={cn(
                              "inline-block whitespace-nowrap rounded border px-2 py-0.5 text-[10px] font-medium",
                              STATUS_BADGE_CLASSES[row.status]
                            )}
                          >
                            {STATUS_LABELS[row.status]}
                          </span>
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-500">
                          {row.parentSubject ?? "—"}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-slate-500">
                          {row.startDate ?? "—"}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-slate-500">
                          {row.dueDate ?? "—"}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 text-right font-mono">
                          {row.progress}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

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
              type="button"
              onClick={handleConfirmImport}
              disabled={
                importing ||
                parsingFile ||
                parsedRows.length === 0 ||
                rowErrors.length > 0
              }
              className="rounded-md bg-[#1A67A3] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#145282] disabled:opacity-50"
            >
              {importing
                ? "Mengimpor..."
                : `Import ${parsedRows.length} Work Package`}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
