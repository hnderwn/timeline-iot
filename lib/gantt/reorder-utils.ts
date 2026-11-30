export type DropPosition = "before" | "after" | "inside";

export interface ReorderableNode {
  id: string;
  parentId: string | null;
  position: number;
}

export interface ReorderPatch {
  id: string;
  parentId: string | null;
  position: number;
}

/**
 * @description Memeriksa apakah candidateDescendantId merupakan keturunan dari ancestorId dalam tree
 * @param {string} ancestorId - ID leluhur
 * @param {string} candidateDescendantId - ID node target yang diperiksa
 * @param {Map<string, string | null>} parentById - Peta id -> parentId
 * @returns {boolean} True jika candidateDescendantId berada di dalam subtree ancestorId
 */
function isDescendantOf(
  ancestorId: string,
  candidateDescendantId: string,
  parentById: Map<string, string | null>
): boolean {
  let cursor = parentById.get(candidateDescendantId) ?? null;
  const visited = new Set<string>();
  while (cursor && !visited.has(cursor)) {
    if (cursor === ancestorId) return true;
    visited.add(cursor);
    cursor = parentById.get(cursor) ?? null;
  }
  return false;
}

/**
 * @description Menghitung patch parentId dan position untuk operasi drag-and-drop baris di tabel tree
 * @param {ReorderableNode[]} nodes - Daftar node dalam proyek
 * @param {string} draggedId - ID node yang di-drag
 * @param {string} targetId - ID node tujuan drop
 * @param {DropPosition} dropPosition - Posisi drop ("before" | "after" | "inside")
 * @returns {ReorderPatch[] | null} Daftar node yang berubah, atau null jika operasi tidak valid/no-op
 */
export function computeTreeReorder(
  nodes: ReorderableNode[],
  draggedId: string,
  targetId: string,
  dropPosition: DropPosition
): ReorderPatch[] | null {
  if (draggedId === targetId) return null;

  const byId = new Map<string, ReorderableNode>();
  const parentById = new Map<string, string | null>();
  for (const node of nodes) {
    byId.set(node.id, node);
    parentById.set(node.id, node.parentId);
  }

  const dragged = byId.get(draggedId);
  const target = byId.get(targetId);
  if (!dragged || !target) return null;

  // Cegah parent dipindahkan ke dalam sub-tree miliknya sendiri
  if (isDescendantOf(draggedId, targetId, parentById)) {
    return null;
  }

  const oldParentId = dragged.parentId;
  const nextParentId =
    dropPosition === "inside" ? target.id : target.parentId;

  const getSortedSiblings = (parentKey: string | null, excludeId?: string) =>
    nodes
      .filter((n) => n.parentId === parentKey && n.id !== excludeId)
      .sort((a, b) => a.position - b.position);

  const nextSiblings = getSortedSiblings(nextParentId, draggedId);

  if (dropPosition === "inside") {
    nextSiblings.push({ ...dragged, parentId: nextParentId });
  } else {
    const targetIdx = nextSiblings.findIndex((n) => n.id === targetId);
    if (targetIdx === -1) return null;
    const insertIdx = dropPosition === "before" ? targetIdx : targetIdx + 1;
    nextSiblings.splice(insertIdx, 0, { ...dragged, parentId: nextParentId });
  }

  const patches: ReorderPatch[] = [];
  const pushIfChanged = (id: string, parentId: string | null, position: number) => {
    const original = byId.get(id)!;
    if (original.parentId !== parentId || original.position !== position) {
      patches.push({ id, parentId, position });
    }
  };

  nextSiblings.forEach((node, index) => {
    pushIfChanged(node.id, nextParentId, index + 1);
  });

  if (oldParentId !== nextParentId) {
    const oldSiblings = getSortedSiblings(oldParentId, draggedId);
    oldSiblings.forEach((node, index) => {
      pushIfChanged(node.id, oldParentId, index + 1);
    });
  }

  return patches.length > 0 ? patches : null;
}
