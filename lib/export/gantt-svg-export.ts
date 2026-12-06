import {
  computeBarGeometry,
  getTickDensityMode,
  type FlattenedTreeRow,
} from "@/lib/gantt/tree-utils";
import {
  getGanttVisualTheme,
  type GanttVisualSettings,
} from "@/lib/gantt/theme-presets";
import { SWATCH_HEX_COLORS } from "@/lib/gantt/type-palette";
import {
  addUtcDays,
  diffUtcDays,
  formatCompactDateRange,
  formatUtcDateString,
  toUtcDay,
} from "@/lib/scheduler/date-utils";
import {
  STATUS_LABELS,
  type WorkPackageRelationItem,
  type WorkPackageRowItem,
} from "@/lib/types/timeline";

interface BuildGanttSvgOptions {
  projectName: string;
  rows: FlattenedTreeRow<WorkPackageRowItem>[];
  relations: WorkPackageRelationItem[];
  rangeStart: Date;
  totalDays: number;
  dayWidthPx: number;
  visualSettings: GanttVisualSettings;
}

interface ExportMonthSpan {
  key: string;
  fullLabel: string;
  shortLabel: string;
  startX: number;
  widthPx: number;
}

interface BarBounds {
  left: number;
  width: number;
  centerY: number;
  barY: number;
  barH: number;
  isSummary: boolean;
  dateLabel: string;
}

