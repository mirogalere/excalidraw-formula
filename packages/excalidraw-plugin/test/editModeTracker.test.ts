import { describe, expect, it, vi } from "vitest";
import { EditModeTracker } from "../src/editModeTracker.js";
import type {
  ExcalidrawApiSubset,
  ExcalidrawElementSubset,
} from "../src/types.js";

function fakeApi(): ExcalidrawApiSubset & {
  mutateElement: ReturnType<typeof vi.fn>;
} {
  const mutate = vi.fn();
  return {
    onChange: () => () => undefined,
    updateScene: () => undefined,
    getSceneElements: () => [],
    getAppState: () => ({}),
    mutateElement: mutate,
  };
}

describe("EditModeTracker", () => {
  it("restores source when entering edit on a formula element", () => {
    const tracker = new EditModeTracker();
    const api = fakeApi();
    const els: ExcalidrawElementSubset[] = [
      {
        id: "tf",
        type: "text",
        x: 0,
        y: 0,
        width: 50,
        height: 20,
        text: "5", // displayed value
        containerId: null,
        customData: {
          __formulas__: { version: 1, source: "=$a+$b" },
        },
      },
    ];
    tracker.onChange(els, "tf", api);
    expect(api.mutateElement).toHaveBeenCalledWith(els[0], { text: "=$a+$b" });
  });

  it("does not restore when source equals current text", () => {
    const tracker = new EditModeTracker();
    const api = fakeApi();
    const els: ExcalidrawElementSubset[] = [
      {
        id: "t",
        type: "text",
        x: 0,
        y: 0,
        width: 50,
        height: 20,
        text: "a = 2",
        containerId: null,
        customData: { __formulas__: { version: 1, source: "a = 2" } },
      },
    ];
    tracker.onChange(els, "t", api);
    expect(api.mutateElement).not.toHaveBeenCalled();
  });

  it("returns true when exiting edit mode", () => {
    const tracker = new EditModeTracker();
    const api = fakeApi();
    tracker.onChange([], "tf", api);
    const exited = tracker.onChange([], null, api);
    expect(exited).toBe(true);
  });

  it("returns false when no transition", () => {
    const tracker = new EditModeTracker();
    const api = fakeApi();
    expect(tracker.onChange([], null, api)).toBe(false);
    tracker.onChange([], "tf", api);
    expect(tracker.onChange([], "tf", api)).toBe(false);
  });
});
