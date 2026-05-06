import type { Scene, SceneElement, BBox, ContainerKind } from "@formulas/core";
import {
  ExcalidrawAppStateSubset,
  ExcalidrawElementSubset,
  getFormulaData,
} from "./types.js";

const CONTAINER_TYPES: ReadonlySet<string> = new Set([
  "rectangle",
  "ellipse",
  "diamond",
  "frame",
  "magicframe",
]);

function isContainerType(type: string): type is ContainerKind {
  return type === "rectangle" || type === "ellipse" || type === "diamond" ||
         type === "frame";
}

function bboxOf(el: ExcalidrawElementSubset): BBox {
  // We ignore rotation for v1 (rotated containers are uncommon for layout
  // purposes; spec calls this out as a v2 concern).
  return { x: el.x, y: el.y, width: el.width, height: el.height };
}

export function normalizeScene(
  elements: readonly ExcalidrawElementSubset[],
  appState: ExcalidrawAppStateSubset,
): Scene {
  const sceneElements: SceneElement[] = [];
  for (const el of elements) {
    if (el.isDeleted) continue;
    if (CONTAINER_TYPES.has(el.type)) {
      const shape: ContainerKind = isContainerType(el.type)
        ? el.type
        : "frame";
      sceneElements.push({
        kind: "container",
        shape,
        id: el.id,
        bbox: bboxOf(el),
      });
      continue;
    }
    if (el.type === "text") {
      const fdata = getFormulaData(el);
      sceneElements.push({
        kind: "text",
        id: el.id,
        text: el.text ?? "",
        source: fdata ? fdata.source : null,
        containerId: el.containerId ?? null,
        bbox: bboxOf(el),
      });
    }
  }
  const editingId =
    appState.editingTextElement?.id ??
    (appState.editingElement && appState.editingElement.type === "text"
      ? appState.editingElement.id
      : null) ??
    null;
  return { elements: sceneElements, editingTextId: editingId };
}
