'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  BookmarkPlus,
  Calendar,
  ChevronDown,
  ChevronRight,
  Columns2,
  Database,
  Download,
  FileImage,
  FileSpreadsheet,
  FileUp,
  FolderPlus,
  GitBranch,
  GripVertical,
  History,
  MessageSquare,
  PanelRightOpen,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Table2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { canEditWorkPackages, type AccessRole } from '@/lib/auth/permissions';
import { buildGanttSvgDocument } from '@/lib/export/gantt-svg-export';
import { buildInlineEditPatch, getInitialInlineValue, isInlineFieldEditable, type InlineEditField } from '@/lib/gantt/inline-edit-utils';
import {
  buildTimelineSnapshotPayload,
  computeSnapshotFingerprint,
  type TimelineSnapshotPayload,
} from '@/lib/gantt/version-diff';
import { diffUtcDays, formatUtcDateString, toUtcDay } from '@/lib/scheduler/date-utils';
import { computeTimelineRange, flattenWorkPackageTree, getDayWidthPx, getTickDensityMode, stepZoomIn, stepZoomOut, type GanttZoomLevel } from '@/lib/gantt/tree-utils';
import { buildTableGridTemplate, clampColumnWidth, computeTableTotalWidth, DEFAULT_TABLE_COLUMN_WIDTHS, normalizeTableColumnWidths, type TableColumnKey, type TableColumnWidths } from '@/lib/gantt/column-widths';
import type { DropPosition } from '@/lib/gantt/reorder-utils';
import { CONTRAST_LABELS, LABEL_POSITION_LABELS, THICKNESS_LABELS, type GanttAccentContrast, type GanttLabelPosition, type GanttLineThickness, type GanttVisualSettings } from '@/lib/gantt/theme-presets';
import { COLOR_SWATCHES, DEFAULT_TYPE_PALETTE, normalizeTypePalette, SWATCH_KEYS, type ColorSwatchKey } from '@/lib/gantt/type-palette';
import { STATUS_BADGE_CLASSES, STATUS_LABELS, TYPE_LABELS, TYPE_SHORT_BADGES, type ProjectSummary, type TeamMemberSummary, type WorkPackageRelationItem, type WorkPackageRowItem } from '@/lib/types/timeline';
import type { WorkPackageStatusValue, WorkPackageTypeValue } from '@/lib/validation/work-package';
import { cn } from '@/lib/utils';
import { CreateWorkPackageDialog } from './CreateWorkPackageDialog';
import { GanttTimelinePane } from './GanttTimelinePane';
import { ImportWorkPackagesDialog } from './ImportWorkPackagesDialog';
import { NotionSyncDialog } from './NotionSyncDialog';
import { RowContextMenu } from './RowContextMenu';
import { WorkPackageDrawer } from './WorkPackageDrawer';

const ROW_HEIGHT = 40;
const HEADER_HEIGHT = 52;
const VISUAL_STORAGE_KEY = 'opentimeline.gantt.visual.v1';
const SPLIT_WIDTH_STORAGE_KEY = 'opentimeline.gantt.splitWidth.v1';
const COL_WIDTHS_STORAGE_KEY = 'opentimeline.gantt.colWidths.v1';
const DEFAULT_SPLIT_WIDTH_PX = 560;
const DEFAULT_COL_WIDTHS_JSON = JSON.stringify(DEFAULT_TABLE_COLUMN_WIDTHS);
const DEFAULT_VISUAL_JSON = JSON.stringify({
  contrast: 'default',
  thickness: 'normal',
  labelPosition: 'inside',
  typePalette: DEFAULT_TYPE_PALETTE,
} satisfies GanttVisualSettings);

function subscribeVisualStorage(callback: () => void): () => void {
  window.addEventListener('storage', callback);
  window.addEventListener('opentimeline-visual-change', callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener('opentimeline-visual-change', callback);
  };
}

function getVisualSnapshot(): string {
  try {
    return window.localStorage.getItem(VISUAL_STORAGE_KEY) ?? DEFAULT_VISUAL_JSON;
  } catch {
    return DEFAULT_VISUAL_JSON;
  }
}

function getVisualServerSnapshot(): string {
  return DEFAULT_VISUAL_JSON;
}

function subscribeSplitWidthStorage(callback: () => void): () => void {
  window.addEventListener('storage', callback);
  window.addEventListener('opentimeline-split-change', callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener('opentimeline-split-change', callback);
  };
}

function getSplitWidthSnapshot(): number {
  try {
    const raw = window.localStorage.getItem(SPLIT_WIDTH_STORAGE_KEY);
    const parsed = raw ? Number(raw) : DEFAULT_SPLIT_WIDTH_PX;
    return Number.isFinite(parsed) && parsed >= 280 ? parsed : DEFAULT_SPLIT_WIDTH_PX;
  } catch {
    return DEFAULT_SPLIT_WIDTH_PX;
  }
}

function getSplitWidthServerSnapshot(): number {
  return DEFAULT_SPLIT_WIDTH_PX;
}

function subscribeColWidthsStorage(callback: () => void): () => void {
  window.addEventListener('storage', callback);
  window.addEventListener('opentimeline-colwidths-change', callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener('opentimeline-colwidths-change', callback);
  };
}

function getColWidthsSnapshot(): string {
  try {
    return window.localStorage.getItem(COL_WIDTHS_STORAGE_KEY) ?? DEFAULT_COL_WIDTHS_JSON;
  } catch {
    return DEFAULT_COL_WIDTHS_JSON;
  }
}

function getColWidthsServerSnapshot(): string {
  return DEFAULT_COL_WIDTHS_JSON;
}

interface GanttWorkspaceProps {
  project: ProjectSummary;
  initialWorkPackages: WorkPackageRowItem[];
  initialRelations: WorkPackageRelationItem[];
  users: TeamMemberSummary[];
  userRole: AccessRole;
}

/**
 * @description Workspace utama Split-View Gantt Chart (Tabel Tree di kiri + Interactive Timeline di kanan + Detail Drawer)
 * @param {GanttWorkspaceProps} props - Data awal proyek, work packages, relasi, user tim, dan role aktif
 * @returns {JSX.Element} Tampilan penuh manajemen timeline proyek
 */
