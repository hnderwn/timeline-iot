import { describe, expect, it } from "vitest";
import { getGanttVisualTheme } from "@/lib/gantt/theme-presets";

describe("gantt theme-presets", () => {
  it("increases arrow strokeWidth and bar heights across thin, normal, and thick", () => {
    const thin = getGanttVisualTheme({ contrast: "default", thickness: "thin" });
    const normal = getGanttVisualTheme({ contrast: "default", thickness: "normal" });
    const thick = getGanttVisualTheme({ contrast: "default", thickness: "thick" });

    expect(thin.arrowStrokeWidth).toBeLessThan(normal.arrowStrokeWidth);
    expect(normal.arrowStrokeWidth).toBeLessThan(thick.arrowStrokeWidth);
    expect(thin.taskBarHeight).toBeLessThan(normal.taskBarHeight);
    expect(normal.taskBarHeight).toBeLessThan(thick.taskBarHeight);
    expect(thin.phaseBarHeight).toBeGreaterThanOrEqual(thin.taskBarHeight);
    expect(normal.phaseBarHeight).toBeGreaterThanOrEqual(normal.taskBarHeight);
    expect(thick.phaseBarHeight).toBeGreaterThanOrEqual(thick.taskBarHeight);
  });

  it("provides distinct arrow strokes and bar classes for soft, default, and bold contrast", () => {
    const soft = getGanttVisualTheme({ contrast: "soft", thickness: "normal" });
    const def = getGanttVisualTheme({ contrast: "default", thickness: "normal" });
    const bold = getGanttVisualTheme({ contrast: "bold", thickness: "normal" });

    expect(soft.arrowStroke).not.toBe(bold.arrowStroke);
    expect(soft.taskBarClass).toContain("text-sky-950");
    expect(def.taskBarClass).toContain("text-white");
    expect(bold.taskBarClass).toContain("bg-blue-700");
  });
});
