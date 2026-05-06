import { ASTNode } from "../parser/ast.js";
import { FormulaError, Value } from "../types.js";
import { BUILTINS, makeFormulaError } from "./builtins.js";

export type ResolveVar = (name: string) => Value | FormulaError;

function isFormulaError(v: unknown): v is FormulaError {
  return (
    typeof v === "object" &&
    v !== null &&
    "code" in v &&
    "message" in v &&
    typeof (v as { code: unknown }).code === "string"
  );
}

export function evalAST(node: ASTNode, resolve: ResolveVar): Value {
  switch (node.type) {
    case "num":
      return node.value;
    case "varRef": {
      const r = resolve(node.name);
      if (isFormulaError(r)) {
        throw makeFormulaError(r.code, r.message);
      }
      return r;
    }
    case "unop": {
      const v = evalAST(node.operand, resolve);
      const n = toNumber(v);
      return -n;
    }
    case "binop": {
      const l = evalAST(node.left, resolve);
      const r = evalAST(node.right, resolve);
      return applyBinop(node.op, l, r);
    }
    case "call": {
      const fn = BUILTINS[node.name];
      if (!fn) {
        throw makeFormulaError("NAME", `Unknown function '${node.name}'`);
      }
      const args = node.args.map((a) => evalAST(a, resolve));
      return fn(args);
    }
  }
}

function toNumber(v: Value): number {
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  const n = Number(v);
  if (Number.isNaN(n)) {
    throw makeFormulaError("TYPE", `Cannot convert '${v}' to number`);
  }
  return n;
}

function applyBinop(op: string, l: Value, r: Value): Value {
  switch (op) {
    case "+":
      return toNumber(l) + toNumber(r);
    case "-":
      return toNumber(l) - toNumber(r);
    case "*":
      return toNumber(l) * toNumber(r);
    case "/": {
      const rn = toNumber(r);
      if (rn === 0) throw makeFormulaError("DIV0", "Division by zero");
      return toNumber(l) / rn;
    }
    case "%": {
      const rn = toNumber(r);
      if (rn === 0) throw makeFormulaError("DIV0", "Modulo by zero");
      return toNumber(l) % rn;
    }
    case "<":
      return toNumber(l) < toNumber(r);
    case "<=":
      return toNumber(l) <= toNumber(r);
    case ">":
      return toNumber(l) > toNumber(r);
    case ">=":
      return toNumber(l) >= toNumber(r);
    case "==":
      return l === r;
    case "!=":
      return l !== r;
    default:
      throw makeFormulaError("SYNTAX", `Unknown operator '${op}'`);
  }
}
