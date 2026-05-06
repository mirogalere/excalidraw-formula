import {
  ExcalidrawApiSubset,
  ExcalidrawElementSubset,
  getFormulaData,
} from "./types.js";

// Tracks the currently-editing text element id and, on entry into edit mode,
// swaps `text` from the rendered display back to the stored source so the
// user edits the formula, not its result. On exit, the engine reparses what
// the user typed and re-derives the display text.
export class EditModeTracker {
  private editingId: string | null = null;

  current(): string | null {
    return this.editingId;
  }

  // Returns true if the caller should re-run the engine after this update.
  onChange(
    elements: readonly ExcalidrawElementSubset[],
    nextEditingId: string | null,
    api: ExcalidrawApiSubset,
  ): boolean {
    const prev = this.editingId;
    this.editingId = nextEditingId;
    if (prev === nextEditingId) return false;

    // Entering edit mode on a formula-bearing element: restore source.
    if (nextEditingId && prev !== nextEditingId) {
      const el = elements.find((e) => e.id === nextEditingId);
      if (el && el.type === "text") {
        const fdata = getFormulaData(el);
        if (fdata && fdata.source !== el.text && api.mutateElement) {
          api.mutateElement(el, { text: fdata.source });
        }
      }
    }
    // Exiting edit mode: caller should run the engine again to derive the
    // display text from what was typed.
    return prev !== null && nextEditingId === null;
  }
}
