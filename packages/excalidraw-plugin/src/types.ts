// Minimal structural subset of Excalidraw types we depend on. We avoid
// importing from @excalidraw/excalidraw at the type level to keep this
// package buildable in the webview context regardless of resolution
// strategies.

export interface ExcalidrawElementSubset {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle?: number;
  containerId?: string | null;
  text?: string;
  customData?: Record<string, unknown> | null;
  isDeleted?: boolean;
  version?: number;
  versionNonce?: number;
}

export interface ExcalidrawAppStateSubset {
  editingTextElement?: { id: string } | null;
  // Older Excalidraw versions used `editingElement`.
  editingElement?: { id: string; type: string } | null;
}

export interface ExcalidrawApiSubset {
  onChange(
    cb: (
      elements: readonly ExcalidrawElementSubset[],
      appState: ExcalidrawAppStateSubset,
    ) => void,
  ): () => void;
  updateScene(opts: {
    elements: ExcalidrawElementSubset[];
    captureUpdate?: unknown;
    commitToHistory?: boolean;
  }): void;
  getSceneElements(): readonly ExcalidrawElementSubset[];
  getAppState(): ExcalidrawAppStateSubset;
  mutateElement?(
    el: ExcalidrawElementSubset,
    updates: Partial<ExcalidrawElementSubset>,
  ): void;
}

export interface FormulaCustomData {
  source: string;
  version: 1;
}

export const FORMULAS_NAMESPACE = "__formulas__";

export function getFormulaData(
  el: ExcalidrawElementSubset,
): FormulaCustomData | undefined {
  const cd = el.customData;
  if (!cd) return undefined;
  const inner = (cd as Record<string, unknown>)[FORMULAS_NAMESPACE];
  if (
    inner &&
    typeof inner === "object" &&
    typeof (inner as Record<string, unknown>).source === "string"
  ) {
    return inner as unknown as FormulaCustomData;
  }
  return undefined;
}

export function withFormulaData(
  el: ExcalidrawElementSubset,
  data: FormulaCustomData | null,
): ExcalidrawElementSubset {
  const cd = { ...(el.customData ?? {}) };
  if (data === null) {
    delete (cd as Record<string, unknown>)[FORMULAS_NAMESPACE];
  } else {
    (cd as Record<string, unknown>)[FORMULAS_NAMESPACE] = data;
  }
  return { ...el, customData: cd };
}
