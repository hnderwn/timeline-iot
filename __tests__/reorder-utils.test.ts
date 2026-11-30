import { describe, expect, it } from "vitest";
import { computeTreeReorder } from "@/lib/gantt/reorder-utils";

describe("computeTreeReorder (Table Drag & Drop)", () => {
  const nodes = [
    { id: "p1", parentId: null, position: 1 },
    { id: "t1", parentId: "p1", position: 1 },
    { id: "t2", parentId: "p1", position: 2 },
    { id: "p2", parentId: null, position: 2 },
    { id: "t3", parentId: null, position: 3 },
  ];

  it("reorders sibling before another sibling within the same parent", () => {
    const patches = computeTreeReorder(nodes, "t2", "t1", "before");
    expect(patches).toEqual([
      { id: "t2", parentId: "p1", position: 1 },
      { id: "t1", parentId: "p1", position: 2 },
    ]);
  });

  it("nests a root item inside a Summary Task (parent)", () => {
    const patches = computeTreeReorder(nodes, "t3", "p1", "inside");
    expect(patches).toEqual([
      { id: "t3", parentId: "p1", position: 3 },
    ]);
  });

  it("promotes a nested child to root after another root item", () => {
    const patches = computeTreeReorder(nodes, "t1", "p2", "after");
    expect(patches).toEqual([
      { id: "t1", parentId: null, position: 3 },
      { id: "t3", parentId: null, position: 4 },
      { id: "t2", parentId: "p1", position: 1 },
    ]);
  });

  it("rejects dropping a parent inside or relative to its own descendant", () => {
    expect(computeTreeReorder(nodes, "p1", "t1", "inside")).toBeNull();
    expect(computeTreeReorder(nodes, "p1", "t2", "after")).toBeNull();
    expect(computeTreeReorder(nodes, "t1", "t1", "before")).toBeNull();
  });
});
