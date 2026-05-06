import { ASTNode, collectVarRefs, ParsedLine } from "./parser/ast.js";
import { parseLine } from "./parser/parser.js";
import {
  buildContainmentIndex,
  ContainmentIndex,
  ROOT_SCOPE,
} from "./scope/containment.js";
import {
  buildSymbolTable,
  Declaration,
  declarationKey,
  SymbolTable,
} from "./scope/symbols.js";
import { DepGraph } from "./graph/depGraph.js";
import { evalAST } from "./eval/evaluator.js";
import {
  Diagnostic,
  ElementId,
  ElementResult,
  FormulaError,
  LineResult,
  ProcessOutput,
  Scene,
  TextElement,
  Value,
} from "./types.js";

// Each parsed line of a text element.
interface ParsedTextLine {
  elementId: ElementId;
  scopeId: ElementId | typeof ROOT_SCOPE;
  lineIndex: number;
  raw: string;
  parsed: ParsedLine | null;
  parseError?: { message: string; pos: number };
}

// Identifies a node in the dependency graph: either a declaration in a scope,
// or an element-level formula line.
type GraphNode =
  | { kind: "decl"; scope: string; name: string }
  | { kind: "formula"; elementId: ElementId; line: number };

function nodeKey(n: GraphNode): string {
  return n.kind === "decl"
    ? `D::${n.scope}::${n.name}`
    : `F::${n.elementId}::${n.line}`;
}

