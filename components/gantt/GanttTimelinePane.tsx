"use client";

import React, { useMemo, useState } from "react";
import {
  addUtcDays,
  diffUtcDays,
  formatCompactDateRange,
  formatUtcDateString,
  toUtcDay,
} from "@/lib/scheduler/date-utils";
import {
  computeBarGeometry,
  getTickDensityMode,
  type FlattenedTreeRow,
} from "@/lib/gantt/tree-utils";
import {
  getGanttVisualTheme,
  type GanttVisualSettings,
} from "@/lib/gantt/theme-presets";
import type {
  WorkPackageRelationItem,
  WorkPackageRowItem,
} from "@/lib/types/timeline";
import { cn } from "@/lib/utils";

interface DragSession {
  id: string;
  mode: "move" | "resize-left" | "resize-right";
  initialClientX: number;
  origStart: Date;
  origDue: Date;
  isMilestone: boolean;
  deltaDays: number;
}

interface GanttTimelinePaneProps {
  rows: FlattenedTreeRow<WorkPackageRowItem>[];
  relations: WorkPackageRelationItem[];
  rangeStart: Date;
  totalDays: number;
  dayWidthPx: number;
  rowHeight: number;
  headerHeight: number;
  canEdit: boolean;
  selectedId: string | null;
  highlightedRelationTargetId: string | null;
  visualSettings: GanttVisualSettings;
  onSelect: (id: string) => void;
  onCommitDates: (
    id: string,
    startDate: string,
    dueDate: string
  ) => Promise<void>;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onScroll: () => void;
}

const MONTH_NAMES_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

/**
 * @description Panel kanan Split-View Gantt berisi kalender timeline, bar interaktif (drag/resize), panah SVG dependensi, dan Today marker
 * @param {GanttTimelinePaneProps} props - Data baris tree, relasi, konfigurasi zoom, dan handler interaksi
 * @returns {JSX.Element} Canvas timeline Gantt
 */
