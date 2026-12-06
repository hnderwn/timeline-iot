import {
  COLOR_SWATCHES,
  DEFAULT_TYPE_PALETTE,
  normalizeTypePalette,
  type WorkPackageTypePalette,
} from "./type-palette";

export type GanttAccentContrast = "soft" | "default" | "bold";
export type GanttLineThickness = "thin" | "normal" | "thick";
export type GanttLabelPosition = "inside" | "outside";

export interface GanttVisualSettings {
  contrast: GanttAccentContrast;
  thickness: GanttLineThickness;
  labelPosition?: GanttLabelPosition;
  typePalette?: WorkPackageTypePalette;
}

export interface GanttVisualTheme {
  taskBarClass: string;
  taskProgressClass: string;
  bugBarClass: string;
  bugProgressClass: string;
  doneBarClass: string;
  blockedBarClass: string;
  phaseBarClass: string;
  phaseProgressClass: string;
  milestoneClass: string;
  milestoneDoneClass: string;
  arrowStroke: string;
  todayLineColorClass: string;
  weekendBgClass: string;
  selectedRowBgClass: string;
  arrowStrokeWidth: number;
  arrowMarkerSize: number;
  todayLineWidthClass: string;
  gridBorderClass: string;
  barBorderClass: string;
  taskBarHeight: number;
  phaseBarHeight: number;
  milestoneSizeClass: string;
  labelPosition: GanttLabelPosition;
  resolvedPalette: WorkPackageTypePalette;
}

export const CONTRAST_LABELS: Record<GanttAccentContrast, string> = {
  soft: "Soft",
  default: "Default",
  bold: "Bold",
};

export const THICKNESS_LABELS: Record<GanttLineThickness, string> = {
  thin: "Tipis",
  normal: "Sedang",
  thick: "Tebal",
};

export const LABEL_POSITION_LABELS: Record<GanttLabelPosition, string> = {
  inside: "Di Dalam Bar",
  outside: "Di Samping Bar",
};

const CANVAS_CONTRAST_MAP: Record<
  GanttAccentContrast,
  Pick<
    GanttVisualTheme,
    | "doneBarClass"
    | "blockedBarClass"
    | "milestoneDoneClass"
    | "arrowStroke"
    | "todayLineColorClass"
    | "weekendBgClass"
    | "selectedRowBgClass"
  >
> = {
  soft: {
    doneBarClass: "bg-emerald-100 text-emerald-950 border-emerald-400",
    blockedBarClass: "bg-red-100 text-red-950 border-red-400",
    milestoneDoneClass: "border-emerald-600 bg-emerald-300",
    arrowStroke: "#64748b",
    todayLineColorClass: "bg-rose-400/80",
    weekendBgClass: "bg-slate-50/70",
    selectedRowBgClass: "bg-sky-50/50",
  },
  default: {
    doneBarClass: "bg-emerald-600 text-white border-emerald-800",
    blockedBarClass: "bg-rose-700 text-white border-rose-900",
    milestoneDoneClass: "border-emerald-800 bg-emerald-500",
    arrowStroke: "#475569",
    todayLineColorClass: "bg-rose-500",
    weekendBgClass: "bg-slate-100/70",
    selectedRowBgClass: "bg-sky-50/70",
  },
  bold: {
    doneBarClass: "bg-emerald-700 text-white border-emerald-950 shadow-md",
    blockedBarClass: "bg-rose-800 text-white border-rose-950 shadow-md",
    milestoneDoneClass: "border-emerald-950 bg-emerald-500 shadow-md",
    arrowStroke: "#0f172a",
    todayLineColorClass: "bg-rose-600",
    weekendBgClass: "bg-slate-200/60",
    selectedRowBgClass: "bg-sky-100/70",
  },
};

const THICKNESS_MAP: Record<
  GanttLineThickness,
  Pick<
    GanttVisualTheme,
    | "arrowStrokeWidth"
    | "arrowMarkerSize"
    | "todayLineWidthClass"
    | "gridBorderClass"
    | "barBorderClass"
    | "taskBarHeight"
    | "phaseBarHeight"
    | "milestoneSizeClass"
  >
> = {
  thin: {
    arrowStrokeWidth: 1.5,
    arrowMarkerSize: 6,
    todayLineWidthClass: "w-[2px]",
    gridBorderClass: "border-slate-100",
    barBorderClass: "border",
    taskBarHeight: 22,
    phaseBarHeight: 22,
    milestoneSizeClass: "h-3.5 w-3.5 border-2",
  },
  normal: {
    arrowStrokeWidth: 2.25,
    arrowMarkerSize: 7,
    todayLineWidthClass: "w-[3px]",
    gridBorderClass: "border-slate-200",
    barBorderClass: "border-2",
    taskBarHeight: 26,
    phaseBarHeight: 26,
    milestoneSizeClass: "h-4 w-4 border-2",
  },
  thick: {
    arrowStrokeWidth: 3.25,
    arrowMarkerSize: 8,
    todayLineWidthClass: "w-[4px]",
    gridBorderClass: "border-slate-300",
    barBorderClass: "border-2",
    taskBarHeight: 30,
    phaseBarHeight: 30,
    milestoneSizeClass: "h-5 w-5 border-[3px]",
  },
};

/**
 * @description Menghasilkan konfigurasi class warna kontras, palet tipe kegiatan, dan ketebalan garis/bar Gantt Chart
 * @param {GanttVisualSettings} settings - Opsi kontras, ketebalan, dan palet warna tipe kegiatan
 * @returns {GanttVisualTheme} Token visual siap pakai untuk komponen GanttTimelinePane
 */
export function getGanttVisualTheme(
  settings: GanttVisualSettings
): GanttVisualTheme {
  const palette = normalizeTypePalette(
    settings.typePalette ?? DEFAULT_TYPE_PALETTE
  );
  const phaseStyle = COLOR_SWATCHES[palette.PHASE].contrast[settings.contrast];
  const taskStyle = COLOR_SWATCHES[palette.TASK].contrast[settings.contrast];
  const milestoneStyle =
    COLOR_SWATCHES[palette.MILESTONE].contrast[settings.contrast];
  const bugStyle = COLOR_SWATCHES[palette.BUG].contrast[settings.contrast];

  return {
    ...CANVAS_CONTRAST_MAP[settings.contrast],
    ...THICKNESS_MAP[settings.thickness],
    phaseBarClass: phaseStyle.barClass,
    phaseProgressClass: phaseStyle.progressClass,
    taskBarClass: taskStyle.barClass,
    taskProgressClass: taskStyle.progressClass,
    milestoneClass: milestoneStyle.milestoneClass,
    bugBarClass: bugStyle.barClass,
    bugProgressClass: bugStyle.progressClass,
    labelPosition: settings.labelPosition === "outside" ? "outside" : "inside",
    resolvedPalette: palette,
  };
}
