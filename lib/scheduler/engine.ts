import { addUtcDays, diffUtcDays, toUtcDay } from "./date-utils";
import type {
  DependencyEdge,
  SchedulableWorkPackage,
  SchedulePatch,
} from "./types";

/**
 * @description Memeriksa apakah dua Work Package memiliki hubungan leluhur-keturunan di hierarki tree
 * @param {string} nodeAId - ID Work Package pertama
 * @param {string} nodeBId - ID Work Package kedua
 * @param {SchedulableWorkPackage[]} nodes - Daftar seluruh Work Package proyek
 * @returns {boolean} True jika salah satu adalah ancestor dari yang lain
 */
export function isHierarchyRelated(
  nodeAId: string,
  nodeBId: string,
  nodes: SchedulableWorkPackage[]
): boolean {
  const parentById = new Map<string, string | null>();
  for (const node of nodes) {
    parentById.set(node.id, node.parentId);
  }

  const isAncestor = (potentialAncestorId: string, nodeId: string): boolean => {
    let cursor = parentById.get(nodeId) ?? null;
    const visited = new Set<string>();
    while (cursor && !visited.has(cursor)) {
      if (cursor === potentialAncestorId) return true;
      visited.add(cursor);
      cursor = parentById.get(cursor) ?? null;
    }
    return false;
  };

  return isAncestor(nodeAId, nodeBId) || isAncestor(nodeBId, nodeAId);
}

/**
 * @description Memeriksa apakah penambahan relasi baru akan menyebabkan circular dependency (siklus)
 * @param {string} predecessorId - ID task pendahulu
 * @param {string} successorId - ID task penerus
 * @param {DependencyEdge[]} existingEdges - Daftar relasi yang sudah ada
 * @param {SchedulableWorkPackage[]} nodes - Daftar Work Package untuk validasi siklus hierarki
 * @returns {boolean} True jika terdeteksi siklus atau relasi diri sendiri / hierarki
 */
export function hasDependencyCycle(
  predecessorId: string,
  successorId: string,
  existingEdges: DependencyEdge[],
  nodes: SchedulableWorkPackage[] = []
): boolean {
  if (predecessorId === successorId) {
    return true;
  }

  if (nodes.length > 0 && isHierarchyRelated(predecessorId, successorId, nodes)) {
    return true;
  }

  const adjacency = new Map<string, string[]>();
  for (const edge of existingEdges) {
    const list = adjacency.get(edge.predecessorId) ?? [];
    list.push(edge.successorId);
    adjacency.set(edge.predecessorId, list);
  }

  // Telusuri dari successorId; jika bisa mencapai predecessorId, berarti akan terbentuk siklus
  const stack = [successorId];
  const visited = new Set<string>();

  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === predecessorId) {
      return true;
    }
    if (visited.has(current)) continue;
    visited.add(current);

    const nextNodes = adjacency.get(current) ?? [];
    for (const nextId of nextNodes) {
      if (!visited.has(nextId)) {
        stack.push(nextId);
      }
    }
  }

  return false;
}

/**
 * @description Menghitung ulang tanggal mulai, tanggal selesai, dan rata-rata progres seluruh parent secara bottom-up
 * @param {Map<string, SchedulableWorkPackage>} nodeMap - Map node yang dapat dimutasi in-place
 * @returns {boolean} True jika ada minimal satu nilai parent yang berubah
 */