function formatBarExportLabel(
  subject: string,
  progress: number,
  dateLabel: string,
  isSummary: boolean,
  isMilestone: boolean
): string {
  if (isMilestone) {
    return dateLabel ? `${subject} (${dateLabel})` : subject;
  }
  if (isSummary) {
    return dateLabel
      ? `${subject} (${progress}% · ${dateLabel})`
      : `${subject} (${progress}%)`;
  }
  return dateLabel ? `${subject} (${dateLabel})` : subject;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function estimateTextWidth(
  text: string,
  fontSizePx: number,
  isBold = false
): number {
  const factor = isBold ? 0.64 : 0.58;
  return Math.ceil(text.length * fontSizePx * factor);
}

function truncateToFitWidth(
  text: string,
  maxWidthPx: number,
  fontSizePx: number,
  isBold = false
): string {
  if (maxWidthPx <= 14) return "";
  if (estimateTextWidth(text, fontSizePx, isBold) <= maxWidthPx) {
    return text;
  }
  const avgChar = fontSizePx * (isBold ? 0.64 : 0.58);
  const maxChars = Math.max(1, Math.floor((maxWidthPx - 8) / avgChar));
  if (maxChars >= text.length) return text;
  return `${text.slice(0, Math.max(1, maxChars - 1))}…`;
}

function buildExportMonthSpans(
  rangeStart: Date,
  totalDays: number,
  tableWidth: number,
  dayWidthPx: number
): ExportMonthSpan[] {
  const spans: ExportMonthSpan[] = [];
  for (let i = 0; i < totalDays; i++) {
    const day = addUtcDays(rangeStart, i);
    const yyyy = day.getUTCFullYear();
    const mm = String(day.getUTCMonth() + 1).padStart(2, "0");
    const yy = String(yyyy).slice(-2);
    const key = `${yyyy}-${mm}`;
    const last = spans[spans.length - 1];
    if (last && last.key === key) {
      last.widthPx += dayWidthPx;
    } else {
      spans.push({
        key,
        fullLabel: `${yyyy}-${mm}`,
        shortLabel: `${mm}/${yy}`,
        startX: tableWidth + i * dayWidthPx,
        widthPx: dayWidthPx,
      });
    }
  }
  return spans;
}

/**
 * @description Menghasilkan dokumen SVG vektor lengkap berisi tabel ringkas, timeline Gantt, bar, panah dependensi, dan label tanpa tumpang tindih
 * @param {BuildGanttSvgOptions} options - Data proyek, baris tree, relasi, rentang tanggal, dan pengaturan visual
 * @returns {{ svg: string; width: number; height: number }} String SVG lengkap dan dimensinya
 */
export function buildGanttSvgDocument({
  projectName,
  rows,
  relations,
  rangeStart,
  totalDays,
  dayWidthPx,
  visualSettings,
}: BuildGanttSvgOptions): { svg: string; width: number; height: number } {
  const theme = getGanttVisualTheme(visualSettings);
  const tableWidth = 440;
  const subjectColRight = 286;
  const statusColRight = 384;
  const titleBarHeight = 46;
  const headerHeight = 46;
  const rowHeight = 36;
  const gridTop = titleBarHeight + headerHeight;
  const rowCount = Math.max(1, rows.length);
  const height = gridTop + rowCount * rowHeight + 16;

  // Hitung posisi bar lebih awal untuk mengetahui kebutuhan lebar kanvas kanan (label outside & milestone)
  const boundsById = new Map<string, BarBounds>();
  const baseRightEdge =
    tableWidth +
    totalDays * dayWidthPx +
    (theme.labelPosition === "outside" ? 220 : 24);
  let maxContentRightEdge = baseRightEdge;

  rows.forEach((row, index) => {
    const { item, hasChildren } = row;
    const start = item.startDate ? toUtcDay(item.startDate) : null;
    const due = item.dueDate ? toUtcDay(item.dueDate) : null;
    const effectiveStart = start ?? due;
    const effectiveDue = due ?? start;
    if (!effectiveStart || !effectiveDue) return;

    const geom = computeBarGeometry(
      effectiveStart,
      effectiveDue,
      rangeStart,
      dayWidthPx
    );
    const y = gridTop + index * rowHeight;
    const centerY = y + rowHeight / 2;
    const isSummary = hasChildren || item.type === "PHASE";
    const barH =
      item.type === "MILESTONE"
        ? 14
        : isSummary
          ? theme.phaseBarHeight
          : theme.taskBarHeight;
    const barY = y + Math.round((rowHeight - barH) / 2);
    const barX = tableWidth + geom.left;
    const barW =
      item.type === "MILESTONE"
        ? Math.max(18, dayWidthPx)
        : Math.max(16, geom.width);
    const dateLabel = formatCompactDateRange(effectiveStart, effectiveDue);

    boundsById.set(item.id, {
      left: barX,
      width: barW,
      centerY,
      barY,
      barH,
      isSummary,
      dateLabel,
    });

    if (item.type === "MILESTONE") {
      const cx = barX + dayWidthPx / 2;
      const mLabel = formatBarExportLabel(
        item.subject,
        item.progress,
        dateLabel,
        false,
        true
      );
      const estW = estimateTextWidth(mLabel, 10, true) + 12;
      maxContentRightEdge = Math.max(maxContentRightEdge, cx + 12 + estW + 16);
    } else if (theme.labelPosition === "outside") {
      const labelText = formatBarExportLabel(
        item.subject,
        item.progress,
        dateLabel,
        isSummary,
        false
      );
      const estW = estimateTextWidth(labelText, 11, isSummary) + 12;
      maxContentRightEdge = Math.max(
        maxContentRightEdge,
        barX + barW + 8 + estW + 16
      );
    }
  });

  const width = Math.ceil(maxContentRightEdge);
  const tickDensity = getTickDensityMode(dayWidthPx);
  const today = toUtcDay(new Date());
  const todayOffset = diffUtcDays(rangeStart, today);
  const monthSpans = buildExportMonthSpans(
    rangeStart,
    totalDays,
    tableWidth,
    dayWidthPx
  );

  const defs: string[] = [];
  defs.push(
    `<marker id="svg-exp-arrow" markerWidth="${theme.arrowMarkerSize}" markerHeight="${theme.arrowMarkerSize}" refX="${theme.arrowMarkerSize - 1}" refY="${theme.arrowMarkerSize / 2}" orient="auto"><polygon points="0 0, ${theme.arrowMarkerSize} ${theme.arrowMarkerSize / 2}, 0 ${theme.arrowMarkerSize}" fill="${theme.arrowStroke}"/></marker>`
  );
  defs.push(
    `<clipPath id="exp-clip-title"><rect x="12" y="0" width="${Math.max(120, width - 175)}" height="${titleBarHeight}"/></clipPath>`
  );
  defs.push(
    `<clipPath id="exp-clip-subject"><rect x="0" y="${titleBarHeight}" width="${subjectColRight - 6}" height="${height - titleBarHeight}"/></clipPath>`
  );
  defs.push(
    `<clipPath id="exp-clip-status"><rect x="${subjectColRight + 4}" y="${titleBarHeight}" width="${statusColRight - subjectColRight - 8}" height="${height - titleBarHeight}"/></clipPath>`
  );
  monthSpans.forEach((span, idx) => {
    defs.push(
      `<clipPath id="exp-clip-month-${idx}"><rect x="${span.startX + 2}" y="${titleBarHeight}" width="${Math.max(1, span.widthPx - 4)}" height="22"/></clipPath>`
    );
  });
  rows.forEach((row, idx) => {
    const b = boundsById.get(row.item.id);
    if (!b || row.item.type === "MILESTONE") return;
    defs.push(
      `<clipPath id="exp-clip-bar-${idx}"><rect x="${b.left + 1}" y="${b.barY + 1}" width="${Math.max(1, b.width - 2)}" height="${Math.max(1, b.barH - 2)}" rx="2"/></clipPath>`
    );
  });

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Arial, Helvetica, sans-serif">`
  );
  parts.push(`<defs>${defs.join("")}</defs>`);
  parts.push(`<rect width="${width}" height="${height}" fill="#ffffff"/>`);

  // Header Banner
  parts.push(
    `<rect x="0" y="0" width="${width}" height="${titleBarHeight}" fill="#1a67a3"/>`
  );
  parts.push(
    `<g clip-path="url(#exp-clip-title)"><text x="16" y="29" fill="#ffffff" font-size="16" font-weight="bold">${escapeXml(
      projectName
    )} — Project Timeline</text></g>`
  );
  parts.push(
    `<text x="${width - 16}" y="28" text-anchor="end" fill="#e0f2fe" font-size="11">Diekspor: ${formatUtcDateString(
      today
    )}</text>`
  );

  // Table & Timeline Column Header
  parts.push(
    `<rect x="0" y="${titleBarHeight}" width="${width}" height="${headerHeight}" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1"/>`
  );
  parts.push(
    `<line x1="${tableWidth}" y1="${titleBarHeight + 22}" x2="${width}" y2="${titleBarHeight + 22}" stroke="#e2e8f0" stroke-width="1"/>`
  );
  parts.push(
    `<line x1="${subjectColRight}" y1="${titleBarHeight}" x2="${subjectColRight}" y2="${gridTop + rows.length * rowHeight}" stroke="#e2e8f0" stroke-width="1"/>`
  );
  parts.push(
    `<line x1="${statusColRight}" y1="${titleBarHeight}" x2="${statusColRight}" y2="${gridTop + rows.length * rowHeight}" stroke="#e2e8f0" stroke-width="1"/>`
  );
  parts.push(
    `<text x="12" y="${titleBarHeight + 28}" fill="#475569" font-size="11" font-weight="bold">SUBJECT</text>`
  );
  parts.push(
    `<text x="${subjectColRight + 8}" y="${titleBarHeight + 28}" fill="#475569" font-size="11" font-weight="bold">STATUS</text>`
  );
  parts.push(
    `<text x="${tableWidth - 12}" y="${titleBarHeight + 28}" text-anchor="end" fill="#475569" font-size="11" font-weight="bold">%</text>`
  );

  // Month spans in Tier 1 header
  monthSpans.forEach((span, idx) => {
    parts.push(
      `<line x1="${span.startX}" y1="${titleBarHeight}" x2="${span.startX}" y2="${titleBarHeight + 22}" stroke="#cbd5e1" stroke-width="1"/>`
    );
    const label =
      span.widthPx >= 56
        ? span.fullLabel
        : span.widthPx >= 32
          ? span.shortLabel
          : "";
    if (label) {
      parts.push(
        `<g clip-path="url(#exp-clip-month-${idx})"><text x="${span.startX + 6}" y="${titleBarHeight + 15}" fill="#334155" font-size="10" font-weight="bold">${label}</text></g>`
      );
    }
  });

  // Day ticks & vertical grid
  let lastTickRightX = -Infinity;
  for (let i = 0; i < totalDays; i++) {
    const day = addUtcDays(rangeStart, i);
    const x = tableWidth + i * dayWidthPx;
    const isWeekend = day.getUTCDay() === 0 || day.getUTCDay() === 6;
    const dayNum = day.getUTCDate();

    if (isWeekend) {
      parts.push(
        `<rect x="${x}" y="${gridTop}" width="${dayWidthPx}" height="${rows.length * rowHeight}" fill="#f1f5f9"/>`
      );
    }
    parts.push(
      `<line x1="${x}" y1="${titleBarHeight + 22}" x2="${x}" y2="${gridTop + rows.length * rowHeight}" stroke="#e2e8f0" stroke-width="1"/>`
    );

    const showDay =
      tickDensity === "DAY" ||
      (tickDensity === "WEEK" && (day.getUTCDay() === 1 || dayNum === 1)) ||
      (tickDensity === "MONTH" && (dayNum === 1 || dayNum === 15));
    const centerX = x + dayWidthPx / 2;
    if (showDay && centerX - 9 >= lastTickRightX + 3) {
      parts.push(
        `<text x="${centerX}" y="${titleBarHeight + 38}" text-anchor="middle" fill="#64748b" font-size="9">${dayNum}</text>`
      );
      lastTickRightX = centerX + 9;
    }
  }

  // Divider between table & timeline
  parts.push(
    `<line x1="${tableWidth}" y1="${titleBarHeight}" x2="${tableWidth}" y2="${gridTop + rows.length * rowHeight}" stroke="#94a3b8" stroke-width="1.5"/>`
  );

  // Table Row Backgrounds & Texts
  rows.forEach((row, index) => {
    const { item, depth, hasChildren } = row;
    const isSummary = hasChildren || item.type === "PHASE";
    const y = gridTop + index * rowHeight;
    const centerY = y + rowHeight / 2;

    if (isSummary) {
      parts.push(
        `<rect x="0" y="${y}" width="${tableWidth}" height="${rowHeight}" fill="#f8fafc"/>`
      );
    }
    parts.push(
      `<line x1="0" y1="${y + rowHeight}" x2="${width}" y2="${y + rowHeight}" stroke="#e2e8f0" stroke-width="1"/>`
    );

    const indentX = Math.min(12 + depth * 12, 110);
    const subjectText = truncateToFitWidth(
      item.subject,
      subjectColRight - indentX - 8,
      11,
      isSummary
    );
    parts.push(
      `<g clip-path="url(#exp-clip-subject)"><text x="${indentX}" y="${centerY + 4}" fill="#0f172a" font-size="11" font-weight="${
        isSummary ? "bold" : "normal"
      }">${escapeXml(subjectText)}</text></g>`
    );

    const statusText = truncateToFitWidth(
      STATUS_LABELS[item.status],
      statusColRight - subjectColRight - 14,
      10,
      false
    );
    parts.push(
      `<g clip-path="url(#exp-clip-status)"><text x="${subjectColRight + 8}" y="${centerY + 4}" fill="#475569" font-size="10">${escapeXml(
        statusText
      )}</text></g>`
    );

    parts.push(
      `<text x="${tableWidth - 12}" y="${centerY + 4}" fill="#334155" font-size="10" font-weight="600" text-anchor="end">${item.progress}%</text>`
    );
  });

  // Today marker
  if (todayOffset >= 0 && todayOffset < totalDays) {
    const todayX = tableWidth + todayOffset * dayWidthPx + dayWidthPx / 2;
    parts.push(
      `<line x1="${todayX}" y1="${gridTop}" x2="${todayX}" y2="${gridTop + rows.length * rowHeight}" stroke="#e11d48" stroke-width="2" stroke-dasharray="4 3"/>`
    );
  }

  // Dependency Arrows
  for (const rel of relations) {
    const from = boundsById.get(rel.predecessorId);
    const to = boundsById.get(rel.successorId);
    if (!from || !to) continue;
    const sx = from.left + from.width;
    const sy = from.centerY;
    const ex = to.left;
    const ey = to.centerY;
    const midX = sx + 10;
    const d =
      ex >= sx + 14
        ? `M ${sx} ${sy} L ${midX} ${sy} L ${midX} ${ey} L ${ex - 2} ${ey}`
        : `M ${sx} ${sy} L ${sx + 8} ${sy} L ${sx + 8} ${
            ey > sy ? sy + rowHeight / 2 : sy - rowHeight / 2
          } L ${ex - 10} ${
            ey > sy ? sy + rowHeight / 2 : sy - rowHeight / 2
          } L ${ex - 10} ${ey} L ${ex - 2} ${ey}`;
    parts.push(
      `<path d="${d}" fill="none" stroke="${theme.arrowStroke}" stroke-width="${theme.arrowStrokeWidth}" marker-end="url(#svg-exp-arrow)"/>`
    );
  }

  // Bars & Milestones
  rows.forEach((row, index) => {
    const { item } = row;
    const bounds = boundsById.get(item.id);
    if (!bounds) return;

    const paletteKey = theme.resolvedPalette[item.type];
    const hex = SWATCH_HEX_COLORS[paletteKey];

    if (item.type === "MILESTONE") {
      const cx = bounds.left + dayWidthPx / 2;
      const cy = bounds.centerY;
      const milestoneLabel = formatBarExportLabel(
        item.subject,
        item.progress,
        bounds.dateLabel,
        false,
        true
      );
      parts.push(
        `<polygon points="${cx},${cy - 7} ${cx + 7},${cy} ${cx},${cy + 7} ${cx - 7},${cy}" fill="${hex.fill}" stroke="${hex.border}" stroke-width="2"/>`
      );
      const pillW = estimateTextWidth(milestoneLabel, 10, true) + 8;
      parts.push(
        `<rect x="${cx + 9}" y="${cy - 8}" width="${pillW}" height="15" rx="3" fill="#ffffff" fill-opacity="0.92"/>`
      );
      parts.push(
        `<text x="${cx + 12}" y="${cy + 3.5}" fill="#0f172a" font-size="10" font-weight="bold">${escapeXml(
          milestoneLabel
        )}</text>`
      );
      return;
    }

    const progW = Math.round((bounds.width * item.progress) / 100);
    parts.push(
      `<rect x="${bounds.left}" y="${bounds.barY}" width="${bounds.width}" height="${bounds.barH}" rx="3" fill="${hex.fill}" stroke="${hex.border}" stroke-width="1.5"/>`
    );
    if (progW > 0) {
      parts.push(
        `<g clip-path="url(#exp-clip-bar-${index})"><rect x="${bounds.left}" y="${bounds.barY}" width="${progW}" height="${bounds.barH}" fill="${hex.progress}" opacity="0.45"/></g>`
      );
    }

    const labelText = formatBarExportLabel(
      item.subject,
      item.progress,
      bounds.dateLabel,
      bounds.isSummary,
      false
    );

    if (theme.labelPosition === "outside") {
      const labelX = bounds.left + bounds.width + 8;
      const pillW = estimateTextWidth(labelText, 11, bounds.isSummary) + 8;
      parts.push(
        `<rect x="${labelX - 3}" y="${bounds.centerY - 8}" width="${pillW}" height="15" rx="3" fill="#ffffff" fill-opacity="0.92"/>`
      );
      parts.push(
        `<text x="${labelX}" y="${bounds.centerY + 4}" fill="#0f172a" font-size="11" font-weight="${
          bounds.isSummary ? "bold" : "normal"
        }">${escapeXml(labelText)}</text>`
      );
    } else if (bounds.width >= 32) {
      const clippedLabel = truncateToFitWidth(
        labelText,
        bounds.width - 10,
        10,
        true
      );
      if (clippedLabel) {
        parts.push(
          `<g clip-path="url(#exp-clip-bar-${index})"><text x="${bounds.left + 6}" y="${bounds.centerY + 3.5}" fill="${hex.text}" font-size="10" font-weight="600">${escapeXml(
            clippedLabel
          )}</text></g>`
        );
      }
    }
  });

  parts.push("</svg>");
  return { svg: parts.join(""), width, height };
}
