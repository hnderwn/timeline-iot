import { describe, expect, it } from "vitest";
import {
  COLOR_SWATCHES,
  DEFAULT_TYPE_PALETTE,
  normalizeTypePalette,
  SWATCH_KEYS,
} from "@/lib/gantt/type-palette";
import { getGanttVisualTheme } from "@/lib/gantt/theme-presets";

describe("type-palette (Color Palette for Work Package Types)", () => {
  it("provides full contrast styles for all 8 color swatches", () => {
    for (const key of SWATCH_KEYS) {
      const swatch = COLOR_SWATCHES[key];
      expect(swatch.badgeClass).toBeTruthy();
      expect(swatch.dotClass).toBeTruthy();
      expect(swatch.contrast.soft.barClass).toBeTruthy();
      expect(swatch.contrast.default.barClass).toBeTruthy();
      expect(swatch.contrast.bold.barClass).toBeTruthy();
    }
  });

  it("normalizes partial or invalid palettes safely back to defaults", () => {
    const normalized = normalizeTypePalette({
      PHASE: "indigo",
      TASK: "invalid-color" as never,
    });

    expect(normalized).toEqual({
      PHASE: "indigo",
      TASK: DEFAULT_TYPE_PALETTE.TASK,
      MILESTONE: DEFAULT_TYPE_PALETTE.MILESTONE,
      BUG: DEFAULT_TYPE_PALETTE.BUG,
    });
  });

  it("applies custom typePalette into getGanttVisualTheme", () => {
    const theme = getGanttVisualTheme({
      contrast: "bold",
      thickness: "thick",
      typePalette: {
        PHASE: "violet",
        TASK: "emerald",
        MILESTONE: "orange",
        BUG: "rose",
      },
    });

    expect(theme.phaseBarClass).toContain("bg-violet-700");
    expect(theme.taskBarClass).toContain("bg-emerald-700");
    expect(theme.milestoneClass).toContain("bg-orange-600");
    expect(theme.bugBarClass).toContain("bg-rose-700");
  });
});
