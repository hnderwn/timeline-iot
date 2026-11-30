import { addUtcDays, diffUtcDays, toUtcDay } from "@/lib/scheduler/date-utils";

export type GanttZoomLevel = "DAY" | "WEEK" | "MONTH";

export interface TreeSortableItem {
  id: string;
  parentId: string | null;
  position: number;
  startDate: Date | string | null;
  dueDate: Date | string | null;
}

export interface FlattenedTreeRow<T extends TreeSortableItem> {
  item: T;
  depth: number;
  hasChildren: boolean;
  isExpanded: boolean;
}

/**
 * @description Meratakan daftar Work Package menjadi baris hierarkis sesuai urutan posisi dan status expand/collapse
 * @param {T[]} items - Daftar seluruh Work Package proyek
 * @param {Set<string>} collapsedIds - Himpunan ID parent yang sedang di-collapse
 * @param {Set<string> | null} visibleIds - Opsional: filter ID yang cocok (beserta leluhurnya)
 * @returns {FlattenedTreeRow<T>[]} Daftar baris siap render pada Split-View Gantt
 */
export function flattenWorkPackageTree<T extends TreeSortableItem>(
  items: T[],
  collapsedIds: Set<string>,
  visibleIds: Set<string> | null = null
): FlattenedTreeRow<T>[] {
  const byId = new Map<string, T>();
  const childrenMap = new Map<string, T[]>();

  for (const item of items) {
    byId.set(item.id, item);
  }

  // Jika filter aktif, ikut sertakan seluruh ancestor dari item yang lolos filter agar struktur tree tetap utuh
  let allowedIds: Set<string> | null = null;
  if (visibleIds) {
    allowedIds = new Set<string>();
    for (const id of visibleIds) {
      let cursor: string | null = id;
      const visited = new Set<string>();
      while (cursor && !visited.has(cursor)) {
        visited.add(cursor);
        allowedIds.add(cursor);
        cursor = byId.get(cursor)?.parentId ?? null;
      }
    }
  }

  const roots: T[] = [];
  for (const item of items) {
    if (allowedIds && !allowedIds.has(item.id)) continue;
    if (item.parentId && byId.has(item.parentId) && (!allowedIds || allowedIds.has(item.parentId))) {
      const list = childrenMap.get(item.parentId) ?? [];
      list.push(item);
      childrenMap.set(item.parentId, list);
    } else {
      roots.push(item);
    }
  }

  const sortByPosition = (a: T, b: T) => a.position - b.position;
  roots.sort(sortByPosition);
  for (const list of childrenMap.values()) {
    list.sort(sortByPosition);
  }

  const rows: FlattenedTreeRow<T>[] = [];
  const visited = new Set<string>();

  const visit = (node: T, depth: number) => {
    if (visited.has(node.id)) return;
    visited.add(node.id);

    const children = childrenMap.get(node.id) ?? [];
    const hasChildren = children.length > 0;
    const isExpanded = !collapsedIds.has(node.id);

    rows.push({
      item: node,
      depth,
      hasChildren,
      isExpanded,
    });

    if (hasChildren && isExpanded) {
      for (const child of children) {
        visit(child, depth + 1);
      }
    }
  };

  for (const root of roots) {
    visit(root, 0);
  }

  return rows;
}

export const GANTT_ZOOM_STEPS = [4, 6, 8, 12, 16, 20, 28, 38, 48, 60] as const;

/**
 * @description Menentukan jumlah piksel per hari berdasarkan mode zoom preset Gantt Chart
 * @param {GanttZoomLevel} zoom - Mode zoom (DAY, WEEK, MONTH)
 * @returns {number} Lebar satu hari dalam piksel
 */
export function getDayWidthPx(zoom: GanttZoomLevel): number {
  switch (zoom) {
    case "DAY":
      return 38;
    case "WEEK":
      return 20;
    case "MONTH":
      return 8;
  }
}

/**
 * @description Menaikkan level zoom (zoom in) ke step lebar hari berikutnya
 * @param {number} currentWidthPx - Lebar hari saat ini dalam piksel
 * @returns {number} Lebar hari baru dalam piksel
 */
