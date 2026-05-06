export type ASTNode =
  | { type: "num"; value: number }
  | { type: "varRef"; name: string }
  | { type: "binop"; op: BinOp; left: ASTNode; right: ASTNode }
  | { type: "unop"; op: "neg"; operand: ASTNode }
  | { type: "call"; name: string; args: ASTNode[] };

export type BinOp =
  | "+"
  | "-"
  | "*"
  | "/"
  | "%"
  | "<"
  | "<="
  | ">"
  | ">="
  | "=="
  | "!=";

export type ParsedLine =
  | { kind: "declaration"; name: string; expr: ASTNode; raw: string }
  | { kind: "formula"; expr: ASTNode; raw: string }
  | { kind: "plain"; raw: string };

export interface ParseError {
  message: string;
  pos: number;
}

export function collectVarRefs(node: ASTNode, out: Set<string>): void {
  switch (node.type) {
    case "num":
      return;
    case "varRef":
      out.add(node.name);
      return;
    case "binop":
      collectVarRefs(node.left, out);
      collectVarRefs(node.right, out);
      return;
    case "unop":
      collectVarRefs(node.operand, out);
      return;
    case "call":
      for (const a of node.args) collectVarRefs(a, out);
      return;
  }
}
