import type { WorkPackageTypeValue } from "@/lib/validation/work-package";

export type ColorSwatchKey =
  | "slate"
  | "blue"
  | "indigo"
  | "emerald"
  | "amber"
  | "orange"
  | "rose"
  | "violet";

export type WorkPackageTypePalette = Record<WorkPackageTypeValue, ColorSwatchKey>;

export const DEFAULT_TYPE_PALETTE: WorkPackageTypePalette = {
  PHASE: "slate",
  TASK: "blue",
  MILESTONE: "amber",
  BUG: "rose",
};

export interface SwatchContrastStyle {
  barClass: string;
  progressClass: string;
  milestoneClass: string;
}

export interface ColorSwatchMeta {
  key: ColorSwatchKey;
  label: string;
  dotClass: string;
  badgeClass: string;
  contrast: Record<"soft" | "default" | "bold", SwatchContrastStyle>;
}

export const COLOR_SWATCHES: Record<ColorSwatchKey, ColorSwatchMeta> = {
  slate: {
    key: "slate",
    label: "Slate",
    dotClass: "bg-slate-700",
    badgeClass: "bg-slate-800 text-white border-slate-900",
    contrast: {
      soft: {
        barClass: "bg-slate-200 text-slate-900 border-slate-400",
        progressClass: "bg-slate-400/55",
        milestoneClass: "border-slate-600 bg-slate-300",
      },
      default: {
        barClass: "bg-slate-800 text-white border-slate-950",
        progressClass: "bg-sky-400/75",
        milestoneClass: "border-slate-900 bg-slate-600",
      },
      bold: {
        barClass: "bg-slate-950 text-white border-slate-700 shadow-md",
        progressClass: "bg-sky-400",
        milestoneClass: "border-slate-950 bg-slate-800 shadow-md",
      },
    },
  },
  blue: {
    key: "blue",
    label: "Blue",
    dotClass: "bg-blue-600",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-300",
    contrast: {
      soft: {
        barClass: "bg-sky-100 text-sky-950 border-sky-400",
        progressClass: "bg-sky-300/75",
        milestoneClass: "border-sky-600 bg-sky-300",
      },
      default: {
        barClass: "bg-[#1A67A3] text-white border-[#0E4A7A]",
        progressClass: "bg-sky-300/45",
        milestoneClass: "border-sky-800 bg-sky-500",
      },
      bold: {
        barClass: "bg-blue-700 text-white border-blue-950 shadow-md",
        progressClass: "bg-cyan-400/60",
        milestoneClass: "border-blue-950 bg-blue-600 shadow-md",
      },
    },
  },
  indigo: {
    key: "indigo",
    label: "Indigo",
    dotClass: "bg-indigo-600",
    badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-300",
    contrast: {
      soft: {
        barClass: "bg-indigo-100 text-indigo-950 border-indigo-400",
        progressClass: "bg-indigo-300/75",
        milestoneClass: "border-indigo-600 bg-indigo-300",
      },
      default: {
        barClass: "bg-indigo-600 text-white border-indigo-800",
        progressClass: "bg-indigo-300/45",
        milestoneClass: "border-indigo-800 bg-indigo-500",
      },
      bold: {
        barClass: "bg-indigo-700 text-white border-indigo-950 shadow-md",
        progressClass: "bg-indigo-300/60",
        milestoneClass: "border-indigo-950 bg-indigo-600 shadow-md",
      },
    },
  },
  emerald: {
    key: "emerald",
    label: "Emerald",
    dotClass: "bg-emerald-600",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-300",
    contrast: {
      soft: {
        barClass: "bg-emerald-100 text-emerald-950 border-emerald-400",
        progressClass: "bg-emerald-300/75",
        milestoneClass: "border-emerald-600 bg-emerald-300",
      },
      default: {
        barClass: "bg-emerald-600 text-white border-emerald-800",
        progressClass: "bg-emerald-300/45",
        milestoneClass: "border-emerald-800 bg-emerald-500",
      },
      bold: {
        barClass: "bg-emerald-700 text-white border-emerald-950 shadow-md",
        progressClass: "bg-emerald-300/60",
        milestoneClass: "border-emerald-950 bg-emerald-600 shadow-md",
      },
    },
  },
  amber: {
    key: "amber",
    label: "Amber",
    dotClass: "bg-amber-500",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
    contrast: {
      soft: {
        barClass: "bg-amber-100 text-amber-950 border-amber-400",
        progressClass: "bg-amber-300/75",
        milestoneClass: "border-amber-600 bg-amber-300",
      },
      default: {
        barClass: "bg-amber-500 text-slate-950 border-amber-700",
        progressClass: "bg-amber-200/60",
        milestoneClass: "border-amber-700 bg-amber-400",
      },
      bold: {
        barClass: "bg-amber-600 text-white border-amber-900 shadow-md",
        progressClass: "bg-amber-300/55",
        milestoneClass: "border-amber-950 bg-amber-500 shadow-md",
      },
    },
  },
  orange: {
    key: "orange",
    label: "Orange",
    dotClass: "bg-orange-500",
    badgeClass: "bg-orange-50 text-orange-800 border-orange-300",
    contrast: {
      soft: {
        barClass: "bg-orange-100 text-orange-950 border-orange-400",
        progressClass: "bg-orange-300/75",
        milestoneClass: "border-orange-600 bg-orange-300",
      },
      default: {
        barClass: "bg-orange-600 text-white border-orange-800",
        progressClass: "bg-orange-300/45",
        milestoneClass: "border-orange-800 bg-orange-500",
      },
      bold: {
        barClass: "bg-orange-700 text-white border-orange-950 shadow-md",
        progressClass: "bg-orange-300/60",
        milestoneClass: "border-orange-950 bg-orange-600 shadow-md",
      },
    },
  },
  rose: {
    key: "rose",
    label: "Rose",
    dotClass: "bg-rose-600",
    badgeClass: "bg-rose-50 text-rose-800 border-rose-300",
    contrast: {
      soft: {
        barClass: "bg-rose-100 text-rose-950 border-rose-400",
        progressClass: "bg-rose-300/75",
        milestoneClass: "border-rose-600 bg-rose-300",
      },
      default: {
        barClass: "bg-rose-600 text-white border-rose-800",
        progressClass: "bg-rose-300/45",
        milestoneClass: "border-rose-800 bg-rose-500",
      },
      bold: {
        barClass: "bg-rose-700 text-white border-rose-950 shadow-md",
        progressClass: "bg-rose-300/60",
        milestoneClass: "border-rose-950 bg-rose-600 shadow-md",
      },
    },
  },
  violet: {
    key: "violet",
    label: "Violet",
    dotClass: "bg-violet-600",
    badgeClass: "bg-violet-50 text-violet-800 border-violet-300",
    contrast: {
      soft: {
        barClass: "bg-violet-100 text-violet-950 border-violet-400",
        progressClass: "bg-violet-300/75",
        milestoneClass: "border-violet-600 bg-violet-300",
      },
      default: {
        barClass: "bg-violet-600 text-white border-violet-800",
        progressClass: "bg-violet-300/45",
        milestoneClass: "border-violet-800 bg-violet-500",
      },
      bold: {
        barClass: "bg-violet-700 text-white border-violet-950 shadow-md",
        progressClass: "bg-violet-300/60",
        milestoneClass: "border-violet-950 bg-violet-600 shadow-md",
      },
    },
  },
};