export function GanttWorkspace({ project, initialWorkPackages, initialRelations, users, userRole }: GanttWorkspaceProps) {
  const [workPackages, setWorkPackages] = useState<WorkPackageRowItem[]>(initialWorkPackages);
  const [relations, setRelations] = useState<WorkPackageRelationItem[]>(initialRelations);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dayWidthPx, setDayWidthPx] = useState<number>(getDayWidthPx('DAY'));
  const [viewMode, setViewMode] = useState<'split' | 'table' | 'gantt'>('split');

  // Highlight relasi & context menu & table drag-and-drop states
  const [highlightedRelationTargetId, setHighlightedRelationTargetId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    item: WorkPackageRowItem;
    x: number;
    y: number;
  } | null>(null);
  const [draggedRowId, setDraggedRowId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    position: DropPosition;
  } | null>(null);
  const [resizingSplit, setResizingSplit] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');

  // Dialog & toast & inline edit state
  const [createOpen, setCreateOpen] = useState(false);
  const [createParentId, setCreateParentId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [notionOpen, setNotionOpen] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [editingCell, setEditingCell] = useState<{
    id: string;
    field: InlineEditField;
    draftValue: string;
  } | null>(null);
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [drawerSyncVersion, setDrawerSyncVersion] = useState(0);
  const inlineClosingRef = useRef(false);

  // Undo / Redo & Snapshot Backup state
  const [undoStack, setUndoStack] = useState<TimelineSnapshotPayload[]>([]);
  const [redoStack, setRedoStack] = useState<TimelineSnapshotPayload[]>([]);
  const [historyBusy, setHistoryBusy] = useState<'UNDO' | 'REDO' | 'BACKUP' | null>(null);
  const [historyNotice, setHistoryNotice] = useState<string | null>(null);
  const currentStateRef = useRef<TimelineSnapshotPayload>(
    buildTimelineSnapshotPayload(initialWorkPackages, initialRelations)
  );

  useEffect(() => {
    currentStateRef.current = buildTimelineSnapshotPayload(workPackages, relations);
  }, [workPackages, relations]);

  const visualJson = useSyncExternalStore(subscribeVisualStorage, getVisualSnapshot, getVisualServerSnapshot);

  const visualSettings = useMemo<GanttVisualSettings>(() => {
    try {
      const parsed = JSON.parse(visualJson) as Partial<GanttVisualSettings>;
      return {
        contrast: parsed.contrast === 'soft' || parsed.contrast === 'default' || parsed.contrast === 'bold' ? parsed.contrast : 'default',
        thickness: parsed.thickness === 'thin' || parsed.thickness === 'normal' || parsed.thickness === 'thick' ? parsed.thickness : 'normal',
        labelPosition: parsed.labelPosition === 'outside' ? 'outside' : 'inside',
        typePalette: normalizeTypePalette(parsed.typePalette),
      };
    } catch {
      return {
        contrast: 'default',
        thickness: 'normal',
        labelPosition: 'inside',
        typePalette: DEFAULT_TYPE_PALETTE,
      };
    }
  }, [visualJson]);

  const activePalette = visualSettings.typePalette ?? DEFAULT_TYPE_PALETTE;

  function updateVisualSettings(patch: Partial<GanttVisualSettings>) {
    const next: GanttVisualSettings = {
      ...visualSettings,
      ...patch,
      typePalette: patch.typePalette ?? activePalette,
    };
    try {
      window.localStorage.setItem(VISUAL_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event('opentimeline-visual-change'));
    } catch {
      // Ignore storage failures
    }
  }

  function updateTypeColor(type: WorkPackageTypeValue, swatch: ColorSwatchKey) {
    updateVisualSettings({
      typePalette: {
        ...activePalette,
        [type]: swatch,
      },
    });
  }

  const leftScrollRef = useRef<HTMLDivElement | null>(null);
  const rightScrollRef = useRef<HTMLDivElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const syncingScrollRef = useRef<'left' | 'right' | null>(null);

  const tablePaneWidthPx = useSyncExternalStore(subscribeSplitWidthStorage, getSplitWidthSnapshot, getSplitWidthServerSnapshot);

  function saveTablePaneWidth(nextWidth: number) {
    try {
      window.localStorage.setItem(SPLIT_WIDTH_STORAGE_KEY, String(Math.round(nextWidth)));
      window.dispatchEvent(new Event('opentimeline-split-change'));
    } catch {
      // Ignore storage failures
    }
  }

  const colWidthsJson = useSyncExternalStore(subscribeColWidthsStorage, getColWidthsSnapshot, getColWidthsServerSnapshot);

  const colWidths = useMemo<TableColumnWidths>(() => {
    try {
      return normalizeTableColumnWidths(JSON.parse(colWidthsJson) as Partial<TableColumnWidths>);
    } catch {
      return DEFAULT_TABLE_COLUMN_WIDTHS;
    }
  }, [colWidthsJson]);

  const tableGridTemplate = useMemo(() => buildTableGridTemplate(colWidths), [colWidths]);
  const tableTotalWidthPx = useMemo(() => computeTableTotalWidth(colWidths), [colWidths]);

  function saveTableColumnWidths(next: TableColumnWidths) {
    try {
      window.localStorage.setItem(COL_WIDTHS_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event('opentimeline-colwidths-change'));
    } catch {
      // Ignore storage failures
    }
  }

  function startColumnResize(event: React.PointerEvent, column: TableColumnKey) {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const initialWidth = colWidths[column];

    const handleMove = (moveEvent: PointerEvent) => {
      const nextWidth = clampColumnWidth(column, initialWidth + (moveEvent.clientX - startX));
      saveTableColumnWidths({
        ...colWidths,
        [column]: nextWidth,
      });
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  }

  function resetColumnWidth(column: TableColumnKey) {
    saveTableColumnWidths({
      ...colWidths,
      [column]: DEFAULT_TABLE_COLUMN_WIDTHS[column],
    });
  }

  const activeZoomLabel =
    dayWidthPx === getDayWidthPx('DAY')
      ? 'Day'
      : dayWidthPx === getDayWidthPx('WEEK')
        ? 'Week'
        : dayWidthPx === getDayWidthPx('MONTH')
          ? 'Month'
          : `${getTickDensityMode(dayWidthPx) === 'DAY' ? 'Day' : getTickDensityMode(dayWidthPx) === 'WEEK' ? 'Week' : 'Month'}`;

  const canEdit = canEditWorkPackages(userRole);

  const refreshProjectData = useCallback(
    async (recordUndo = true) => {
      setSyncError(null);
      const beforeSnapshot = currentStateRef.current;
      try {
        const response = await fetch(`/api/projects/${project.slug}/work-packages`, { cache: 'no-store' });
        if (!response.ok) return;
        const payload = await response.json();
        const nextWps: WorkPackageRowItem[] = payload.workPackages ?? [];
        const nextRels: WorkPackageRelationItem[] = payload.relations ?? [];
        const nextSnapshot = buildTimelineSnapshotPayload(nextWps, nextRels);

        if (
          recordUndo &&
          computeSnapshotFingerprint(beforeSnapshot) !==
            computeSnapshotFingerprint(nextSnapshot)
        ) {
          setUndoStack((prev) => [...prev.slice(-19), beforeSnapshot]);
          setRedoStack([]);
        }

        setWorkPackages(nextWps);
        setRelations(nextRels);
        setSelectedId((curr) =>
          curr && !nextWps.some((w) => w.id === curr) ? null : curr
        );
      } catch {
        setSyncError('Gagal menyegarkan data timeline.');
      }
    },
    [project.slug]
  );

  const handleUndo = useCallback(async () => {
    if (!canEdit || historyBusy || undoStack.length === 0) return;
    const targetSnapshot = undoStack[undoStack.length - 1];
    const currentSnapshot = currentStateRef.current;
    setHistoryBusy('UNDO');
    setSyncError(null);
    setHistoryNotice(null);
    try {
      const response = await fetch(`/api/projects/${project.slug}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          snapshot: targetSnapshot,
          mode: 'UNDO',
          label: 'Undo perubahan terakhir',
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setSyncError(payload.error ?? 'Gagal melakukan Undo.');
        return;
      }
      setUndoStack((prev) => prev.slice(0, -1));
      setRedoStack((prev) => [...prev.slice(-19), currentSnapshot]);
      await refreshProjectData(false);
      setDrawerSyncVersion((prev) => prev + 1);
      setHistoryNotice('Undo berhasil diterapkan.');
    } catch {
      setSyncError('Gagal menjalankan Undo ke server.');
    } finally {
      setHistoryBusy(null);
    }
  }, [canEdit, historyBusy, project.slug, refreshProjectData, undoStack]);

  const handleRedo = useCallback(async () => {
    if (!canEdit || historyBusy || redoStack.length === 0) return;
    const targetSnapshot = redoStack[redoStack.length - 1];
    const currentSnapshot = currentStateRef.current;
    setHistoryBusy('REDO');
    setSyncError(null);
    setHistoryNotice(null);
    try {
      const response = await fetch(`/api/projects/${project.slug}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          snapshot: targetSnapshot,
          mode: 'REDO',
          label: 'Redo perubahan',
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setSyncError(payload.error ?? 'Gagal melakukan Redo.');
        return;
      }
      setRedoStack((prev) => prev.slice(0, -1));
      setUndoStack((prev) => [...prev.slice(-19), currentSnapshot]);
      await refreshProjectData(false);
      setDrawerSyncVersion((prev) => prev + 1);
      setHistoryNotice('Redo berhasil diterapkan.');
    } catch {
      setSyncError('Gagal menjalankan Redo ke server.');
    } finally {
      setHistoryBusy(null);
    }
  }, [canEdit, historyBusy, project.slug, redoStack, refreshProjectData]);

  async function handleQuickBackup() {
    if (!canEdit || historyBusy) return;
    const customLabel = window.prompt(
      'Masukkan label checkpoint backup saat ini:',
      `Checkpoint ${new Date().toLocaleDateString('id-ID')}`
    );
    if (customLabel === null) return;

    setHistoryBusy('BACKUP');
    setSyncError(null);
    setHistoryNotice(null);
    try {
      const response = await fetch(`/api/projects/${project.slug}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: customLabel.trim() || undefined }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setSyncError(payload.error ?? 'Gagal menyimpan backup snapshot.');
        return;
      }
      setHistoryNotice(`Checkpoint "${payload.version.label}" berhasil disimpan.`);
    } catch {
      setSyncError('Gagal menyimpan backup snapshot ke server.');
    } finally {
      setHistoryBusy(null);
    }
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        void handleUndo();
      } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
        event.preventDefault();
        void handleRedo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo]);

  const hasActiveFilter = searchQuery.trim() !== '' || statusFilter !== 'ALL' || assigneeFilter !== 'ALL' || typeFilter !== 'ALL';

  const visibleIds = useMemo(() => {
    if (!hasActiveFilter) return null;
    const query = searchQuery.trim().toLowerCase();
    const matched = new Set<string>();

    for (const wp of workPackages) {
      if (query && !wp.subject.toLowerCase().includes(query)) continue;
      if (statusFilter !== 'ALL' && wp.status !== statusFilter) continue;
      if (assigneeFilter === 'UNASSIGNED' && wp.assigneeId !== null) continue;
      if (assigneeFilter !== 'ALL' && assigneeFilter !== 'UNASSIGNED' && wp.assigneeId !== assigneeFilter) {
        continue;
      }
      if (typeFilter !== 'ALL' && wp.type !== typeFilter) continue;
      matched.add(wp.id);
    }

    return matched;
  }, [hasActiveFilter, workPackages, searchQuery, statusFilter, assigneeFilter, typeFilter]);

  const rows = useMemo(() => flattenWorkPackageTree(workPackages, collapsedIds, visibleIds), [workPackages, collapsedIds, visibleIds]);

  const timelineRange = useMemo(() => computeTimelineRange(workPackages), [workPackages]);

  function toggleCollapse(id: string) {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function handleExpandAll() {
    setCollapsedIds(new Set());
  }

  function handleCollapseAll() {
    const parentIds = new Set<string>();
    for (const wp of workPackages) {
      if (wp.parentId) parentIds.add(wp.parentId);
    }
    setCollapsedIds(parentIds);
  }

  function triggerBlobDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleExportData(format: 'csv' | 'xlsx' | 'xls' | 'json') {
    setSyncError(null);
    try {
      const response = await fetch(`/api/projects/${project.slug}/export?format=${format}`, { cache: 'no-store' });
      if (!response.ok) {
        setSyncError(`Gagal mengekspor data (${format.toUpperCase()}).`);
        return;
      }
      const blob = await response.blob();
      triggerBlobDownload(blob, `${project.slug}-timeline.${format}`);
    } catch {
      setSyncError(`Gagal mengekspor data (${format.toUpperCase()}).`);
    }
  }

  function handleExportSvg() {
    setSyncError(null);
    const { svg } = buildGanttSvgDocument({
      projectName: project.name,
      rows,
      relations,
      rangeStart: timelineRange.rangeStart,
      totalDays: timelineRange.totalDays,
      dayWidthPx,
      visualSettings,
    });
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    triggerBlobDownload(blob, `${project.slug}-gantt.svg`);
  }

  async function handleExportPng() {
    setSyncError(null);
    const { svg, width, height } = buildGanttSvgDocument({
      projectName: project.name,
      rows,
      relations,
      rangeStart: timelineRange.rangeStart,
      totalDays: timelineRange.totalDays,
      dayWidthPx,
      visualSettings,
    });
    const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('SVG render failed'));
        image.src = svgUrl;
      });
      const maxDim = Math.max(width, height);
      const scale = maxDim * 2 <= 8192 ? 2 : maxDim <= 14000 ? 1 : Math.min(1, 14000 / maxDim);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setSyncError('Browser tidak mendukung ekspor PNG Canvas.');
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, width, height);
      const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!pngBlob) {
        setSyncError('Gagal mengonversi timeline menjadi PNG.');
        return;
      }
      triggerBlobDownload(pngBlob, `${project.slug}-gantt.png`);
    } catch {
      setSyncError('Gagal mengekspor gambar PNG.');
    } finally {
      URL.revokeObjectURL(svgUrl);
    }
  }

  function handlePrintPdf() {
    setSyncError(null);
    const { svg } = buildGanttSvgDocument({
      projectName: project.name,
      rows,
      relations,
      rangeStart: timelineRange.rangeStart,
      totalDays: timelineRange.totalDays,
      dayWidthPx,
      visualSettings,
    });
    const printWin = window.open('', '_blank', 'width=1200,height=800');
    if (!printWin) {
      setSyncError('Popup diblokir browser. Izinkan popup untuk mencetak atau menyimpan PDF.');
      return;
    }
    const doc = printWin.document;
    doc.title = `${project.name} - Timeline`;
    const styleEl = doc.createElement('style');
    styleEl.textContent = '@page { size: landscape; margin: 8mm; } body { margin: 0; background: #fff; } svg { width: 100%; height: auto; display: block; }';
    doc.head.appendChild(styleEl);
    const parsedSvg = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const svgEl = doc.importNode(parsedSvg.documentElement, true);
    doc.body.appendChild(svgEl);
    printWin.focus();
    setTimeout(() => {
      printWin.print();
    }, 150);
  }

  function handleScrollLeft() {
    if (syncingScrollRef.current === 'right') {
      syncingScrollRef.current = null;
      return;
    }
    if (leftScrollRef.current && rightScrollRef.current) {
      syncingScrollRef.current = 'left';
      rightScrollRef.current.scrollTop = leftScrollRef.current.scrollTop;
    }
  }

  function handleScrollRight() {
    if (syncingScrollRef.current === 'left') {
      syncingScrollRef.current = null;
      return;
    }
    if (leftScrollRef.current && rightScrollRef.current) {
      syncingScrollRef.current = 'right';
      leftScrollRef.current.scrollTop = rightScrollRef.current.scrollTop;
    }
  }

  function handleJumpToToday() {
    if (!rightScrollRef.current) return;
    const today = toUtcDay(new Date());
    const offsetDays = diffUtcDays(timelineRange.rangeStart, today);
    const targetLeft = Math.max(0, offsetDays * dayWidthPx - 180);
    rightScrollRef.current.scrollTo({ left: targetLeft, behavior: 'smooth' });
  }

  function startSplitResize(event: React.PointerEvent) {
    event.preventDefault();
    const startX = event.clientX;
    const initialWidth = tablePaneWidthPx;
    const containerWidth = splitContainerRef.current?.clientWidth ?? 1200;
    const maxWidth = Math.max(360, containerWidth - 280);
    setResizingSplit(true);

    const handleMove = (moveEvent: PointerEvent) => {
      const next = Math.min(maxWidth, Math.max(280, initialWidth + (moveEvent.clientX - startX)));
      saveTablePaneWidth(next);
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setResizingSplit(false);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  }

  async function handleTableDrop(targetId: string, dropPosition: DropPosition) {
    const sourceId = draggedRowId;
    setDraggedRowId(null);
    setDropTarget(null);
    if (!canEdit || !sourceId || sourceId === targetId) return;

    setSyncError(null);
    try {
      const response = await fetch(`/api/projects/${project.slug}/work-packages/reorder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          draggedId: sourceId,
          targetId,
          dropPosition,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setSyncError(payload.error ?? 'Gagal memindahkan baris.');
        return;
      }
      await refreshProjectData();
    } catch {
      setSyncError('Gagal menyimpan urutan baru ke server.');
    }
  }

  async function handleDuplicateItem(item: WorkPackageRowItem) {
    if (!canEdit) return;
    setSyncError(null);
    try {
      const response = await fetch(`/api/work-packages/${item.id}/duplicate`, {
        method: 'POST',
      });
      const payload = await response.json();
      if (!response.ok) {
        setSyncError(payload.error ?? 'Gagal menduplikasi Work Package.');
        return;
      }
      await refreshProjectData();
      if (payload.id) {
        setSelectedId(payload.id);
      }
    } catch {
      setSyncError('Gagal menduplikasi Work Package.');
    }
  }

  async function handleDeleteItem(item: WorkPackageRowItem) {
    if (!canEdit) return;
    if (!window.confirm(`Hapus "${item.subject}"?`)) return;

    setSyncError(null);
    try {
      const response = await fetch(`/api/work-packages/${item.id}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        const payload = await response.json();
        setSyncError(payload.error ?? 'Gagal menghapus Work Package.');
        return;
      }
      if (selectedId === item.id) {
        setSelectedId(null);
      }
      if (highlightedRelationTargetId === item.id) {
        setHighlightedRelationTargetId(null);
      }
      await refreshProjectData();
    } catch {
      setSyncError('Gagal menghapus Work Package.');
    }
  }

  function handleShowRelations(item: WorkPackageRowItem) {
    setHighlightedRelationTargetId(item.id);
    if (viewMode === 'table') {
      setViewMode('split');
    }
    const targetDate = item.startDate ?? item.dueDate;
    if (targetDate && rightScrollRef.current) {
      const offsetDays = diffUtcDays(timelineRange.rangeStart, toUtcDay(targetDate));
      const targetLeft = Math.max(0, offsetDays * dayWidthPx - 140);
      rightScrollRef.current.scrollTo({ left: targetLeft, behavior: 'smooth' });
    }
  }

  async function handleCommitBarDates(id: string, startDate: string, dueDate: string) {
    setSyncError(null);
    try {
      const response = await fetch(`/api/work-packages/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startDate, dueDate }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setSyncError(payload.error ?? 'Gagal memperbarui jadwal.');
        return;
      }
      await refreshProjectData();
    } catch {
      setSyncError('Gagal menyimpan perubahan jadwal ke server.');
    }
  }

  function startInlineEdit(event: React.MouseEvent, item: WorkPackageRowItem, field: InlineEditField, hasChildren: boolean) {
    event.stopPropagation();
    if (!canEdit || savingRowId === item.id) return;
    if (!isInlineFieldEditable(field, hasChildren)) return;
    inlineClosingRef.current = false;
    setEditingCell({
      id: item.id,
      field,
      draftValue: getInitialInlineValue(item, field),
    });
  }

  function cancelInlineEdit() {
    inlineClosingRef.current = true;
    setEditingCell(null);
  }

  async function commitInlineEdit(item: WorkPackageRowItem, field: InlineEditField, rawValue: string, hasChildren: boolean) {
    inlineClosingRef.current = true;
    setEditingCell(null);
    if (!canEdit) return;

    const patch = buildInlineEditPatch(item, field, rawValue, hasChildren);
    if (!patch) return;

    setSyncError(null);
    setSavingRowId(item.id);
    try {
      const response = await fetch(`/api/work-packages/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const payload = await response.json();
      if (!response.ok) {
        setSyncError(payload.error ?? 'Gagal memperbarui Work Package.');
        return;
      }
      await refreshProjectData();
      if (selectedId === item.id) {
        setDrawerSyncVersion((prev) => prev + 1);
      }
    } catch {
      setSyncError('Gagal menyimpan perubahan ke server.');
    } finally {
      setSavingRowId(null);
    }
  }

  return (
    <div className="flex h-full flex-1 flex-col overflow-hidden">
      {/* Toolbar Header & Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div>
            <h1 className="text-base font-bold text-slate-900">{project.name}</h1>
            {project.description && <p className="max-w-md truncate text-xs text-slate-500">{project.description}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Search */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari Work Package..."
              className="w-44 rounded-md border border-slate-300 py-1.5 pl-8 pr-2.5 text-xs focus:border-[#1A67A3] focus:outline-none"
            />
          </div>

          {/* Filter Status */}
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700">
            <option value="ALL">Semua Status</option>
            {(Object.keys(STATUS_LABELS) as WorkPackageStatusValue[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>

          {/* Filter Assignee */}
          <select value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700">
            <option value="ALL">Semua Assignee</option>
            <option value="UNASSIGNED">Belum Ditugaskan</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>

          {/* Filter Type */}
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700">
            <option value="ALL">Semua Type</option>
            {(Object.keys(TYPE_LABELS) as WorkPackageTypeValue[]).map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]}
              </option>
            ))}
          </select>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
                setAssigneeFilter('ALL');
                setTypeFilter('ALL');
              }}
              className="flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-100"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Secondary Action & Zoom Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2">
        <div className="flex items-center gap-2">
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => {
                  setCreateParentId(null);
                  setCreateOpen(true);
                }}
                className="flex items-center gap-1.5 rounded-md bg-[#1A67A3] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#145282]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create</span>
              </button>

              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-100"
              >
                <FileUp className="h-3.5 w-3.5 text-[#1A67A3]" />
                <span>Import CSV / XLS / XLSX</span>
              </button>

              <div className="flex overflow-hidden rounded-md border border-slate-300 bg-white shadow-sm">
                <button
                  type="button"
                  disabled={undoStack.length === 0 || historyBusy !== null}
                  onClick={() => void handleUndo()}
                  title="Undo (Ctrl+Z)"
                  aria-label="Undo"
                  className="flex items-center gap-1 border-r border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Undo2 className="h-3.5 w-3.5 text-[#1A67A3]" />
                  <span className="hidden sm:inline">Undo</span>
                </button>
                <button
                  type="button"
                  disabled={redoStack.length === 0 || historyBusy !== null}
                  onClick={() => void handleRedo()}
                  title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
                  aria-label="Redo"
                  className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Redo2 className="h-3.5 w-3.5 text-[#1A67A3]" />
                  <span className="hidden sm:inline">Redo</span>
                </button>
              </div>

              <button
                type="button"
                disabled={historyBusy !== null}
                onClick={() => void handleQuickBackup()}
                className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-100 disabled:opacity-50"
                title="Simpan checkpoint backup kondisi saat ini"
              >
                <BookmarkPlus className="h-3.5 w-3.5 text-[#1A67A3]" />
                <span className="hidden md:inline">Backup</span>
              </button>
            </>
          )}

          <Link
            href={`/projects/${project.slug}/history`}
            className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-100"
            title="Lihat Latest Activity & Daftar Backup"
          >
            <History className="h-3.5 w-3.5 text-[#1A67A3]" />
            <span className="hidden lg:inline">Activity</span>
          </Link>

          <button
            type="button"
            onClick={() => setNotionOpen(true)}
            className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-100"
            title="Hubungkan & sinkronkan dengan Database Notion"
          >
            <Database className="h-3.5 w-3.5 text-[#1A67A3]" />
            <span>Notion</span>
          </button>

          {/* Dropdown Export Multi-Format */}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button type="button" className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-100">
                <Download className="h-3.5 w-3.5 text-[#1A67A3]" />
                <span>Export</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>
            </DropdownMenu.Trigger>

            <DropdownMenu.Portal>
              <DropdownMenu.Content align="start" sideOffset={6} className="z-50 w-60 rounded-lg border border-slate-200 bg-white p-1.5 text-xs shadow-xl">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Data &amp; Spreadsheet</div>
                <DropdownMenu.Item onSelect={() => void handleExportData('xlsx')} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 font-medium text-slate-700 outline-none hover:bg-slate-100">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Excel Modern (.xlsx)</span>
                </DropdownMenu.Item>
                <DropdownMenu.Item onSelect={() => void handleExportData('xls')} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 font-medium text-slate-700 outline-none hover:bg-slate-100">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-teal-600" />
                  <span>Excel Legacy / OpenProject (.xls)</span>
                </DropdownMenu.Item>
                <DropdownMenu.Item onSelect={() => void handleExportData('csv')} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 font-medium text-slate-700 outline-none hover:bg-slate-100">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-sky-600" />
                  <span>CSV (.csv)</span>
                </DropdownMenu.Item>
                <DropdownMenu.Item onSelect={() => void handleExportData('json')} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 font-medium text-slate-700 outline-none hover:bg-slate-100">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-amber-600" />
                  <span>JSON (.json)</span>
                </DropdownMenu.Item>

                <DropdownMenu.Separator className="my-1.5 h-px bg-slate-100" />

                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Visual Gantt Chart</div>
                <DropdownMenu.Item onSelect={() => void handleExportPng()} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 font-medium text-slate-700 outline-none hover:bg-slate-100">
                  <FileImage className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Gambar PNG (.png)</span>
                </DropdownMenu.Item>
                <DropdownMenu.Item onSelect={handleExportSvg} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 font-medium text-slate-700 outline-none hover:bg-slate-100">
                  <FileImage className="h-3.5 w-3.5 text-violet-600" />
                  <span>Vektor SVG (.svg)</span>
                </DropdownMenu.Item>
                <DropdownMenu.Item onSelect={handlePrintPdf} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 font-medium text-slate-700 outline-none hover:bg-slate-100">
                  <Printer className="h-3.5 w-3.5 text-slate-600" />
                  <span>Cetak / Simpan PDF</span>
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>

          <button type="button" onClick={handleExpandAll} className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100">
            Expand All
          </button>
          <button type="button" onClick={handleCollapseAll} className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100">
            Collapse All
          </button>

          {/* Legenda Palet Tipe Kegiatan */}
          <div className="hidden items-center gap-2.5 pl-2 text-[11px] text-slate-500 xl:flex">
            {(['PHASE', 'TASK', 'MILESTONE', 'BUG'] as WorkPackageTypeValue[]).map((wpType) => (
              <span key={wpType} className="flex items-center gap-1">
                <span className={cn('inline-block h-2.5 w-2.5', wpType === 'MILESTONE' ? 'rotate-45 rounded-[1px]' : 'rounded-full', COLOR_SWATCHES[activePalette[wpType]].dotClass)} />
                <span>{TYPE_LABELS[wpType]}</span>
              </span>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* View Mode Toggle */}
          <div className="flex overflow-hidden rounded-md border border-slate-300 bg-white text-xs">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={cn('flex items-center gap-1 px-2.5 py-1 font-medium', viewMode === 'table' ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-50')}
              title="Table Only"
            >
              <Table2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Table</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={cn('flex items-center gap-1 border-x border-slate-200 px-2.5 py-1 font-medium', viewMode === 'split' ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-50')}
              title="Split View (Table + Gantt)"
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Split</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('gantt')}
              className={cn('flex items-center gap-1 px-2.5 py-1 font-medium', viewMode === 'gantt' ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-50')}
              title="Gantt Only"
            >
              <Calendar className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Gantt</span>
            </button>
          </div>

          {viewMode !== 'table' && (
            <>
              {/* Dropdown Tampilan (Gabungan Aksen Warna & Ketebalan Garis) */}
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button type="button" className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[#1A67A3]" />
                    <span>Tampilan</span>
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                  </button>
                </DropdownMenu.Trigger>

                <DropdownMenu.Portal>
                  <DropdownMenu.Content align="end" sideOffset={6} className="z-50 w-72 rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-xl">
                    <div className="mb-3">
                      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Kontras Aksen Warna</div>
                      <div className="grid grid-cols-3 gap-1 rounded-md border border-slate-200 bg-slate-50 p-1">
                        {(['soft', 'default', 'bold'] as GanttAccentContrast[]).map((level) => (
                          <button
                            key={level}
                            type="button"
                            onClick={() => updateVisualSettings({ contrast: level })}
                            className={cn('rounded px-2 py-1 font-medium transition', visualSettings.contrast === level ? 'bg-[#1A67A3] text-white shadow-sm' : 'text-slate-600 hover:bg-white')}
                          >
                            {CONTRAST_LABELS[level]}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="mb-3">
                      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Ketebalan Garis &amp; Bar</div>
                      <div className="grid grid-cols-3 gap-1 rounded-md border border-slate-200 bg-slate-50 p-1">
                        {(['thin', 'normal', 'thick'] as GanttLineThickness[]).map((size) => (
                          <button
                            key={size}
                            type="button"
                            onClick={() => updateVisualSettings({ thickness: size })}
                            className={cn('rounded px-2 py-1 font-medium transition', visualSettings.thickness === size ? 'bg-[#1A67A3] text-white shadow-sm' : 'text-slate-600 hover:bg-white')}
                          >
                            {THICKNESS_LABELS[size]}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="mb-3">
                      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Posisi Label Bar</div>
                      <div className="grid grid-cols-2 gap-1 rounded-md border border-slate-200 bg-slate-50 p-1">
                        {(['inside', 'outside'] as GanttLabelPosition[]).map((pos) => (
                          <button
                            key={pos}
                            type="button"
                            onClick={() => updateVisualSettings({ labelPosition: pos })}
                            className={cn('rounded px-2 py-1 font-medium transition', (visualSettings.labelPosition ?? 'inside') === pos ? 'bg-[#1A67A3] text-white shadow-sm' : 'text-slate-600 hover:bg-white')}
                          >
                            {LABEL_POSITION_LABELS[pos]}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="border-t border-slate-100 pt-2.5">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Palet Warna Tipe</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateVisualSettings({
                              typePalette: DEFAULT_TYPE_PALETTE,
                            })
                          }
                          className="text-[11px] font-medium text-[#1A67A3] hover:underline"
                        >
                          Reset
                        </button>
                      </div>

                      <div className="space-y-2">
                        {(['PHASE', 'TASK', 'MILESTONE', 'BUG'] as WorkPackageTypeValue[]).map((wpType) => (
                          <div key={wpType} className="flex items-center justify-between gap-2">
                            <span className="truncate text-[11px] font-medium text-slate-700">{TYPE_LABELS[wpType]}</span>
                            <div className="flex items-center gap-1">
                              {SWATCH_KEYS.map((swatchKey) => {
                                const swatch = COLOR_SWATCHES[swatchKey];
                                const isActive = activePalette[wpType] === swatchKey;
                                return (
                                  <button
                                    key={swatchKey}
                                    type="button"
                                    onClick={() => updateTypeColor(wpType, swatchKey)}
                                    title={`${TYPE_LABELS[wpType]}: ${swatch.label}`}
                                    aria-label={`${TYPE_LABELS[wpType]} ${swatch.label}`}
                                    className={cn('h-4 w-4 rounded-full transition', swatch.dotClass, isActive ? 'ring-2 ring-slate-900 ring-offset-1 scale-110' : 'opacity-75 hover:opacity-100')}
                                  />
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>

              <button type="button" onClick={handleJumpToToday} className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100">
                Today
              </button>

              <div className="flex items-center overflow-hidden rounded-md border border-slate-300 bg-white text-xs">
                <button type="button" onClick={() => setDayWidthPx((prev) => stepZoomOut(prev))} className="border-r border-slate-200 px-2 py-1 text-slate-600 transition hover:bg-slate-50" title="Zoom Out Timeline" aria-label="Zoom Out">
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>

                <DropdownMenu.Root>
                  <DropdownMenu.Trigger asChild>
                    <button type="button" className="flex items-center gap-1.5 px-2.5 py-1 font-medium text-slate-700 transition hover:bg-slate-50" title="Pilih skala zoom (Day, Week, Month)">
                      <span>Zoom: {activeZoomLabel}</span>
                      <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                    </button>
                  </DropdownMenu.Trigger>

                  <DropdownMenu.Portal>
                    <DropdownMenu.Content align="end" sideOffset={6} className="z-50 w-48 rounded-lg border border-slate-200 bg-white p-1.5 text-xs shadow-xl">
                      <div className="mb-1 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Skala Tampilan</div>
                      <div className="space-y-0.5">
                        {(['DAY', 'WEEK', 'MONTH'] as GanttZoomLevel[]).map((level) => {
                          const presetWidth = getDayWidthPx(level);
                          const isActive = dayWidthPx === presetWidth;
                          return (
                            <DropdownMenu.Item
                              key={level}
                              onSelect={() => setDayWidthPx(presetWidth)}
                              className={cn('flex cursor-pointer items-center justify-between rounded px-2 py-1.5 font-medium outline-none transition', isActive ? 'bg-[#1A67A3] text-white' : 'text-slate-700 hover:bg-slate-100')}
                            >
                              <span>{level === 'DAY' ? 'Day (Harian)' : level === 'WEEK' ? 'Week (Mingguan)' : 'Month (Bulanan)'}</span>
                              {/* <span
                                  className={cn(
                                    "font-mono text-[10px]",
                                    isActive ? "text-sky-100" : "text-slate-400"
                                  )}
                                >
                                  {presetWidth}px
                                </span> */}
                            </DropdownMenu.Item>
                          );
                        })}
                      </div>
                    </DropdownMenu.Content>
                  </DropdownMenu.Portal>
                </DropdownMenu.Root>

                <button type="button" onClick={() => setDayWidthPx((prev) => stepZoomIn(prev))} className="border-l border-slate-200 px-2 py-1 text-slate-600 transition hover:bg-slate-50" title="Zoom In Timeline" aria-label="Zoom In">
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {highlightedRelationTargetId && (
        <div className="flex items-center justify-between border-b border-orange-200 bg-orange-50 px-4 py-1.5 text-xs text-orange-900">
          <div className="flex items-center gap-2">
            <GitBranch className="h-3.5 w-3.5 text-orange-600" />
            <span>
              Menampilkan relasi untuk: <strong>{workPackages.find((w) => w.id === highlightedRelationTargetId)?.subject ?? 'Work Package'}</strong> (
              {relations.filter((r) => r.predecessorId === highlightedRelationTargetId || r.successorId === highlightedRelationTargetId).length} relasi terhubung)
            </span>
          </div>
          <button type="button" onClick={() => setHighlightedRelationTargetId(null)} className="flex items-center gap-1 rounded border border-orange-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-orange-800 hover:bg-orange-100">
            <X className="h-3 w-3" />
            <span>Tampilkan Semua</span>
          </button>
        </div>
      )}

      {syncError && <div className="border-b border-rose-200 bg-rose-50 px-4 py-1.5 text-xs text-rose-700">{syncError}</div>}

      {historyNotice && (
        <div className="flex items-center justify-between border-b border-emerald-200 bg-emerald-50 px-4 py-1.5 text-xs text-emerald-800">
          <span>{historyNotice}</span>
          <button
            type="button"
            onClick={() => setHistoryNotice(null)}
            className="rounded p-0.5 text-emerald-700 hover:bg-emerald-100"
            aria-label="Tutup notifikasi"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Split-View Body + Optional Right Detail Drawer */}
      <div className="flex flex-1 overflow-hidden">
        <div ref={splitContainerRef} className="flex flex-1 overflow-hidden">
          {rows.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center bg-white p-8 text-center">
              <p className="text-sm font-medium text-slate-700">{hasActiveFilter ? 'Tidak ada Work Package yang cocok dengan filter.' : 'Proyek ini belum memiliki Work Package.'}</p>
              {canEdit && !hasActiveFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setCreateParentId(null);
                    setCreateOpen(true);
                  }}
                  className="mt-3 flex items-center gap-1.5 rounded-md bg-[#1A67A3] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#145282]"
                >
                  <FolderPlus className="h-4 w-4" />
                  <span>Buat Work Package Pertama</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Left Pane: Hierarchical Tree Table */}
              {viewMode !== 'gantt' && (
                <div ref={leftScrollRef} onScroll={handleScrollLeft} style={viewMode === 'split' ? { width: tablePaneWidthPx } : undefined} className={cn('overflow-auto bg-white', viewMode === 'split' ? 'shrink-0' : 'flex-1')}>
                  <div style={{ minWidth: tableTotalWidthPx }}>
                    {/* Sticky Table Header with Resizable Columns */}
                    <div
                      style={{
                        height: HEADER_HEIGHT,
                        gridTemplateColumns: tableGridTemplate,
                      }}
                      className="sticky top-0 z-40 grid items-center border-b border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 shadow-[0_1px_0_0_#e2e8f0]"
                    >
                      {(
                        [
                          { key: 'subject', label: 'Subject', align: 'left' },
                          { key: 'status', label: 'Status', align: 'left' },
                          { key: 'assignee', label: 'Assignee', align: 'left' },
                          { key: 'start', label: 'Start', align: 'left' },
                          { key: 'due', label: 'Due', align: 'left' },
                          { key: 'progress', label: '%', align: 'right' },
                        ] as const
                      ).map((col) => (
                        <div key={col.key} className={cn('relative flex h-full items-center select-none border-r border-slate-200/70 px-2 last:border-r-0', col.align === 'right' && 'justify-end')}>
                          <span className="truncate">{col.label}</span>
                          <div
                            role="separator"
                            aria-orientation="vertical"
                            onPointerDown={(e) => startColumnResize(e, col.key)}
                            onDoubleClick={() => resetColumnWidth(col.key)}
                            title={`Geser untuk atur lebar kolom ${col.label} (klik 2x untuk reset)`}
                            className="absolute bottom-0 right-0 top-0 z-10 w-2 cursor-col-resize transition hover:bg-[#1A67A3]/30"
                          />
                        </div>
                      ))}
                    </div>

                    {/* Rows */}
                    <div className="relative z-0">
                      {rows.map((row) => {
                        const { item, depth, hasChildren, isExpanded } = row;
                        const isSelected = selectedId === item.id;
                        const isDropTarget = dropTarget?.id === item.id;
                        const isRowEditing = editingCell?.id === item.id;
                        const activeEdit = isRowEditing ? editingCell : null;
                        const activeField = activeEdit ? activeEdit.field : null;
                        const draftValue = activeEdit ? activeEdit.draftValue : '';
                        const isSavingRow = savingRowId === item.id;
                        return (
                          <div
                            key={item.id}
                            style={{
                              height: ROW_HEIGHT,
                              gridTemplateColumns: tableGridTemplate,
                            }}
                            draggable={canEdit && !isRowEditing}
                            onDragStart={(e) => {
                              if (!canEdit || isRowEditing) return;
                              setDraggedRowId(item.id);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', item.id);
                            }}
                            onDragOver={(e) => {
                              if (!canEdit || !draggedRowId || draggedRowId === item.id) {
                                return;
                              }
                              e.preventDefault();
                              const rect = e.currentTarget.getBoundingClientRect();
                              const relY = e.clientY - rect.top;
                              const position: DropPosition = relY < rect.height * 0.28 ? 'before' : relY > rect.height * 0.72 ? 'after' : 'inside';
                              setDropTarget({ id: item.id, position });
                            }}
                            onDragLeave={() => {
                              if (dropTarget?.id === item.id) {
                                setDropTarget(null);
                              }
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              const pos = dropTarget?.position ?? 'after';
                              void handleTableDrop(item.id, pos);
                            }}
                            onDragEnd={() => {
                              setDraggedRowId(null);
                              setDropTarget(null);
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setContextMenu({
                                item,
                                x: e.clientX,
                                y: e.clientY,
                              });
                            }}
                            onClick={() => {
                              if (!canEdit) {
                                setSelectedId(item.id);
                              }
                            }}
                            className={cn(
                              'group relative grid items-center border-b border-slate-100 px-2 text-xs transition hover:bg-sky-50/60',
                              !canEdit && 'cursor-pointer',
                              isSelected && 'bg-sky-50',
                              isSavingRow && 'opacity-60',
                              (item.type === 'PHASE' || hasChildren) && 'bg-slate-50/60 font-semibold',
                              draggedRowId === item.id && 'opacity-40',
                              isDropTarget && dropTarget?.position === 'before' && 'border-t-2 border-t-[#1A67A3]',
                              isDropTarget && dropTarget?.position === 'after' && 'border-b-2 border-b-[#1A67A3]',
                              isDropTarget && dropTarget?.position === 'inside' && 'bg-sky-100/80 ring-2 ring-inset ring-[#1A67A3]',
                            )}
                          >
                            {/* Subject + Drag Grip + Indent + Chevron + Type + Detail */}
                            <div style={{ paddingLeft: `${depth * 18 + 2}px` }} className="flex min-w-0 items-center gap-1 pr-2">
                              {canEdit && <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-slate-300 opacity-0 transition group-hover:opacity-100 active:cursor-grabbing" />}

                              {hasChildren ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleCollapse(item.id);
                                  }}
                                  className="rounded p-0.5 text-slate-500 hover:bg-slate-200"
                                  aria-label="Toggle children"
                                >
                                  {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                </button>
                              ) : (
                                <span className="w-4 shrink-0" />
                              )}

                              {activeField === 'type' ? (
                                <select
                                  autoFocus
                                  value={draftValue}
                                  onMouseDown={(e) => e.stopPropagation()}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => void commitInlineEdit(item, 'type', e.target.value, hasChildren)}
                                  onBlur={() => {
                                    if (!inlineClosingRef.current) cancelInlineEdit();
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') {
                                      e.preventDefault();
                                      cancelInlineEdit();
                                    }
                                  }}
                                  className="h-6 shrink-0 rounded border border-[#1A67A3] bg-white px-1 text-[10px] font-semibold text-slate-800 focus:outline-none"
                                >
                                  {(Object.keys(TYPE_LABELS) as WorkPackageTypeValue[]).map((t) => (
                                    <option key={t} value={t}>
                                      {TYPE_LABELS[t]}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={(e) => startInlineEdit(e, item, 'type', hasChildren)}
                                  title={canEdit ? 'Klik untuk ubah tipe' : TYPE_LABELS[item.type]}
                                  className={cn(
                                    'shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase transition',
                                    COLOR_SWATCHES[activePalette[item.type]].badgeClass,
                                    canEdit && 'cursor-pointer hover:ring-1 hover:ring-slate-400',
                                  )}
                                >
                                  {TYPE_SHORT_BADGES[item.type]}
                                </button>
                              )}

                              {activeField === 'subject' ? (
                                <input
                                  autoFocus
                                  type="text"
                                  value={draftValue}
                                  onMouseDown={(e) => e.stopPropagation()}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => {
                                    const next = e.target.value;
                                    setEditingCell((prev) => (prev ? { ...prev, draftValue: next } : null));
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void commitInlineEdit(item, 'subject', draftValue, hasChildren);
                                    } else if (e.key === 'Escape') {
                                      e.preventDefault();
                                      cancelInlineEdit();
                                    }
                                  }}
                                  onBlur={() => {
                                    if (inlineClosingRef.current) return;
                                    void commitInlineEdit(item, 'subject', draftValue, hasChildren);
                                  }}
                                  className="min-w-0 flex-1 rounded border border-[#1A67A3] bg-white px-1.5 py-0.5 text-xs font-normal text-slate-900 focus:outline-none"
                                />
                              ) : (
                                <span
                                  onClick={(e) => (canEdit ? startInlineEdit(e, item, 'subject', hasChildren) : undefined)}
                                  title={canEdit ? 'Klik untuk edit nama kegiatan' : item.subject}
                                  className={cn('min-w-0 flex-1 truncate text-slate-800', canEdit && 'cursor-text rounded px-1 py-0.5 hover:bg-white hover:ring-1 hover:ring-slate-200')}
                                >
                                  {item.subject}
                                </span>
                              )}

                              {(item._count?.comments ?? 0) > 0 && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedId(item.id);
                                  }}
                                  className="flex shrink-0 items-center gap-0.5 text-[10px] text-slate-400 hover:text-[#1A67A3]"
                                  title={`${item._count?.comments} komentar — klik untuk buka detail`}
                                >
                                  <MessageSquare className="h-3 w-3" />
                                  {item._count?.comments}
                                </button>
                              )}

                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCreateParentId(item.id);
                                    setCreateOpen(true);
                                  }}
                                  title="Tambah Sub-task di bawah item ini"
                                  className="hidden shrink-0 rounded p-0.5 text-slate-400 hover:bg-sky-100 hover:text-[#1A67A3] group-hover:inline-flex"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedId(isSelected ? null : item.id);
                                }}
                                title={isSelected ? 'Tutup Panel Detail' : 'Buka Panel Detail'}
                                aria-label="Buka Panel Detail"
                                className={cn('shrink-0 rounded p-0.5 transition', isSelected ? 'bg-sky-100 text-[#1A67A3]' : 'hidden text-slate-400 hover:bg-sky-100 hover:text-[#1A67A3] group-hover:inline-flex')}
                              >
                                <PanelRightOpen className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            {/* Status */}
                            <div className="px-1">
                              {activeField === 'status' ? (
                                <select
                                  autoFocus
                                  value={draftValue}
                                  onMouseDown={(e) => e.stopPropagation()}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => void commitInlineEdit(item, 'status', e.target.value, hasChildren)}
                                  onBlur={() => {
                                    if (!inlineClosingRef.current) cancelInlineEdit();
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') {
                                      e.preventDefault();
                                      cancelInlineEdit();
                                    }
                                  }}
                                  className="h-6 w-full rounded border border-[#1A67A3] bg-white px-1 text-[10px] font-medium text-slate-800 focus:outline-none"
                                >
                                  {(Object.keys(STATUS_LABELS) as WorkPackageStatusValue[]).map((s) => (
                                    <option key={s} value={s}>
                                      {STATUS_LABELS[s]}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={(e) => startInlineEdit(e, item, 'status', hasChildren)}
                                  title={canEdit ? 'Klik untuk ubah status' : STATUS_LABELS[item.status]}
                                  className={cn(
                                    'inline-block max-w-full truncate rounded border px-1.5 py-0.5 text-[10px] font-medium transition',
                                    STATUS_BADGE_CLASSES[item.status],
                                    canEdit && 'cursor-pointer hover:ring-1 hover:ring-slate-400',
                                  )}
                                >
                                  {STATUS_LABELS[item.status]}
                                </button>
                              )}
                            </div>

                            {/* Assignee */}
                            <div className="px-1">
                              {activeField === 'assignee' ? (
                                <select
                                  autoFocus
                                  value={draftValue}
                                  onMouseDown={(e) => e.stopPropagation()}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => void commitInlineEdit(item, 'assignee', e.target.value, hasChildren)}
                                  onBlur={() => {
                                    if (!inlineClosingRef.current) cancelInlineEdit();
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') {
                                      e.preventDefault();
                                      cancelInlineEdit();
                                    }
                                  }}
                                  className="h-6 w-full rounded border border-[#1A67A3] bg-white px-1 text-[11px] text-slate-800 focus:outline-none"
                                >
                                  <option value="">— Unassigned —</option>
                                  {users.map((u) => (
                                    <option key={u.id} value={u.id}>
                                      {u.name}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={(e) => startInlineEdit(e, item, 'assignee', hasChildren)}
                                  title={canEdit ? 'Klik untuk ubah assignee' : undefined}
                                  className={cn('block w-full truncate rounded px-1 py-0.5 text-left text-[11px] text-slate-600 transition', canEdit && 'cursor-pointer hover:bg-white hover:ring-1 hover:ring-slate-200')}
                                >
                                  {item.assignee?.name ?? <span className="text-slate-300">—</span>}
                                </button>
                              )}
                            </div>

                            {/* Start Date */}
                            <div className="px-1">
                              {activeField === 'startDate' ? (
                                <input
                                  autoFocus
                                  type="date"
                                  value={draftValue}
                                  onMouseDown={(e) => e.stopPropagation()}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => {
                                    const next = e.target.value;
                                    setEditingCell((prev) => (prev ? { ...prev, draftValue: next } : null));
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void commitInlineEdit(item, 'startDate', draftValue, hasChildren);
                                    } else if (e.key === 'Escape') {
                                      e.preventDefault();
                                      cancelInlineEdit();
                                    }
                                  }}
                                  onBlur={() => {
                                    if (inlineClosingRef.current) return;
                                    void commitInlineEdit(item, 'startDate', draftValue, hasChildren);
                                  }}
                                  className="h-6 w-full rounded border border-[#1A67A3] bg-white px-1 font-mono text-[10px] text-slate-900 focus:outline-none"
                                />
                              ) : (
                                <button
                                  type="button"
                                  disabled={!canEdit || hasChildren}
                                  onClick={(e) => startInlineEdit(e, item, 'startDate', hasChildren)}
                                  title={hasChildren ? 'Auto roll-up dari sub-task' : canEdit ? 'Klik untuk ubah tanggal mulai' : undefined}
                                  className={cn(
                                    'block w-full rounded px-1 py-0.5 text-left font-mono text-[10px] text-slate-500 transition',
                                    canEdit && !hasChildren && 'cursor-pointer hover:bg-white hover:text-slate-800 hover:ring-1 hover:ring-slate-200',
                                  )}
                                >
                                  {item.startDate ? formatUtcDateString(new Date(item.startDate)) : '—'}
                                </button>
                              )}
                            </div>

                            {/* Due Date */}
                            <div className="px-1">
                              {activeField === 'dueDate' ? (
                                <input
                                  autoFocus
                                  type="date"
                                  value={draftValue}
                                  onMouseDown={(e) => e.stopPropagation()}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => {
                                    const next = e.target.value;
                                    setEditingCell((prev) => (prev ? { ...prev, draftValue: next } : null));
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void commitInlineEdit(item, 'dueDate', draftValue, hasChildren);
                                    } else if (e.key === 'Escape') {
                                      e.preventDefault();
                                      cancelInlineEdit();
                                    }
                                  }}
                                  onBlur={() => {
                                    if (inlineClosingRef.current) return;
                                    void commitInlineEdit(item, 'dueDate', draftValue, hasChildren);
                                  }}
                                  className="h-6 w-full rounded border border-[#1A67A3] bg-white px-1 font-mono text-[10px] text-slate-900 focus:outline-none"
                                />
                              ) : (
                                <button
                                  type="button"
                                  disabled={!canEdit || hasChildren}
                                  onClick={(e) => startInlineEdit(e, item, 'dueDate', hasChildren)}
                                  title={hasChildren ? 'Auto roll-up dari sub-task' : canEdit ? 'Klik untuk ubah tanggal selesai' : undefined}
                                  className={cn(
                                    'block w-full rounded px-1 py-0.5 text-left font-mono text-[10px] text-slate-500 transition',
                                    canEdit && !hasChildren && 'cursor-pointer hover:bg-white hover:text-slate-800 hover:ring-1 hover:ring-slate-200',
                                  )}
                                >
                                  {item.dueDate ? formatUtcDateString(new Date(item.dueDate)) : '—'}
                                </button>
                              )}
                            </div>

                            {/* % Done */}
                            <div className="px-1 text-right">
                              {activeField === 'progress' ? (
                                <input
                                  autoFocus
                                  type="number"
                                  min={0}
                                  max={100}
                                  step={5}
                                  value={draftValue}
                                  onMouseDown={(e) => e.stopPropagation()}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => {
                                    const next = e.target.value;
                                    setEditingCell((prev) => (prev ? { ...prev, draftValue: next } : null));
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void commitInlineEdit(item, 'progress', draftValue, hasChildren);
                                    } else if (e.key === 'Escape') {
                                      e.preventDefault();
                                      cancelInlineEdit();
                                    }
                                  }}
                                  onBlur={() => {
                                    if (inlineClosingRef.current) return;
                                    void commitInlineEdit(item, 'progress', draftValue, hasChildren);
                                  }}
                                  className="h-6 w-full rounded border border-[#1A67A3] bg-white px-1 text-right font-mono text-[11px] font-medium text-slate-900 focus:outline-none"
                                />
                              ) : (
                                <button
                                  type="button"
                                  disabled={!canEdit || hasChildren}
                                  onClick={(e) => startInlineEdit(e, item, 'progress', hasChildren)}
                                  title={hasChildren ? 'Auto roll-up dari sub-task' : canEdit ? 'Klik untuk ubah progres (%)' : undefined}
                                  className={cn(
                                    'inline-block w-full rounded px-1 py-0.5 text-right font-mono text-[11px] font-medium text-slate-700 transition',
                                    canEdit && !hasChildren && 'cursor-pointer hover:bg-white hover:ring-1 hover:ring-slate-200',
                                  )}
                                >
                                  {item.progress}%
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Resizable Split Divider */}
              {viewMode === 'split' && (
                <div
                  onPointerDown={startSplitResize}
                  role="separator"
                  aria-orientation="vertical"
                  title="Geser untuk mengatur lebar Tabel & Timeline"
                  className={cn('group relative z-30 flex w-2 shrink-0 cursor-col-resize items-center justify-center border-x border-slate-200 bg-slate-100 transition hover:bg-sky-100', resizingSplit && 'bg-sky-200')}
                >
                  <div className="h-8 w-0.5 rounded-full bg-slate-400 group-hover:bg-[#1A67A3]" />
                </div>
              )}

              {/* Right Pane: Interactive Gantt Chart */}
              {viewMode !== 'table' && (
                <GanttTimelinePane
                  rows={rows}
                  relations={relations}
                  rangeStart={timelineRange.rangeStart}
                  totalDays={timelineRange.totalDays}
                  dayWidthPx={dayWidthPx}
                  rowHeight={ROW_HEIGHT}
                  headerHeight={HEADER_HEIGHT}
                  canEdit={canEdit}
                  selectedId={selectedId}
                  highlightedRelationTargetId={highlightedRelationTargetId}
                  visualSettings={visualSettings}
                  onSelect={setSelectedId}
                  onCommitDates={handleCommitBarDates}
                  scrollRef={rightScrollRef}
                  onScroll={handleScrollRight}
                />
              )}
            </>
          )}
        </div>

        {/* Split-Screen Detail Drawer */}
        {selectedId && (
          <WorkPackageDrawer
            key={`${selectedId}-${drawerSyncVersion}`}
            workPackageId={selectedId}
            userRole={userRole}
            allWorkPackages={workPackages}
            users={users}
            onClose={() => setSelectedId(null)}
            onRefreshProject={() => refreshProjectData(true)}
          />
        )}
      </div>

      {/* Context Menu Klik Kanan Baris Tabel */}
      {contextMenu && (
        <RowContextMenu
          item={contextMenu.item}
          x={contextMenu.x}
          y={contextMenu.y}
          canEdit={canEdit}
          onClose={() => setContextMenu(null)}
          onOpenDetail={(item) => setSelectedId(item.id)}
          onCreateChild={(item) => {
            setCreateParentId(item.id);
            setCreateOpen(true);
          }}
          onDuplicate={(item) => {
            void handleDuplicateItem(item);
          }}
          onShowRelations={handleShowRelations}
          onDelete={(item) => {
            void handleDeleteItem(item);
          }}
        />
      )}

      {/* Create Work Package Modal */}
      <CreateWorkPackageDialog
        key={`${createOpen}-${createParentId ?? 'root'}`}
        open={createOpen}
        onOpenChange={setCreateOpen}
        projectSlug={project.slug}
        defaultParentId={createParentId}
        workPackages={workPackages}
        users={users}
        onCreated={() => refreshProjectData(true)}
      />

      {/* Import Work Packages Modal */}
      <ImportWorkPackagesDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        projectSlug={project.slug}
        onImported={() => refreshProjectData(true)}
      />

      {/* Notion Database Integration Modal */}
      <NotionSyncDialog
        open={notionOpen}
        onOpenChange={setNotionOpen}
        projectSlug={project.slug}
        canEdit={canEdit}
        onSynced={() => refreshProjectData(true)}
      />
    </div>
  );
}
