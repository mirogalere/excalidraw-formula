import { describe, expect, it } from "vitest";
import { parseLine, parseExpression } from "../src/parser/parser.js";

describe("parser", () => {
  it("parses plain text", () => {
    expect(parseLine("hello world").kind).toBe("plain");
    expect(parseLine("").kind).toBe("plain");
  });

  it("parses simple declaration", () => {
    const r = parseLine("a = 2");
    expect(r.kind).toBe("declaration");
    if (r.kind === "declaration") {
      expect(r.name).toBe("a");
      expect(r.expr).toEqual({ type: "num", value: 2 });
    }
  });

  it("parses declaration with formula expression", () => {
    const r = parseLine("total = $a + $b * 2");
    expect(r.kind).toBe("declaration");
  });

  it("treats trailing '=' prefix in decl rhs as sugar", () => {
    const r = parseLine("total = =$a + $b");
    expect(r.kind).toBe("declaration");
  });

  it("parses formula", () => {
    const r = parseLine("=$a + 1");
    expect(r.kind).toBe("formula");
  });

  it("respects operator precedence", () => {
    const ast = parseExpression("1 + 2 * 3");
    expect(ast).toEqual({
      type: "binop",
      op: "+",
      left: { type: "num", value: 1 },
      right: {
        type: "binop",
        op: "*",
        left: { type: "num", value: 2 },
        right: { type: "num", value: 3 },
      },
    });
  });

  it("parses unary minus", () => {
    expect(parseExpression("-3")).toEqual({
      type: "unop",
      op: "neg",
      operand: { type: "num", value: 3 },
    });
  });

  it("parses function calls with multiple args", () => {
    const ast = parseExpression("min(1, 2, 3)");
    expect(ast.type).toBe("call");
    if (ast.type === "call") {
      expect(ast.name).toBe("min");
      expect(ast.args).toHaveLength(3);
    }
  });

  it("parses comparisons", () => {
    const ast = parseExpression("1 < 2");
    expect(ast).toEqual({
      type: "binop",
      op: "<",
      left: { type: "num", value: 1 },
      right: { type: "num", value: 2 },
    });
  });

  it("rejects bare ident as plain (not a declaration)", () => {
    expect(parseLine("abc").kind).toBe("plain");
  });

  it("rejects empty rhs in declaration", () => {
    expect(parseLine("a =").kind).toBe("plain");
  });

  it("throws on syntax error in formula", () => {
    expect(() => parseLine("=1 +")).toThrow();
  });

  it("throws on unknown character", () => {
    expect(() => parseLine("=1 @ 2")).toThrow();
  });

  it("parses parenthesized expressions", () => {
    const ast = parseExpression("(1 + 2) * 3");
    expect(ast.type).toBe("binop");
    if (ast.type === "binop") {
      expect(ast.op).toBe("*");
    }
  });

  it("parses decimals", () => {
    expect(parseExpression("3.14")).toEqual({ type: "num", value: 3.14 });
    expect(parseExpression(".5")).toEqual({ type: "num", value: 0.5 });
  });
});
