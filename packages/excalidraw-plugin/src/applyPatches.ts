import type { ProcessOutput } from "@formulas/core";
import {
  ExcalidrawElementSubset,
  FORMULAS_NAMESPACE,
  getFormulaData,
} from "./types.js";

export interface PatchPlan {
  // ID -> { newText, newSource }. If newSource is undefined, we don't change
  // the formula data (e.g. plain text element).
  patches: Map<string, { text: string; source: string | null }>;
}

// Compute patches needed to bring Excalidraw scene in sync with engine
// results. Skips the element being edited (we don't override what the user
// is currently typing).
export function computePatches(
  elements: readonly ExcalidrawElementSubset[],
  output: ProcessOutput,
  editingId: string | null,
): PatchPlan {
  const patches = new Map<string, { text: string; source: string | null }>();
  for (const el of elements) {
    if (el.id === editingId) continue;
    if (el.type !== "text") continue;
    const r = output.results.get(el.id);
    if (!r) continue;

    const currentText = el.text ?? "";
    const currentSource = getFormulaData(el)?.source ?? null;

    // The "true source" is whatever lives in customData.source (if any),
    // falling back to the current text (first time we see it).
    const trueSource = currentSource ?? currentText;
    const desiredText = r.displayText;
    const desiredSource = trueSource;

    const textNeedsUpdate = currentText !== desiredText;
    const sourceNeedsInit = currentSource !== desiredSource;

    if (textNeedsUpdate || sourceNeedsInit) {
      patches.set(el.id, { text: desiredText, source: desiredSource });
    }
  }
  return { patches };
}

export function applyPatches(
  elements: readonly ExcalidrawElementSubset[],
  plan: PatchPlan,
): ExcalidrawElementSubset[] {
  if (plan.patches.size === 0) return [...elements];
  return elements.map((el) => {
    const p = plan.patches.get(el.id);
    if (!p) return el;
    const cd = { ...(el.customData ?? {}) };
    if (p.source !== null) {
      (cd as Record<string, unknown>)[FORMULAS_NAMESPACE] = {
        version: 1,
        source: p.source,
      };
    }
    return { ...el, text: p.text, customData: cd };
  });
}
