// Public types for @formulas/core.
// The engine consumes a normalized scene where each element carries a
// pre-computed bounding box (so we don't depend on Excalidraw helpers).

export type ElementId = string;

export type ContainerKind = "rectangle" | "ellipse" | "diamond" | "frame";

export interface BBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BaseElement {
  id: ElementId;
  bbox: BBox;
}

export interface ContainerElement extends BaseElement {
  kind: "container";
  shape: ContainerKind;
}

export interface TextElement extends BaseElement {
  kind: "text";
  text: string;
  containerId: ElementId | null;
  source: string | null;
}

export type SceneElement = ContainerElement | TextElement;

export interface Scene {
  elements: SceneElement[];
  editingTextId: ElementId | null;
}

export type LineKind = "declaration" | "formula" | "plain";

export type ErrorCode =
  | "REF"
  | "CYCLE"
  | "DIV0"
  | "SYNTAX"
  | "TYPE"
  | "ARITY"
  | "NAME";

export interface FormulaError {
  code: ErrorCode;
  message: string;
}

export type Value = number | string | boolean;

export interface LineResult {
  kind: LineKind;
  source: string;
  varName?: string;
  value?: Value;
  error?: FormulaError;
}

export interface ElementResult {
  elementId: ElementId;
  displayText: string;
  source: string;
  lines: LineResult[];
  hasError: boolean;
}

export interface Diagnostic {
  elementId: ElementId;
  line: number;
  severity: "error" | "warning";
  code: ErrorCode | "REDECLARED";
  message: string;
}

export interface ProcessOutput {
  results: Map<ElementId, ElementResult>;
  diagnostics: Diagnostic[];
}