export function GanttTimelinePane({
  rows,
  relations,
  rangeStart,
  totalDays,
  dayWidthPx,
  rowHeight,
  headerHeight,
  canEdit,
  selectedId,
  highlightedRelationTargetId,
  visualSettings,
  onSelect,
  onCommitDates,
  scrollRef,
  onScroll,
}: GanttTimelinePaneProps) {
  const theme = useMemo(
    () => getGanttVisualTheme(visualSettings),
    [visualSettings]
  );
  const tickDensity = getTickDensityMode(dayWidthPx);
  const totalWidth = totalDays * dayWidthPx;
  const canvasWidth =
    theme.labelPosition === "outside" ? totalWidth + 320 : totalWidth + 160;
  const bodyHeight = Math.max(rows.length * rowHeight, 320);

  const relationFocus = useMemo(() => {
    if (!highlightedRelationTargetId) return null;
    const nodeIds = new Set<string>([highlightedRelationTargetId]);
    const relationIds = new Set<string>();
    for (const rel of relations) {
      if (
        rel.predecessorId === highlightedRelationTargetId ||
        rel.successorId === highlightedRelationTargetId
      ) {
        relationIds.add(rel.id);
        nodeIds.add(rel.predecessorId);
        nodeIds.add(rel.successorId);
      }
    }
    return { nodeIds, relationIds };
  }, [highlightedRelationTargetId, relations]);

  const [drag, setDrag] = useState<DragSession | null>(null);

  const days = useMemo(() => {
    const result: Date[] = [];
    for (let i = 0; i < totalDays; i++) {
      result.push(addUtcDays(rangeStart, i));
    }
    return result;
  }, [rangeStart, totalDays]);

  const monthSpans = useMemo(() => {
    const spans: Array<{ key: string; label: string; days: number }> = [];
    for (const day of days) {
      const key = `${day.getUTCFullYear()}-${day.getUTCMonth()}`;
      const label = `${MONTH_NAMES_SHORT[day.getUTCMonth()]} ${day.getUTCFullYear()}`;
      const last = spans[spans.length - 1];
      if (last && last.key === key) {
        last.days += 1;
      } else {
        spans.push({ key, label, days: 1 });
      }
    }
    return spans;
  }, [days]);

  const today = toUtcDay(new Date());
  const todayOffsetDays = diffUtcDays(rangeStart, today);
  const showTodayMarker = todayOffsetDays >= 0 && todayOffsetDays < totalDays;
  const todayLeftPx = todayOffsetDays * dayWidthPx + dayWidthPx / 2;

  const draggedDescendantIds = useMemo(() => {
    const descendants = new Set<string>();
    if (!drag || drag.mode !== "move") return descendants;

    const childrenByParent = new Map<string, string[]>();
    for (const r of rows) {
      if (r.item.parentId) {
        const list = childrenByParent.get(r.item.parentId) ?? [];
        list.push(r.item.id);
        childrenByParent.set(r.item.parentId, list);
      }
    }

    const stack = [...(childrenByParent.get(drag.id) ?? [])];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (descendants.has(id)) continue;
      descendants.add(id);
      stack.push(...(childrenByParent.get(id) ?? []));
    }
    return descendants;
  }, [drag, rows]);

  const getEffectiveDates = (
    item: WorkPackageRowItem
  ): { start: Date | null; due: Date | null } => {
    if (drag && drag.id === item.id) {
      if (drag.mode === "move") {
        return {
          start: addUtcDays(drag.origStart, drag.deltaDays),
          due: addUtcDays(drag.origDue, drag.deltaDays),
        };
      }
      if (drag.mode === "resize-left") {
        const candidate = addUtcDays(drag.origStart, drag.deltaDays);
        const clamped =
          candidate.getTime() > drag.origDue.getTime() ? drag.origDue : candidate;
        return { start: clamped, due: drag.origDue };
      }
      if (drag.mode === "resize-right") {
        const candidate = addUtcDays(drag.origDue, drag.deltaDays);
        const clamped =
          candidate.getTime() < drag.origStart.getTime()
            ? drag.origStart
            : candidate;
        return { start: drag.origStart, due: clamped };
      }
    }

    if (drag && drag.mode === "move" && draggedDescendantIds.has(item.id)) {
      return {
        start: item.startDate
          ? addUtcDays(toUtcDay(item.startDate), drag.deltaDays)
          : null,
        due: item.dueDate
          ? addUtcDays(toUtcDay(item.dueDate), drag.deltaDays)
          : null,
      };
    }

    return {
      start: item.startDate ? toUtcDay(item.startDate) : null,
      due: item.dueDate ? toUtcDay(item.dueDate) : null,
    };
  };

  // Hitung koordinat setiap baris untuk menggambar panah SVG dependensi
  const barBoundsById = useMemo(() => {
    const map = new Map<
      string,
      { rowIndex: number; left: number; width: number; centerY: number }
    >();
    rows.forEach((row, index) => {
      const { start, due } = getEffectiveDates(row.item);
      const effectiveStart = start ?? due;
      const effectiveDue = due ?? start;
      if (!effectiveStart || !effectiveDue) return;
      const geom = computeBarGeometry(
        effectiveStart,
        effectiveDue,
        rangeStart,
        dayWidthPx
      );
      map.set(row.item.id, {
        rowIndex: index,
        left: geom.left,
        width: row.item.type === "MILESTONE" ? Math.max(20, dayWidthPx) : geom.width,
        centerY: index * rowHeight + rowHeight / 2,
      });
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, rangeStart, dayWidthPx, rowHeight, drag]);

  function startPointerInteraction(
    event: React.PointerEvent,
    item: WorkPackageRowItem,
    hasChildren: boolean,
    mode: DragSession["mode"]
  ) {
    event.stopPropagation();
    if (!canEdit) {
      onSelect(item.id);
      return;
    }

    const start = item.startDate
      ? toUtcDay(item.startDate)
      : item.dueDate
        ? toUtcDay(item.dueDate)
        : null;
    const due = item.dueDate
      ? toUtcDay(item.dueDate)
      : item.startDate
        ? toUtcDay(item.startDate)
        : null;
    if (!start || !due) {
      onSelect(item.id);
      return;
    }

    const effectiveMode: DragSession["mode"] =
      item.type === "MILESTONE" || hasChildren ? "move" : mode;

    const session: DragSession = {
      id: item.id,
      mode: effectiveMode,
      initialClientX: event.clientX,
      origStart: start,
      origDue: due,
      isMilestone: item.type === "MILESTONE",
      deltaDays: 0,
    };
    setDrag(session);

    const handleMove = (moveEvent: PointerEvent) => {
      const deltaDays = Math.round(
        (moveEvent.clientX - session.initialClientX) / dayWidthPx
      );
      setDrag((prev) => (prev ? { ...prev, deltaDays } : null));
    };

    const handleUp = async (upEvent: PointerEvent) => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);

      const finalDelta = Math.round(
        (upEvent.clientX - session.initialClientX) / dayWidthPx
      );
      setDrag(null);

      if (finalDelta === 0) {
        onSelect(item.id);
        return;
      }

      let nextStart = session.origStart;
      let nextDue = session.origDue;
      if (session.mode === "move") {
        nextStart = addUtcDays(session.origStart, finalDelta);
        nextDue = addUtcDays(session.origDue, finalDelta);
      } else if (session.mode === "resize-left") {
        const candidate = addUtcDays(session.origStart, finalDelta);
        nextStart =
          candidate.getTime() > session.origDue.getTime()
            ? session.origDue
            : candidate;
      } else if (session.mode === "resize-right") {
        const candidate = addUtcDays(session.origDue, finalDelta);
        nextDue =
          candidate.getTime() < session.origStart.getTime()
            ? session.origStart
            : candidate;
      }

      await onCommitDates(
        item.id,
        formatUtcDateString(nextStart),
        formatUtcDateString(nextDue)
      );
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  }

  return (
    <div
      ref={scrollRef}
      onScroll={onScroll}
      className="relative flex-1 overflow-auto bg-white select-none"
    >
      <div style={{ width: canvasWidth }} className="relative min-w-full">
        {/* Sticky Timeline Header */}
        <div
          style={{ height: headerHeight }}
          className="sticky top-0 z-40 flex flex-col border-b border-slate-200 bg-slate-50 shadow-[0_1px_0_0_#e2e8f0]"
        >
          {/* Tier 1: Months */}
          <div className="flex h-6 border-b border-slate-200">
            {monthSpans.map((span) => (
              <div
                key={span.key}
                style={{ width: span.days * dayWidthPx }}
                className="shrink-0 truncate border-r border-slate-200 px-2 text-[11px] font-semibold leading-6 text-slate-600"
              >
                {span.label}
              </div>
            ))}
          </div>

          {/* Tier 2: Days / Ticks */}
          <div className="flex flex-1">
            {days.map((day, index) => {
              const isWeekend =
                day.getUTCDay() === 0 || day.getUTCDay() === 6;
              const isToday = day.getTime() === today.getTime();
              const dayNum = day.getUTCDate();
              const showLabel =
                tickDensity === "DAY" ||
                (tickDensity === "WEEK" &&
                  (day.getUTCDay() === 1 || dayNum === 1)) ||
                (tickDensity === "MONTH" && (dayNum === 1 || dayNum === 15));

              return (
                <div
                  key={index}
                  style={{ width: dayWidthPx }}
                  className={cn(
                    "flex shrink-0 items-center justify-center border-r border-slate-100 text-[10px] font-medium",
                    isWeekend ? "bg-slate-100/70 text-slate-400" : "text-slate-500",
                    isToday && "bg-rose-50 font-bold text-rose-600"
                  )}
                >
                  {showLabel ? dayNum : ""}
                </div>
              );
            })}
          </div>
        </div>

        {/* Timeline Grid & Bars */}
        <div style={{ height: bodyHeight }} className="relative z-0">
          {/* Vertical Day Columns & Weekend Shading */}
          <div className="pointer-events-none absolute inset-0 flex">
            {days.map((day, index) => {
              const isWeekend =
                day.getUTCDay() === 0 || day.getUTCDay() === 6;
              return (
                <div
                  key={index}
                  style={{ width: dayWidthPx }}
                  className={cn(
                    "h-full shrink-0 border-r",
                    theme.gridBorderClass,
                    isWeekend && theme.weekendBgClass
                  )}
                />
              );
            })}
          </div>

          {/* Horizontal Row Dividers */}
          <div className="pointer-events-none absolute inset-0">
            {rows.map((row) => (
              <div
                key={row.item.id}
                style={{ height: rowHeight }}
                className={cn(
                  "border-b",
                  theme.gridBorderClass,
                  selectedId === row.item.id && theme.selectedRowBgClass
                )}
              />
            ))}
          </div>

          {/* Today Vertical Line */}
          {showTodayMarker && (
            <div
              style={{ left: todayLeftPx }}
              className={cn(
                "pointer-events-none absolute bottom-0 top-0 z-10",
                theme.todayLineWidthClass,
                theme.todayLineColorClass
              )}
            />
          )}

          {/* SVG Dependency Arrows Layer */}
          <svg
            width={totalWidth}
            height={bodyHeight}
            className="pointer-events-none absolute inset-0 z-10"
          >
            <defs>
              <marker
                id="gantt-arrow"
                markerWidth={theme.arrowMarkerSize}
                markerHeight={theme.arrowMarkerSize}
                refX={theme.arrowMarkerSize - 1}
                refY={theme.arrowMarkerSize / 2}
                orient="auto"
              >
                <polygon
                  points={`0 0, ${theme.arrowMarkerSize} ${theme.arrowMarkerSize / 2}, 0 ${theme.arrowMarkerSize}`}
                  fill={theme.arrowStroke}
                />
              </marker>
              <marker
                id="gantt-arrow-highlight"
                markerWidth={theme.arrowMarkerSize + 1}
                markerHeight={theme.arrowMarkerSize + 1}
                refX={theme.arrowMarkerSize}
                refY={(theme.arrowMarkerSize + 1) / 2}
                orient="auto"
              >
                <polygon
                  points={`0 0, ${theme.arrowMarkerSize + 1} ${(theme.arrowMarkerSize + 1) / 2}, 0 ${theme.arrowMarkerSize + 1}`}
                  fill="#ea580c"
                />
              </marker>
            </defs>
            {relations.map((rel) => {
              const from = barBoundsById.get(rel.predecessorId);
              const to = barBoundsById.get(rel.successorId);
              if (!from || !to) return null;

              const isHighlightedRel =
                relationFocus?.relationIds.has(rel.id) ?? false;
              const isDimmedRel =
                relationFocus !== null && !isHighlightedRel;

              const startX = from.left + from.width;
              const startY = from.centerY;
              const endX = to.left;
              const endY = to.centerY;
              const midX = startX + 10;

              let pathD: string;
              if (endX >= startX + 14) {
                pathD = `M ${startX} ${startY} L ${midX} ${startY} L ${midX} ${endY} L ${endX - 2} ${endY}`;
              } else {
                const dropY =
                  endY > startY ? startY + rowHeight / 2 : startY - rowHeight / 2;
                pathD = `M ${startX} ${startY} L ${startX + 8} ${startY} L ${startX + 8} ${dropY} L ${endX - 10} ${dropY} L ${endX - 10} ${endY} L ${endX - 2} ${endY}`;
              }

              return (
                <path
                  key={rel.id}
                  d={pathD}
                  fill="none"
                  stroke={isHighlightedRel ? "#ea580c" : theme.arrowStroke}
                  strokeWidth={
                    isHighlightedRel
                      ? theme.arrowStrokeWidth + 1.25
                      : theme.arrowStrokeWidth
                  }
                  opacity={isDimmedRel ? 0.15 : 1}
                  strokeLinejoin="round"
                  markerEnd={
                    isHighlightedRel
                      ? "url(#gantt-arrow-highlight)"
                      : "url(#gantt-arrow)"
                  }
                />
              );
            })}
          </svg>

          {/* Task / Phase / Milestone Bars */}
          {rows.map((row, index) => {
            const { item, hasChildren } = row;
            const { start, due } = getEffectiveDates(item);
            const effectiveStart = start ?? due;
            const effectiveDue = due ?? start;
            if (!effectiveStart || !effectiveDue) return null;

            const geom = computeBarGeometry(
              effectiveStart,
              effectiveDue,
              rangeStart,
              dayWidthPx
            );
            const dateRangeLabel = formatCompactDateRange(
              effectiveStart,
              effectiveDue
            );
            const topOffset = index * rowHeight;
            const isSelected = selectedId === item.id;
            const isDragging = drag?.id === item.id;
            const isRelationNode = relationFocus?.nodeIds.has(item.id) ?? false;
            const isDimmedNode = relationFocus !== null && !isRelationNode;

            if (item.type === "MILESTONE") {
              const centerLeft = geom.left + dayWidthPx / 2;
              return (
                <div
                  key={item.id}
                  style={{ top: topOffset, height: rowHeight, left: centerLeft - 10 }}
                  onPointerDown={(e) =>
                    startPointerInteraction(e, item, hasChildren, "move")
                  }
                  className={cn(
                    "absolute z-20 flex items-center gap-2 transition-opacity",
                    isDimmedNode && "opacity-25",
                    canEdit && !hasChildren ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
                  )}
                  title={`${item.subject} (${formatUtcDateString(effectiveDue)})`}
                >
                  <div
                    className={cn(
                      "rotate-45 rounded-[2px] shadow-sm transition",
                      theme.milestoneSizeClass,
                      theme.milestoneClass,
                      item.status === "BLOCKED" && "ring-2 ring-rose-500",
                      isRelationNode && "ring-2 ring-orange-500 ring-offset-1",
                      isSelected && "ring-2 ring-[#1A67A3] ring-offset-1"
                    )}
                  />
                  <span className="whitespace-nowrap text-[11px] font-semibold text-slate-800">
                    {item.subject}{" "}
                    <span className="font-normal text-slate-500">
                      ({dateRangeLabel})
                    </span>
                  </span>
                  {isDragging && (
                    <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-white shadow">
                      {formatUtcDateString(effectiveDue)}
                    </span>
                  )}
                </div>
              );
            }

            if (hasChildren || item.type === "PHASE") {
              const phaseTop = topOffset + Math.round((rowHeight - theme.phaseBarHeight) / 2);
              const summaryColorClass =
                item.type === "PHASE"
                  ? theme.phaseBarClass
                  : item.type === "BUG"
                    ? theme.bugBarClass
                    : theme.taskBarClass;
              const summaryProgressClass =
                item.type === "PHASE"
                  ? theme.phaseProgressClass
                  : item.type === "BUG"
                    ? theme.bugProgressClass
                    : theme.taskProgressClass;
              return (
                <div
                  key={item.id}
                  style={{
                    top: phaseTop,
                    left: geom.left,
                    width: Math.max(geom.width, 16),
                    height: theme.phaseBarHeight,
                  }}
                  onPointerDown={(e) =>
                    startPointerInteraction(e, item, hasChildren, "move")
                  }
                  title={`${item.subject} (${
                    hasChildren
                      ? "Summary Task — geser untuk memindahkan seluruh sub-task"
                      : "Summary Task"
                  }: ${formatUtcDateString(effectiveStart)} → ${formatUtcDateString(
                    effectiveDue
                  )}, ${item.progress}%)`}
                  className={cn(
                    "group absolute z-20 rounded-sm shadow-sm transition-opacity",
                    theme.barBorderClass,
                    summaryColorClass,
                    canEdit
                      ? "cursor-grab active:cursor-grabbing"
                      : "cursor-pointer",
                    isDimmedNode && "opacity-25",
                    isRelationNode && "ring-2 ring-orange-500 ring-offset-1",
                    isSelected && "ring-2 ring-[#1A67A3] ring-offset-1"
                  )}
                >
                  <div className="relative h-full w-full overflow-hidden rounded-sm">
                    <div
                      style={{ width: `${item.progress}%` }}
                      className={cn(
                        "h-full transition-all",
                        summaryProgressClass
                      )}
                    />
                  </div>
                  {canEdit && !hasChildren && (
                    <div
                      onPointerDown={(e) =>
                        startPointerInteraction(e, item, hasChildren, "resize-left")
                      }
                      className="absolute bottom-0 left-0 top-0 z-30 w-2 cursor-ew-resize rounded-l hover:bg-white/30"
                    />
                  )}
                  {theme.labelPosition === "outside" ? (
                    <span className="pointer-events-none absolute left-full top-1/2 z-10 ml-2 -translate-y-1/2 whitespace-nowrap text-[11px] font-semibold text-slate-800">
                      {item.subject}{" "}
                      <span className="font-normal text-slate-500">
                        ({item.progress}% · {dateRangeLabel})
                      </span>
                    </span>
                  ) : (
                    <span className="pointer-events-none absolute inset-0 flex items-center truncate px-2 text-[10px] font-semibold">
                      {item.subject} ({item.progress}% · {dateRangeLabel})
                    </span>
                  )}
                  {canEdit && !hasChildren && (
                    <div
                      onPointerDown={(e) =>
                        startPointerInteraction(e, item, hasChildren, "resize-right")
                      }
                      className="absolute bottom-0 right-0 top-0 z-30 w-2 cursor-ew-resize rounded-r hover:bg-white/30"
                    />
                  )}
                  {isDragging && (
                    <div className="pointer-events-none absolute -top-6 left-0 whitespace-nowrap rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-medium text-white shadow">
                      {formatUtcDateString(effectiveStart)} →{" "}
                      {formatUtcDateString(effectiveDue)}
                    </div>
                  )}
                </div>
              );
            }

            const barColorClass =
              item.type === "BUG" ? theme.bugBarClass : theme.taskBarClass;
            const barProgressClass =
              item.type === "BUG"
                ? theme.bugProgressClass
                : theme.taskProgressClass;

            const taskTop = topOffset + Math.round((rowHeight - theme.taskBarHeight) / 2);

            return (
              <div
                key={item.id}
                style={{
                  top: taskTop,
                  left: geom.left,
                  width: Math.max(geom.width, 18),
                  height: theme.taskBarHeight,
                }}
                onPointerDown={(e) =>
                  startPointerInteraction(e, item, hasChildren, "move")
                }
                className={cn(
                  "group absolute z-20 flex items-center rounded shadow-sm transition-all",
                  theme.barBorderClass,
                  barColorClass,
                  isDimmedNode && "opacity-25",
                  isRelationNode && "ring-2 ring-orange-500 ring-offset-1",
                  canEdit
                    ? "cursor-grab active:cursor-grabbing"
                    : "cursor-pointer",
                  isSelected && "ring-2 ring-sky-400 ring-offset-1"
                )}
                title={`${item.subject} (${formatUtcDateString(
                  effectiveStart
                )} → ${formatUtcDateString(effectiveDue)})`}
              >
                {/* Progress Fill */}
                <div className="pointer-events-none absolute inset-0 overflow-hidden rounded">
                  <div
                    style={{ width: `${item.progress}%` }}
                    className={cn(
                      "h-full transition-all",
                      barProgressClass
                    )}
                  />
                </div>

                {/* Left Resize Handle */}
                {canEdit && (
                  <div
                    onPointerDown={(e) =>
                      startPointerInteraction(e, item, hasChildren, "resize-left")
                    }
                    className="absolute bottom-0 left-0 top-0 z-30 w-2 cursor-ew-resize rounded-l hover:bg-white/30"
                  />
                )}

                {theme.labelPosition === "outside" ? (
                  <span className="pointer-events-none absolute left-full top-1/2 z-10 ml-2 flex -translate-y-1/2 items-center gap-1 whitespace-nowrap text-[11px] font-medium text-slate-800">
                    {item.status === "DONE" && (
                      <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-emerald-500 ring-1 ring-emerald-700" />
                    )}
                    {item.status === "BLOCKED" && (
                      <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-rose-500 ring-1 ring-rose-700" />
                    )}
                    <span>{item.subject}</span>
                    <span className="text-[10px] font-normal text-slate-500">
                      ({dateRangeLabel})
                    </span>
                  </span>
                ) : (
                  <span className="pointer-events-none relative z-10 flex items-center gap-1 truncate px-2 text-[11px] font-medium">
                    {item.status === "DONE" && (
                      <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-emerald-300 ring-1 ring-emerald-700" />
                    )}
                    {item.status === "BLOCKED" && (
                      <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-rose-300 ring-1 ring-rose-700" />
                    )}
                    <span className="truncate">
                      {item.subject} ({dateRangeLabel})
                    </span>
                  </span>
                )}

                {/* Right Resize Handle */}
                {canEdit && (
                  <div
                    onPointerDown={(e) =>
                      startPointerInteraction(e, item, hasChildren, "resize-right")
                    }
                    className="absolute bottom-0 right-0 top-0 z-30 w-2 cursor-ew-resize rounded-r hover:bg-white/30"
                  />
                )}

                {isDragging && (
                  <div className="pointer-events-none absolute -top-6 left-0 whitespace-nowrap rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-medium text-white shadow">
                    {formatUtcDateString(effectiveStart)} →{" "}
                    {formatUtcDateString(effectiveDue)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
