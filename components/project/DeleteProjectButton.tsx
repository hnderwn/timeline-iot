"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";

interface DeleteProjectButtonProps {
  projectSlug: string;
  projectName: string;
}

/**
 * @description Tombol khusus Admin untuk menghapus proyek dari halaman Overview Proyek
 * @param {DeleteProjectButtonProps} props - Slug dan nama proyek
 * @returns {JSX.Element} Tombol hapus proyek dengan konfirmasi
 */
export function DeleteProjectButton({
  projectSlug,
  projectName,
}: DeleteProjectButtonProps) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    if (
      !window.confirm(
        `Hapus proyek "${projectName}" beserta seluruh Work Package di dalamnya secara permanen?`
      )
    ) {
      return;
    }

    setDeleting(true);
    try {
      const response = await fetch(`/api/projects/${projectSlug}`, {
        method: "DELETE",
      });
      if (response.ok) {
        router.push("/dashboard");
        router.refresh();
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleDelete}
      disabled={deleting}
      className="flex items-center gap-1.5 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
    >
      <Trash2 className="h-3.5 w-3.5" />
      <span>{deleting ? "Menghapus..." : "Hapus Proyek"}</span>
    </button>
  );
}