export const SWATCH_KEYS: ColorSwatchKey[] = [
  "slate",
  "blue",
  "indigo",
  "emerald",
  "amber",
  "orange",
  "rose",
  "violet",
];

export const SWATCH_HEX_COLORS: Record<
  ColorSwatchKey,
  { fill: string; border: string; progress: string; text: string }
> = {
  slate: { fill: "#1e293b", border: "#0f172a", progress: "#38bdf8", text: "#ffffff" },
  blue: { fill: "#1a67a3", border: "#0e4a7a", progress: "#7dd3fc", text: "#ffffff" },
  indigo: { fill: "#4f46e5", border: "#3730a3", progress: "#a5b4fc", text: "#ffffff" },
  emerald: { fill: "#059669", border: "#065f46", progress: "#6ee7b7", text: "#ffffff" },
  amber: { fill: "#f59e0b", border: "#b45309", progress: "#fde68a", text: "#0f172a" },
  orange: { fill: "#ea580c", border: "#9a3412", progress: "#fdba74", text: "#ffffff" },
  rose: { fill: "#e11d48", border: "#9f1239", progress: "#fda4af", text: "#ffffff" },
  violet: { fill: "#7c3aed", border: "#5b21b6", progress: "#c4b5fd", text: "#ffffff" },
};

/**
 * @description Menormalkan konfigurasi palet warna tipe kegiatan dengan fallback ke default jika field tidak valid
 * @param {Partial<WorkPackageTypePalette> | undefined} input - Input palet tersimpan
 * @returns {WorkPackageTypePalette} Palet warna valid untuk PHASE, TASK, MILESTONE, BUG
 */
export function normalizeTypePalette(
  input?: Partial<WorkPackageTypePalette>
): WorkPackageTypePalette {
  const isValidKey = (val: unknown): val is ColorSwatchKey =>
    typeof val === "string" && val in COLOR_SWATCHES;

  return {
    PHASE: isValidKey(input?.PHASE) ? input.PHASE : DEFAULT_TYPE_PALETTE.PHASE,
    TASK: isValidKey(input?.TASK) ? input.TASK : DEFAULT_TYPE_PALETTE.TASK,
    MILESTONE: isValidKey(input?.MILESTONE)
      ? input.MILESTONE
      : DEFAULT_TYPE_PALETTE.MILESTONE,
    BUG: isValidKey(input?.BUG) ? input.BUG : DEFAULT_TYPE_PALETTE.BUG,
  };
}
