"use client";

import React, { useEffect, useRef } from "react";
import { Copy, FolderPlus, GitBranch, PanelRightOpen, Trash2 } from "lucide-react";
import type { WorkPackageRowItem } from "@/lib/types/timeline";

interface RowContextMenuProps {
  item: WorkPackageRowItem;
  x: number;
  y: number;
  canEdit: boolean;
  onClose: () => void;
  onOpenDetail: (item: WorkPackageRowItem) => void;
  onCreateChild: (item: WorkPackageRowItem) => void;
  onDuplicate: (item: WorkPackageRowItem) => void;
  onShowRelations: (item: WorkPackageRowItem) => void;
  onDelete: (item: WorkPackageRowItem) => void;
}

/**
 * @description Menu konteks klik kanan untuk setiap baris Work Package pada tabel (Buka Detail, Buat Child, Duplikasi, Tunjukkan Relasi, Hapus)
 * @param {RowContextMenuProps} props - Item target, koordinat kursor, izin edit, dan handler aksi
 * @returns {JSX.Element} Floating menu aksi
 */
export function RowContextMenu({
  item,
  x,
  y,
  canEdit,
  onClose,
  onOpenDetail,
  onCreateChild,
  onDuplicate,
  onShowRelations,
  onDelete,
}: RowContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const clampedLeft =
    typeof window !== "undefined"
      ? Math.min(x, Math.max(8, window.innerWidth - 220))
      : x;
  const clampedTop =
    typeof window !== "undefined"
      ? Math.min(y, Math.max(8, window.innerHeight - 210))
      : y;

  return (
    <div
      ref={menuRef}
      style={{ left: clampedLeft, top: clampedTop }}
      className="fixed z-50 w-52 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 text-xs shadow-xl"
    >
      <div className="truncate border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-600">
        {item.subject}
      </div>

      <button
        type="button"
        onClick={() => {
          onClose();
          onOpenDetail(item);
        }}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-slate-700 transition hover:bg-sky-50 hover:text-[#1A67A3]"
      >
        <PanelRightOpen className="h-3.5 w-3.5 text-[#1A67A3]" />
        <span>Buka Panel Detail</span>
      </button>

      {canEdit && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onCreateChild(item);
          }}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-slate-700 transition hover:bg-sky-50 hover:text-[#1A67A3]"
        >
          <FolderPlus className="h-3.5 w-3.5 text-[#1A67A3]" />
          <span>Buat Child Baru</span>
        </button>
      )}

      {canEdit && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onDuplicate(item);
          }}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-slate-700 transition hover:bg-sky-50 hover:text-[#1A67A3]"
        >
          <Copy className="h-3.5 w-3.5 text-slate-500" />
          <span>Duplikasi</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          onClose();
          onShowRelations(item);
        }}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-slate-700 transition hover:bg-orange-50 hover:text-orange-700"
      >
        <GitBranch className="h-3.5 w-3.5 text-orange-600" />
        <span>Tunjukkan Relasi</span>
      </button>

      {canEdit && (
        <>
          <div className="my-1 h-px bg-slate-100" />
          <button
            type="button"
            onClick={() => {
              onClose();
              onDelete(item);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-rose-600 transition hover:bg-rose-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Hapus</span>
          </button>
        </>
      )}
    </div>
  );
}
