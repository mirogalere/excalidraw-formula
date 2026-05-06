import { describe, expect, it } from "vitest";
import { normalizeScene } from "../src/normalize.js";
import type { ExcalidrawElementSubset } from "../src/types.js";

describe("normalizeScene", () => {
  it("turns rectangles into containers and text into text", () => {
    const els: ExcalidrawElementSubset[] = [
      {
        id: "r",
        type: "rectangle",
        x: 0,
        y: 0,
        width: 100,
        height: 100,
      },
      {
        id: "t",
        type: "text",
        x: 10,
        y: 10,
        width: 50,
        height: 20,
        text: "a = 1",
        containerId: null,
      },
    ];
    const scene = normalizeScene(els, {});
    expect(scene.elements).toHaveLength(2);
    expect(scene.elements[0]!.kind).toBe("container");
    expect(scene.elements[1]!.kind).toBe("text");
  });

  it("recovers source from customData if present", () => {
    const els: ExcalidrawElementSubset[] = [
      {
        id: "t",
        type: "text",
        x: 0,
        y: 0,
        width: 50,
        height: 20,
        text: "5", // displayed (rendered) value
        containerId: null,
        customData: {
          __formulas__: { version: 1, source: "=$a + $b" },
        },
      },
    ];
    const scene = normalizeScene(els, {});
    const t = scene.elements[0]!;
    if (t.kind === "text") {
      expect(t.source).toBe("=$a + $b");
    }
  });

  it("reads editingTextElement", () => {
    const els: ExcalidrawElementSubset[] = [
      {
        id: "t",
        type: "text",
        x: 0,
        y: 0,
        width: 50,
        height: 20,
        text: "",
        containerId: null,
      },
    ];
    const scene = normalizeScene(els, {
      editingTextElement: { id: "t" },
    });
    expect(scene.editingTextId).toBe("t");
  });

  it("falls back to legacy editingElement", () => {
    const els: ExcalidrawElementSubset[] = [];
    const scene = normalizeScene(els, {
      editingElement: { id: "x", type: "text" },
    });
    expect(scene.editingTextId).toBe("x");
  });

  it("ignores deleted elements", () => {
    const els: ExcalidrawElementSubset[] = [
      {
        id: "t",
        type: "text",
        x: 0,
        y: 0,
        width: 50,
        height: 20,
        text: "x",
        containerId: null,
        isDeleted: true,
      },
    ];
    const scene = normalizeScene(els, {});
    expect(scene.elements).toHaveLength(0);
  });
});