function applyParentRollups(nodeMap: Map<string, SchedulableWorkPackage>): boolean {
  const childrenByParent = new Map<string, SchedulableWorkPackage[]>();
  for (const node of nodeMap.values()) {
    if (node.parentId && nodeMap.has(node.parentId)) {
      const children = childrenByParent.get(node.parentId) ?? [];
      children.push(node);
      childrenByParent.set(node.parentId, children);
    }
  }

  // Hitung kedalaman node agar roll-up berjalan dari level terdalam ke root
  const depthCache = new Map<string, number>();
  const getDepth = (id: string, trail = new Set<string>()): number => {
    if (depthCache.has(id)) return depthCache.get(id)!;
    const node = nodeMap.get(id);
    if (!node || !node.parentId || !nodeMap.has(node.parentId) || trail.has(id)) {
      depthCache.set(id, 0);
      return 0;
    }
    trail.add(id);
    const depth = getDepth(node.parentId, trail) + 1;
    depthCache.set(id, depth);
    return depth;
  };

  const parentIds = Array.from(childrenByParent.keys()).sort(
    (a, b) => getDepth(b) - getDepth(a)
  );

  let mutated = false;

  for (const parentId of parentIds) {
    const parent = nodeMap.get(parentId);
    const children = childrenByParent.get(parentId);
    if (!parent || !children || children.length === 0) continue;

    let minStart: Date | null = null;
    let maxDue: Date | null = null;
    let progressSum = 0;

    for (const child of children) {
      const childStart = child.startDate ?? child.dueDate;
      const childDue = child.dueDate ?? child.startDate;

      if (childStart && (!minStart || childStart.getTime() < minStart.getTime())) {
        minStart = childStart;
      }
      if (childDue && (!maxDue || childDue.getTime() > maxDue.getTime())) {
        maxDue = childDue;
      }
      progressSum += Math.max(0, Math.min(100, child.progress));
    }

    const rolledProgress = Math.round(progressSum / children.length);

    if (
      minStart?.getTime() !== parent.startDate?.getTime() ||
      maxDue?.getTime() !== parent.dueDate?.getTime() ||
      rolledProgress !== parent.progress
    ) {
      parent.startDate = minStart ? toUtcDay(minStart) : null;
      parent.dueDate = maxDue ? toUtcDay(maxDue) : null;
      parent.progress = rolledProgress;
      mutated = true;
    }
  }

  return mutated;
}

/**
 * @description Menggeser seluruh leaf descendant milik suatu parent sebanyak delta hari
 * @param {string} rootId - ID Work Package parent
 * @param {number} deltaDays - Jumlah hari pergeseran ke depan
 * @param {Map<string, SchedulableWorkPackage>} nodeMap - Map node yang dimutasi
 * @param {Map<string, string[]>} childrenIdsByParent - Peta parent -> child IDs
 * @returns {boolean} True jika ada child yang berubah tanggalnya
 */
function shiftSubtreeDates(
  rootId: string,
  deltaDays: number,
  nodeMap: Map<string, SchedulableWorkPackage>,
  childrenIdsByParent: Map<string, string[]>
): boolean {
  if (deltaDays <= 0) return false;
  let changed = false;
  const stack = [...(childrenIdsByParent.get(rootId) ?? [])];
  const visited = new Set<string>();

  while (stack.length > 0) {
    const childId = stack.pop()!;
    if (visited.has(childId)) continue;
    visited.add(childId);

    const child = nodeMap.get(childId);
    if (!child) continue;

    const grandChildren = childrenIdsByParent.get(childId) ?? [];
    if (grandChildren.length > 0) {
      stack.push(...grandChildren);
      continue;
    }

    if (child.startDate) {
      child.startDate = addUtcDays(child.startDate, deltaDays);
      changed = true;
    }
    if (child.dueDate) {
      child.dueDate = addUtcDays(child.dueDate, deltaDays);
      changed = true;
    }
  }

  return changed;
}

/**
 * @description Menggeser seluruh sub-task (descendant) di bawah suatu parent sebesar deltaDays (maju atau mundur)
 * @param {SchedulableWorkPackage[]} workPackages - Daftar seluruh Work Package proyek
 * @param {string} rootId - ID Summary Task / parent yang digeser
 * @param {number} deltaDays - Jumlah hari pergeseran (positif ke depan, negatif ke belakang)
 * @returns {SchedulePatch[]} Daftar patch leaf descendant yang berubah tanggalnya
 */
export function computeSubtreeShiftPatches(
  workPackages: SchedulableWorkPackage[],
  rootId: string,
  deltaDays: number
): SchedulePatch[] {
  if (deltaDays === 0) return [];

  const childrenByParent = new Map<string, SchedulableWorkPackage[]>();
  for (const wp of workPackages) {
    if (wp.parentId) {
      const list = childrenByParent.get(wp.parentId) ?? [];
      list.push(wp);
      childrenByParent.set(wp.parentId, list);
    }
  }

  const patches: SchedulePatch[] = [];
  const stack = [...(childrenByParent.get(rootId) ?? [])];
  const visited = new Set<string>();

  while (stack.length > 0) {
    const current = stack.pop()!;
    if (visited.has(current.id)) continue;
    visited.add(current.id);

    const children = childrenByParent.get(current.id) ?? [];
    if (children.length > 0) {
      stack.push(...children);
      continue;
    }

    const nextStart = current.startDate
      ? addUtcDays(current.startDate, deltaDays)
      : null;
    const nextDue = current.dueDate
      ? addUtcDays(current.dueDate, deltaDays)
      : null;

    if (nextStart || nextDue) {
      patches.push({
        id: current.id,
        startDate: nextStart,
        dueDate: nextDue,
        progress: current.progress,
      });
    }
  }

  return patches;
}

