import { FormulaError, Value } from "../types.js";

export type Builtin = (args: Value[]) => Value;

function asNumber(v: Value, fn: string): number {
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  const n = Number(v);
  if (Number.isNaN(n)) throw err("TYPE", `${fn}: expected number`);
  return n;
}

function asBool(v: Value): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  return v !== "";
}

function err(code: FormulaError["code"], message: string): Error {
  const e = new Error(message) as Error & { __formulaError: FormulaError };
  e.__formulaError = { code, message };
  return e;
}

export const BUILTINS: Record<string, Builtin> = {
  min(args) {
    if (args.length === 0) throw err("ARITY", "min: at least 1 argument");
    return Math.min(...args.map((a) => asNumber(a, "min")));
  },
  max(args) {
    if (args.length === 0) throw err("ARITY", "max: at least 1 argument");
    return Math.max(...args.map((a) => asNumber(a, "max")));
  },
  sum(args) {
    let s = 0;
    for (const a of args) s += asNumber(a, "sum");
    return s;
  },
  avg(args) {
    if (args.length === 0) throw err("ARITY", "avg: at least 1 argument");
    let s = 0;
    for (const a of args) s += asNumber(a, "avg");
    return s / args.length;
  },
  round(args) {
    if (args.length < 1 || args.length > 2)
      throw err("ARITY", "round: 1 or 2 arguments");
    const x = asNumber(args[0]!, "round");
    const n = args.length === 2 ? asNumber(args[1]!, "round") : 0;
    const f = Math.pow(10, n);
    return Math.round(x * f) / f;
  },
  abs(args) {
    if (args.length !== 1) throw err("ARITY", "abs: 1 argument");
    return Math.abs(asNumber(args[0]!, "abs"));
  },
  if(args) {
    if (args.length !== 3) throw err("ARITY", "if: 3 arguments");
    return asBool(args[0]!) ? args[1]! : args[2]!;
  },
};

export { err as makeFormulaError };