export function stepZoomIn(currentWidthPx: number): number {
  for (const step of GANTT_ZOOM_STEPS) {
    if (step > currentWidthPx) return step;
  }
  return GANTT_ZOOM_STEPS[GANTT_ZOOM_STEPS.length - 1];
}

/**
 * @description Menurunkan level zoom (zoom out) ke step lebar hari sebelumnya
 * @param {number} currentWidthPx - Lebar hari saat ini dalam piksel
 * @returns {number} Lebar hari baru dalam piksel
 */
export function stepZoomOut(currentWidthPx: number): number {
  for (let i = GANTT_ZOOM_STEPS.length - 1; i >= 0; i--) {
    if (GANTT_ZOOM_STEPS[i] < currentWidthPx) return GANTT_ZOOM_STEPS[i];
  }
  return GANTT_ZOOM_STEPS[0];
}

/**
 * @description Menentukan kepadatan label tanggal header berdasarkan lebar piksel per hari
 * @param {number} dayWidthPx - Lebar satu hari dalam piksel
 * @returns {GanttZoomLevel} Kategori kepadatan tick header
 */
export function getTickDensityMode(dayWidthPx: number): GanttZoomLevel {
  if (dayWidthPx >= 28) return "DAY";
  if (dayWidthPx >= 14) return "WEEK";
  return "MONTH";
}

/**
 * @description Menghitung rentang tanggal awal dan akhir viewport timeline Gantt beserta padding
 * @param {Array<{ startDate: Date | string | null; dueDate: Date | string | null }>} items - Daftar item
 * @param {Date} referenceDate - Tanggal referensi jika belum ada item bertanggal
 * @returns {{ rangeStart: Date; rangeEnd: Date; totalDays: number }} Rentang tanggal UTC
 */
export function computeTimelineRange(
  items: Array<{ startDate: Date | string | null; dueDate: Date | string | null }>,
  referenceDate: Date = new Date()
): { rangeStart: Date; rangeEnd: Date; totalDays: number } {
  const today = toUtcDay(referenceDate);
  let minDate = addUtcDays(today, -7);
  let maxDate = addUtcDays(today, 28);

  for (const item of items) {
    const start = item.startDate ? toUtcDay(item.startDate) : null;
    const due = item.dueDate ? toUtcDay(item.dueDate) : null;
    const candidateMin = start ?? due;
    const candidateMax = due ?? start;

    if (candidateMin && candidateMin.getTime() < minDate.getTime()) {
      minDate = candidateMin;
    }
    if (candidateMax && candidateMax.getTime() > maxDate.getTime()) {
      maxDate = candidateMax;
    }
  }

  const rangeStart = addUtcDays(minDate, -7);
  const rangeEnd = addUtcDays(maxDate, 14);
  const totalDays = Math.max(1, diffUtcDays(rangeStart, rangeEnd) + 1);

  return { rangeStart, rangeEnd, totalDays };
}

/**
 * @description Menghitung posisi horizontal (left) dan lebar (width) bar Gantt dalam piksel
 * @param {Date | string} startDate - Tanggal mulai item
 * @param {Date | string} dueDate - Tanggal selesai item
 * @param {Date} rangeStart - Tanggal paling kiri timeline
 * @param {number} dayWidthPx - Lebar 1 hari dalam piksel
 * @returns {{ left: number; width: number }} Koordinat horizontal bar dalam piksel
 */
export function computeBarGeometry(
  startDate: Date | string,
  dueDate: Date | string,
  rangeStart: Date,
  dayWidthPx: number
): { left: number; width: number } {
  const start = toUtcDay(startDate);
  const end = toUtcDay(dueDate);
  const offsetDays = diffUtcDays(rangeStart, start);
  const inclusiveDays = Math.max(1, diffUtcDays(start, end) + 1);

  return {
    left: offsetDays * dayWidthPx,
    width: inclusiveDays * dayWidthPx,
  };
}