/**
 * @description Menjalankan Auto-Cascade (Finish-to-Start) dan Auto Roll-up (Parent-Child) hingga seluruh jadwal konvergen
 * @param {SchedulableWorkPackage[]} workPackages - Daftar Work Package terbaru (termasuk yang baru diubah)
 * @param {DependencyEdge[]} relations - Daftar relasi dependensi Finish-to-Start
 * @returns {SchedulePatch[]} Daftar Work Package yang mengalami perubahan dibanding input awal
 */
export function computeCascadedSchedule(
  workPackages: SchedulableWorkPackage[],
  relations: DependencyEdge[]
): SchedulePatch[] {
  const originalMap = new Map<string, SchedulableWorkPackage>();
  const workingMap = new Map<string, SchedulableWorkPackage>();
  const childrenIdsByParent = new Map<string, string[]>();

  for (const wp of workPackages) {
    const normalized: SchedulableWorkPackage = {
      ...wp,
      startDate: wp.startDate ? toUtcDay(wp.startDate) : null,
      dueDate: wp.dueDate ? toUtcDay(wp.dueDate) : null,
      progress: Math.max(0, Math.min(100, wp.progress)),
    };
    originalMap.set(wp.id, { ...normalized });
    workingMap.set(wp.id, { ...normalized });

    if (wp.parentId) {
      const list = childrenIdsByParent.get(wp.parentId) ?? [];
      list.push(wp.id);
      childrenIdsByParent.set(wp.parentId, list);
    }
  }

  const maxIterations = Math.max(workPackages.length * 3, 20);

  for (let iteration = 0; iteration < maxIterations; iteration++) {
    let changedInPass = false;

    // 1. Roll-up parent dari children terlebih dahulu agar dependensi dari parent membaca batas tanggal terkini
    if (applyParentRollups(workingMap)) {
      changedInPass = true;
    }

    // 2. Cascade Finish-to-Start dari predecessor ke successor
    for (const rel of relations) {
      if (rel.type !== "FINISH_TO_START") continue;
      const predecessor = workingMap.get(rel.predecessorId);
      const successor = workingMap.get(rel.successorId);
      if (!predecessor || !successor) continue;

      const predecessorEnd = predecessor.dueDate ?? predecessor.startDate;
      if (!predecessorEnd) continue;

      const requiredMinStart = addUtcDays(predecessorEnd, 1 + (rel.lagDays ?? 0));
      const successorChildren = childrenIdsByParent.get(successor.id) ?? [];

      if (successorChildren.length > 0) {
        const currentStart = successor.startDate ?? successor.dueDate;
        if (currentStart && currentStart.getTime() < requiredMinStart.getTime()) {
          const delta = diffUtcDays(currentStart, requiredMinStart);
          if (shiftSubtreeDates(successor.id, delta, workingMap, childrenIdsByParent)) {
            changedInPass = true;
          }
        }
        continue;
      }

      const currentStart = successor.startDate ?? successor.dueDate;
      if (!currentStart || currentStart.getTime() < requiredMinStart.getTime()) {
        const spanDays =
          successor.type === "MILESTONE"
            ? 0
            : successor.startDate && successor.dueDate
              ? Math.max(0, diffUtcDays(successor.startDate, successor.dueDate))
              : 0;

        const nextStart = toUtcDay(requiredMinStart);
        const nextDue =
          successor.type === "MILESTONE"
            ? nextStart
            : addUtcDays(nextStart, spanDays);

        if (
          successor.startDate?.getTime() !== nextStart.getTime() ||
          successor.dueDate?.getTime() !== nextDue.getTime()
        ) {
          successor.startDate = nextStart;
          successor.dueDate = nextDue;
          changedInPass = true;
        }
      }
    }

    // 3. Roll-up ulang jika cascade mengubah jadwal child
    if (applyParentRollups(workingMap)) {
      changedInPass = true;
    }

    if (!changedInPass) {
      break;
    }
  }

  const patches: SchedulePatch[] = [];
  for (const [id, updated] of workingMap.entries()) {
    const initial = originalMap.get(id)!;
    if (
      updated.startDate?.getTime() !== initial.startDate?.getTime() ||
      updated.dueDate?.getTime() !== initial.dueDate?.getTime() ||
      updated.progress !== initial.progress
    ) {
      patches.push({
        id,
        startDate: updated.startDate,
        dueDate: updated.dueDate,
        progress: updated.progress,
      });
    }
  }

  return patches;
}
