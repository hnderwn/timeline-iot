import { Loader2 } from "lucide-react";

/**
 * @description Fallback skeleton saat halaman Server Component memuat sesi dan data proyek
 * @returns {JSX.Element} Indikator loading terpusat
 */
export function WorkspaceLoading() {
  return (
    <div className="flex h-screen w-full items-center justify-center bg-slate-50">
      <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-600 shadow-sm">
        <Loader2 className="h-4 w-4 animate-spin text-[#1A67A3]" />
        <span>Memuat workspace timeline...</span>
      </div>
    </div>
  );
}
