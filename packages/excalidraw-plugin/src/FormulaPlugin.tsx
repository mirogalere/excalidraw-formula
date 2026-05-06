import { useEffect, useRef } from "react";
import { process } from "@formulas/core";
import { applyPatches, computePatches } from "./applyPatches.js";
import { EditModeTracker } from "./editModeTracker.js";
import { normalizeScene } from "./normalize.js";
import {
  ExcalidrawApiSubset,
  ExcalidrawAppStateSubset,
  ExcalidrawElementSubset,
} from "./types.js";

export interface FormulaPluginProps {
  api: ExcalidrawApiSubset;
  // The "don't record this update in undo history" sentinel. Excalidraw 0.17
  // uses `commitToHistory: false`; newer versions use `CaptureUpdateAction.NEVER`
  // on a `captureUpdate` field. Pass whatever your host provides; we forward
  // both fields, harmlessly ignored by versions that don't know them.
  captureUpdateNever?: unknown;
  // Optional debounce window in ms. Default: 50.
  debounceMs?: number;
  // Optional diagnostics callback.
  onDiagnostics?: (
    diagnostics: ReturnType<typeof process>["diagnostics"],
  ) => void;
}

export function FormulaPlugin({
  api,
  captureUpdateNever,
  debounceMs = 50,
  onDiagnostics,
}: FormulaPluginProps): null {
  const trackerRef = useRef(new EditModeTracker());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSerializedRef = useRef<string>("");

  useEffect(() => {
    const handle = (
      elements: readonly ExcalidrawElementSubset[],
      appState: ExcalidrawAppStateSubset,
    ): void => {
      const editingId =
        appState.editingTextElement?.id ??
        (appState.editingElement && appState.editingElement.type === "text"
          ? appState.editingElement.id
          : null) ??
        null;

      // Edit mode transition handling.
      trackerRef.current.onChange(elements, editingId, api);

      // Cheap stability filter: if nothing structural changed, skip.
      const sig = signature(elements, editingId);
      if (sig === lastSerializedRef.current) return;
      lastSerializedRef.current = sig;

      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        const scene = normalizeScene(elements, appState);
        const out = process(scene);
        if (onDiagnostics) onDiagnostics(out.diagnostics);
        const plan = computePatches(elements, out, editingId);
        if (plan.patches.size === 0) return;
        const next = applyPatches(elements, plan);
        api.updateScene({
          elements: next as ExcalidrawElementSubset[],
          captureUpdate: captureUpdateNever,
          // Excalidraw 0.17 fallback:
          commitToHistory: false,
        } as Parameters<ExcalidrawApiSubset["updateScene"]>[0]);
      }, debounceMs);
    };

    const unsub = api.onChange(handle);
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      unsub();
    };
  }, [api, captureUpdateNever, debounceMs, onDiagnostics]);

  return null;
}

function signature(
  elements: readonly ExcalidrawElementSubset[],
  editingId: string | null,
): string {
  const parts: string[] = [`E:${editingId ?? "_"}`];
  for (const el of elements) {
    if (el.isDeleted) continue;
    if (el.type === "text") {
      parts.push(
        `T:${el.id}:${el.x}:${el.y}:${el.width}:${el.height}:${el.containerId ?? "_"}:${(el.text ?? "").length}:${hashString(el.text ?? "")}`,
      );
    } else {
      parts.push(`X:${el.id}:${el.type}:${el.x}:${el.y}:${el.width}:${el.height}`);
    }
  }
  return parts.join("|");
}

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return h;
}
