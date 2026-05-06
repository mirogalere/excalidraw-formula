import {
  BBox,
  ContainerElement,
  ElementId,
  SceneElement,
  TextElement,
} from "../types.js";

export const ROOT_SCOPE = "__root__";

export interface ContainmentIndex {
  ancestorsOf(textId: ElementId): ElementId[];
  containerById(id: ElementId): ContainerElement | undefined;
}

function bboxArea(b: BBox): number {
  return Math.max(0, b.width) * Math.max(0, b.height);
}

function isInside(inner: BBox, outer: BBox): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

export function buildContainmentIndex(
  elements: SceneElement[],
): ContainmentIndex {
  const containers: ContainerElement[] = [];
  const containersById = new Map<ElementId, ContainerElement>();
  const texts: TextElement[] = [];
  for (const el of elements) {
    if (el.kind === "container") {
      containers.push(el);
      containersById.set(el.id, el);
    } else if (el.kind === "text") {
      texts.push(el);
    }
  }

  const ancestorMap = new Map<ElementId, ElementId[]>();
  for (const t of texts) {
    const enclosing: ContainerElement[] = [];
    if (t.containerId) {
      const c = containersById.get(t.containerId);
      if (c) enclosing.push(c);
    }
    for (const c of containers) {
      if (c.id === t.containerId) continue;
      if (isInside(t.bbox, c.bbox)) {
        enclosing.push(c);
      }
    }
    enclosing.sort((a, b) => bboxArea(a.bbox) - bboxArea(b.bbox));
    const seen = new Set<ElementId>();
    const ordered: ElementId[] = [];
    for (const c of enclosing) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        ordered.push(c.id);
      }
    }
    ancestorMap.set(t.id, ordered);
  }

  return {
    ancestorsOf(id: ElementId): ElementId[] {
      return ancestorMap.get(id) ?? [];
    },
    containerById(id: ElementId): ContainerElement | undefined {
      return containersById.get(id);
    },
  };
}
