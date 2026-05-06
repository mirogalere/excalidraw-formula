import { describe, expect, it } from "vitest";
import { buildContainmentIndex } from "../src/scope/containment.js";
import { SceneElement } from "../src/types.js";

describe("ContainmentIndex", () => {
  it("returns empty for a text outside any container", () => {
    const elements: SceneElement[] = [
      {
        kind: "text",
        id: "t",
        text: "",
        source: null,
        containerId: null,
        bbox: { x: 0, y: 0, width: 10, height: 10 },
      },
    ];
    const idx = buildContainmentIndex(elements);
    expect(idx.ancestorsOf("t")).toEqual([]);
  });

  it("orders ancestors innermost-first", () => {
    const elements: SceneElement[] = [
      {
        kind: "container",
        shape: "rectangle",
        id: "outer",
        bbox: { x: 0, y: 0, width: 1000, height: 1000 },
      },
      {
        kind: "container",
        shape: "rectangle",
        id: "middle",
        bbox: { x: 50, y: 50, width: 500, height: 500 },
      },
      {
        kind: "container",
        shape: "rectangle",
        id: "inner",
        bbox: { x: 100, y: 100, width: 100, height: 100 },
      },
      {
        kind: "text",
        id: "t",
        text: "",
        source: null,
        containerId: null,
        bbox: { x: 110, y: 110, width: 20, height: 10 },
      },
    ];
    const idx = buildContainmentIndex(elements);
    expect(idx.ancestorsOf("t")).toEqual(["inner", "middle", "outer"]);
  });

  it("includes containerId-bound container even if geometry doesn't match", () => {
    // Edge case: text bound to a container but bbox slightly outside
    const elements: SceneElement[] = [
      {
        kind: "container",
        shape: "rectangle",
        id: "C",
        bbox: { x: 0, y: 0, width: 50, height: 50 },
      },
      {
        kind: "text",
        id: "t",
        text: "",
        source: null,
        containerId: "C",
        bbox: { x: 60, y: 60, width: 5, height: 5 },
      },
    ];
    const idx = buildContainmentIndex(elements);
    expect(idx.ancestorsOf("t")).toContain("C");
  });
});
