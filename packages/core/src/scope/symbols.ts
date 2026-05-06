import { ASTNode } from "../parser/ast.js";
import { ElementId } from "../types.js";
import { ContainmentIndex, ROOT_SCOPE } from "./containment.js";

export interface Declaration {
  scopeId: ElementId | typeof ROOT_SCOPE;
  varName: string;
  expr: ASTNode;
  // origin: where the declaration was written
  elementId: ElementId;
  line: number;
  raw: string;
}

export interface SymbolTable {
  // map "scope::name" -> Declaration (last write wins, with redeclared diag)
  byKey: Map<string, Declaration>;
  // duplicates within the same scope (for warnings)
  duplicates: Declaration[];
  resolve(textElementId: ElementId, varName: string): Declaration | null;
}

export function declarationKey(scope: string, name: string): string {
  return `${scope}::${name}`;
}

export function buildSymbolTable(
  declarations: Declaration[],
  index: ContainmentIndex,
  textScope: Map<ElementId, ElementId | typeof ROOT_SCOPE>,
): SymbolTable {
  const byKey = new Map<string, Declaration>();
  const duplicates: Declaration[] = [];

  for (const d of declarations) {
    const k = declarationKey(d.scopeId, d.varName);
    const existing = byKey.get(k);
    if (existing) duplicates.push(d);
    byKey.set(k, d);
  }

  function resolve(
    textElementId: ElementId,
    varName: string,
  ): Declaration | null {
    const ancestors = index.ancestorsOf(textElementId);
    // include the immediate scope of the text itself (it could be a text
    // containing both decl and formula on different lines: same scope)
    const ownScope = textScope.get(textElementId);
    const chain: (ElementId | typeof ROOT_SCOPE)[] = [];
    if (ownScope !== undefined) chain.push(ownScope);
    for (const a of ancestors) chain.push(a);
    chain.push(ROOT_SCOPE);
    const seen = new Set<string>();
    for (const s of chain) {
      if (seen.has(s)) continue;
      seen.add(s);
      const d = byKey.get(declarationKey(s, varName));
      if (d) return d;
    }
    return null;
  }

  return { byKey, duplicates, resolve };
}