export function process(scene: Scene): ProcessOutput {
  const diagnostics: Diagnostic[] = [];
  const index = buildContainmentIndex(scene.elements);
  const texts: TextElement[] = scene.elements.filter(
    (e): e is TextElement => e.kind === "text",
  );

  // Determine the immediate scope for each text element: the innermost
  // container directly enclosing it (containerId or smallest geometric).
  const textScope = new Map<ElementId, ElementId | typeof ROOT_SCOPE>();
  for (const t of texts) {
    const ancestors = index.ancestorsOf(t.id);
    textScope.set(t.id, ancestors[0] ?? ROOT_SCOPE);
  }

  // 1. Parse every line of every text element.
  const parsedLines: ParsedTextLine[] = [];
  // For each text element, track lines that, when in editing mode, should NOT
  // be parsed (the source text is being edited; we use what's on disk).
  for (const t of texts) {
    const sourceText = pickSourceText(t, scene.editingTextId === t.id);
    const lines = sourceText.split(/\r?\n/);
    const scopeId = textScope.get(t.id) ?? ROOT_SCOPE;
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i]!;
      try {
        const parsed = parseLine(raw);
        parsedLines.push({
          elementId: t.id,
          scopeId,
          lineIndex: i,
          raw,
          parsed,
        });
      } catch (e) {
        const err = e as { message: string; pos?: number };
        parsedLines.push({
          elementId: t.id,
          scopeId,
          lineIndex: i,
          raw,
          parsed: null,
          parseError: { message: err.message, pos: err.pos ?? 0 },
        });
        diagnostics.push({
          elementId: t.id,
          line: i,
          severity: "error",
          code: "SYNTAX",
          message: err.message,
        });
      }
    }
  }

  // 2. Build the declaration list (scope::name -> first ASTNode), warn on dupes.
  const declarations: Declaration[] = [];
  for (const pl of parsedLines) {
    if (pl.parsed?.kind === "declaration") {
      declarations.push({
        scopeId: pl.scopeId,
        varName: pl.parsed.name,
        expr: pl.parsed.expr,
        elementId: pl.elementId,
        line: pl.lineIndex,
        raw: pl.raw,
      });
    }
  }
  const symbols = buildSymbolTable(declarations, index, textScope);
  for (const dup of symbols.duplicates) {
    diagnostics.push({
      elementId: dup.elementId,
      line: dup.line,
      severity: "warning",
      code: "REDECLARED",
      message: `Variable '${dup.varName}' redeclared in the same scope`,
    });
  }

  // 3. Build dependency graph. Nodes:
  //    - D::scope::name for each declaration (selected)
  //    - F::elementId::lineIndex for formulas
  // Edges: consumer -> producer (e.g. formula -> declaration).
  const graph = new DepGraph<string>();
  // Map nodeKey -> { node, expr, elementId, line, scopeId }
  interface NodeInfo {
    node: GraphNode;
    expr: ASTNode;
    elementId: ElementId;
    line: number;
    scopeForResolution: ElementId | typeof ROOT_SCOPE;
    // The element this node is "displayed on" — for diagnostic origin.
  }
  const nodeInfo = new Map<string, NodeInfo>();

  // Add declarations selected in symbol table.
  for (const [, decl] of symbols.byKey) {
    const n: GraphNode = {
      kind: "decl",
      scope: String(decl.scopeId),
      name: decl.varName,
    };
    const key = nodeKey(n);
    nodeInfo.set(key, {
      node: n,
      expr: decl.expr,
      elementId: decl.elementId,
      line: decl.line,
      scopeForResolution: decl.scopeId,
    });
    graph.addNode(key);
  }

  // Add formulas.
  for (const pl of parsedLines) {
    if (pl.parsed?.kind === "formula") {
      const n: GraphNode = {
        kind: "formula",
        elementId: pl.elementId,
        line: pl.lineIndex,
      };
      const key = nodeKey(n);
      nodeInfo.set(key, {
        node: n,
        expr: pl.parsed.expr,
        elementId: pl.elementId,
        line: pl.lineIndex,
        scopeForResolution: pl.scopeId,
      });
      graph.addNode(key);
    }
  }

  // For each node, scan its expr for var refs and add edges to the resolved
  // declaration. Unresolved refs produce a #REF — recorded for evaluation
  // phase.
  const unresolvedRefs = new Map<string, string[]>(); // nodeKey -> [varNames]
  for (const [key, info] of nodeInfo) {
    const refs = new Set<string>();
    collectVarRefs(info.expr, refs);
    for (const name of refs) {
      // Need an "anchor" element id for resolution. For formulas, it's the
      // element itself. For declarations, we resolve from the *declaring*
      // element (so a decl in a nested scope can reference outer vars).
      const anchorId = info.elementId;
      const decl = symbols.resolve(anchorId, name);
      if (!decl) {
        const arr = unresolvedRefs.get(key) ?? [];
        arr.push(name);
        unresolvedRefs.set(key, arr);
        continue;
      }
      const producerKey = nodeKey({
        kind: "decl",
        scope: String(decl.scopeId),
        name: decl.varName,
      });
      graph.addEdge(key, producerKey);
    }
  }

  // 4. Topological sort + cycle detection.
  const topo = graph.topologicalSort();

  // 5. Evaluate.
  const values = new Map<string, Value>();
  const errors = new Map<string, FormulaError>();

  for (const key of topo.order) {
    const info = nodeInfo.get(key);
    if (!info) continue;
    if (topo.cycles.has(key)) {
      errors.set(key, { code: "CYCLE", message: "Cyclic dependency" });
      diagnostics.push({
        elementId: info.elementId,
        line: info.line,
        severity: "error",
        code: "CYCLE",
        message: "Cyclic dependency",
      });
      continue;
    }
    const unres = unresolvedRefs.get(key);
    if (unres && unres.length > 0) {
      const msg = `Undefined variable${unres.length > 1 ? "s" : ""}: ${unres
        .map((n) => "$" + n)
        .join(", ")}`;
      errors.set(key, { code: "REF", message: msg });
      diagnostics.push({
        elementId: info.elementId,
        line: info.line,
        severity: "error",
        code: "REF",
        message: msg,
      });
      continue;
    }
    try {
      const value = evalAST(info.expr, (name) => {
        const decl = symbols.resolve(info.elementId, name);
        if (!decl) return { code: "REF", message: `Undefined: $${name}` };
        const k = nodeKey({
          kind: "decl",
          scope: String(decl.scopeId),
          name: decl.varName,
        });
        if (errors.has(k)) return errors.get(k)!;
        if (values.has(k)) return values.get(k)!;
        return { code: "REF", message: `Unevaluated: $${name}` };
      });
      values.set(key, value);
    } catch (e) {
      const fe = (e as { __formulaError?: FormulaError }).__formulaError;
      const error: FormulaError = fe ?? {
        code: "SYNTAX",
        message: (e as Error).message,
      };
      errors.set(key, error);
      diagnostics.push({
        elementId: info.elementId,
        line: info.line,
        severity: "error",
        code: error.code,
        message: error.message,
      });
    }
  }

  // 6. Build per-element results: for each text element, render each line.
  const results = new Map<ElementId, ElementResult>();
  for (const t of texts) {
    const sourceText = pickSourceText(t, scene.editingTextId === t.id);
    const lines: LineResult[] = [];
    let hasError = false;
    const renderedLines: string[] = [];

    const elementParsed = parsedLines.filter((p) => p.elementId === t.id);
    elementParsed.sort((a, b) => a.lineIndex - b.lineIndex);

    for (const pl of elementParsed) {
      if (pl.parseError) {
        hasError = true;
        const lr: LineResult = {
          kind: "plain",
          source: pl.raw,
          error: { code: "SYNTAX", message: pl.parseError.message },
        };
        lines.push(lr);
        renderedLines.push(`#SYNTAX: ${pl.parseError.message}`);
        continue;
      }
      const parsed = pl.parsed!;
      if (parsed.kind === "plain") {
        lines.push({ kind: "plain", source: pl.raw });
        renderedLines.push(pl.raw);
        continue;
      }
      if (parsed.kind === "declaration") {
        // Render: keep "name = <value>" if this declaration was selected,
        // otherwise keep raw (duplicate).
        const k = nodeKey({
          kind: "decl",
          scope: String(pl.scopeId),
          name: parsed.name,
        });
        const sel = symbols.byKey.get(
          declarationKey(String(pl.scopeId), parsed.name),
        );
        const isSelected =
          sel && sel.elementId === pl.elementId && sel.line === pl.lineIndex;
        if (isSelected) {
          if (errors.has(k)) {
            hasError = true;
            const e = errors.get(k)!;
            lines.push({
              kind: "declaration",
              source: pl.raw,
              varName: parsed.name,
              error: e,
            });
            renderedLines.push(`${parsed.name} = #${e.code}`);
          } else if (values.has(k)) {
            const v = values.get(k)!;
            lines.push({
              kind: "declaration",
              source: pl.raw,
              varName: parsed.name,
              value: v,
            });
            renderedLines.push(`${parsed.name} = ${formatValue(v)}`);
          } else {
            // Should not happen.
            lines.push({
              kind: "declaration",
              source: pl.raw,
              varName: parsed.name,
            });
            renderedLines.push(pl.raw);
          }
        } else {
          // Redeclared in same scope: keep raw (it's not the selected decl).
          lines.push({
            kind: "declaration",
            source: pl.raw,
            varName: parsed.name,
          });
          renderedLines.push(pl.raw);
        }
        continue;
      }
      // formula
      const k = nodeKey({
        kind: "formula",
        elementId: pl.elementId,
        line: pl.lineIndex,
      });
      if (errors.has(k)) {
        hasError = true;
        const e = errors.get(k)!;
        lines.push({ kind: "formula", source: pl.raw, error: e });
        renderedLines.push(formatError(e));
      } else if (values.has(k)) {
        const v = values.get(k)!;
        lines.push({ kind: "formula", source: pl.raw, value: v });
        renderedLines.push(formatValue(v));
      } else {
        lines.push({ kind: "formula", source: pl.raw });
        renderedLines.push(pl.raw);
      }
    }

    const displayText =
      scene.editingTextId === t.id
        ? sourceText // while editing, show source
        : renderedLines.join("\n");
    results.set(t.id, {
      elementId: t.id,
      displayText,
      source: sourceText,
      lines,
      hasError,
    });
  }

  return { results, diagnostics };
}

function pickSourceText(t: TextElement, isEditing: boolean): string {
  // While editing, the user is typing — `text` IS the source.
  // Otherwise, `source` (if stored) is the source; `text` would be the
  // displayed/derived value.
  if (isEditing) return t.text;
  return t.source ?? t.text;
}

function formatValue(v: Value): string {
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return v > 0 ? "Infinity" : "-Infinity";
    // Trim trailing zeros for clean display.
    const s = String(v);
    return s;
  }
  if (typeof v === "boolean") return v ? "true" : "false";
  return v;
}

function formatError(e: FormulaError): string {
  switch (e.code) {
    case "REF":
      return `#REF: ${e.message}`;
    case "CYCLE":
      return `#CYCLE`;
    case "DIV0":
      return `#DIV0`;
    case "SYNTAX":
      return `#SYNTAX: ${e.message}`;
    case "TYPE":
      return `#TYPE: ${e.message}`;
    case "ARITY":
      return `#ARITY: ${e.message}`;
    case "NAME":
      return `#NAME: ${e.message}`;
    default:
      return `#ERR: ${e.message}`;
  }
}
