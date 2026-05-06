import { describe, expect, it } from "vitest";
import { process } from "@formulas/core";
import {
  applyPatches,
  computePatches,
} from "../src/applyPatches.js";
import { normalizeScene } from "../src/normalize.js";
import type { ExcalidrawElementSubset } from "../src/types.js";

describe("computePatches & applyPatches", () => {
  it("derives display text and stores source on first run", () => {
    const els: ExcalidrawElementSubset[] = [
      {
        id: "ta",
        type: "text",
        x: 0,
        y: 0,
        width: 50,
        height: 20,
        text: "a = 2",
        containerId: null,
      },
      {
        id: "tf",
        type: "text",
        x: 0,
        y: 30,
        width: 50,
        height: 20,
        text: "=$a + 1",
        containerId: null,
      },
    ];
    const scene = normalizeScene(els, {});
    const out = process(scene);
    const plan = computePatches(els, out, null);
    const next = applyPatches(els, plan);

    const ta = next.find((e) => e.id === "ta")!;
    const tf = next.find((e) => e.id === "tf")!;
    expect(ta.text).toBe("a = 2");
    expect(tf.text).toBe("3");
    // source persisted in customData
    expect(
      (tf.customData as { __formulas__: { source: string } } | undefined)
        ?.__formulas__.source,
    ).toBe("=$a + 1");
  });

  it("does not patch the element currently being edited", () => {
    const els: ExcalidrawElementSubset[] = [
      {
        id: "tf",
        type: "text",
        x: 0,
        y: 0,
        width: 50,
        height: 20,
        text: "=1+1",
        containerId: null,
      },
    ];
    const scene = normalizeScene(els, {
      editingTextElement: { id: "tf" },
    });
    const out = process(scene);
    const plan = computePatches(els, out, "tf");
    expect(plan.patches.size).toBe(0);
  });

  it("is idempotent: re-running produces no new patches", () => {
    const els: ExcalidrawElementSubset[] = [
      {
        id: "tf",
        type: "text",
        x: 0,
        y: 0,
        width: 50,
        height: 20,
        text: "=2*3",
        containerId: null,
      },
    ];
    let next = els;
    for (let i = 0; i < 3; i++) {
      const out = process(normalizeScene(next, {}));
      const plan = computePatches(next, out, null);
      next = applyPatches(next, plan) as ExcalidrawElementSubset[];
      if (i > 0) expect(plan.patches.size).toBe(0);
    }
    expect(next.find((e) => e.id === "tf")!.text).toBe("6");
  });
});
