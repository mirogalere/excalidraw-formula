import { ASTNode, BinOp, ParsedLine, ParseError } from "./ast.js";
import { Token, TokenType, TokenizeError, tokenize } from "./tokens.js";

class Parser {
  private pos = 0;

  constructor(private tokens: Token[]) {}

  private peek(off = 0): Token {
    return this.tokens[this.pos + off]!;
  }

  private eat(type: TokenType): Token {
    const t = this.peek();
    if (t.type !== type) {
      throw err(`Expected ${type}, got ${t.type}`, t.pos);
    }
    this.pos++;
    return t;
  }

  private match(...types: TokenType[]): Token | null {
    const t = this.peek();
    if (types.includes(t.type)) {
      this.pos++;
      return t;
    }
    return null;
  }

  parseExpr(): ASTNode {
    const node = this.parseComparison();
    if (this.peek().type !== "eof") {
      throw err(`Unexpected token '${this.peek().value}'`, this.peek().pos);
    }
    return node;
  }

  private parseComparison(): ASTNode {
    let left = this.parseAdditive();
    while (true) {
      const t = this.match("lt", "le", "gt", "ge", "eqeq", "neq");
      if (!t) break;
      const op = tokenToOp(t.type);
      const right = this.parseAdditive();
      left = { type: "binop", op, left, right };
    }
    return left;
  }

  private parseAdditive(): ASTNode {
    let left = this.parseMultiplicative();
    while (true) {
      const t = this.match("plus", "minus");
      if (!t) break;
      const op: BinOp = t.type === "plus" ? "+" : "-";
      const right = this.parseMultiplicative();
      left = { type: "binop", op, left, right };
    }
    return left;
  }

  private parseMultiplicative(): ASTNode {
    let left = this.parseUnary();
    while (true) {
      const t = this.match("star", "slash", "percent");
      if (!t) break;
      const op: BinOp =
        t.type === "star" ? "*" : t.type === "slash" ? "/" : "%";
      const right = this.parseUnary();
      left = { type: "binop", op, left, right };
    }
    return left;
  }

  private parseUnary(): ASTNode {
    if (this.match("minus")) {
      return { type: "unop", op: "neg", operand: this.parseUnary() };
    }
    if (this.match("plus")) {
      return this.parseUnary();
    }
    return this.parsePrimary();
  }

  private parsePrimary(): ASTNode {
    const t = this.peek();
    if (t.type === "number") {
      this.pos++;
      const v = Number(t.value);
      if (Number.isNaN(v)) {
        throw err(`Invalid number '${t.value}'`, t.pos);
      }
      return { type: "num", value: v };
    }
    if (t.type === "varRef") {
      this.pos++;
      return { type: "varRef", name: t.value };
    }
    if (t.type === "lparen") {
      this.pos++;
      const inner = this.parseComparison();
      this.eat("rparen");
      return inner;
    }
    if (t.type === "ident") {
      this.pos++;
      this.eat("lparen");
      const args: ASTNode[] = [];
      if (this.peek().type !== "rparen") {
        args.push(this.parseComparison());
        while (this.match("comma")) {
          args.push(this.parseComparison());
        }
      }
      this.eat("rparen");
      return { type: "call", name: t.value, args };
    }
    throw err(`Unexpected token '${t.value}'`, t.pos);
  }
}

function tokenToOp(t: TokenType): BinOp {
  switch (t) {
    case "lt":
      return "<";
    case "le":
      return "<=";
    case "gt":
      return ">";
    case "ge":
      return ">=";
    case "eqeq":
      return "==";
    case "neq":
      return "!=";
    default:
      throw new Error(`not a comparison: ${t}`);
  }
}

function err(message: string, pos: number): ParseError & Error {
  const e = new Error(message) as ParseError & Error;
  e.pos = pos;
  return e;
}

export function parseExpression(src: string): ASTNode {
  const tokens = tokenize(src);
  const p = new Parser(tokens);
  return p.parseExpr();
}

// Parse a single line (already trimmed, no leading/trailing whitespace ignored).
export function parseLine(raw: string): ParsedLine {
  const trimmed = raw.trim();
  if (trimmed === "") return { kind: "plain", raw };

  // Formula: starts with '='
  if (trimmed.startsWith("=") && !trimmed.startsWith("==")) {
    const exprSrc = trimmed.slice(1);
    try {
      const expr = parseExpression(exprSrc);
      return { kind: "formula", expr, raw };
    } catch (e) {
      throw e;
    }
  }

  // Declaration: ident '=' expr (single '=' not followed by another '=')
  const declMatch = matchDeclaration(trimmed);
  if (declMatch) {
    const { name, exprSrc } = declMatch;
    const expr = parseExpression(exprSrc);
    return { kind: "declaration", name, expr, raw };
  }

  return { kind: "plain", raw };
}

function matchDeclaration(
  src: string,
): { name: string; exprSrc: string } | null {
  // ident, optional spaces, '=' (not '=='), then anything
  let i = 0;
  if (i >= src.length) return null;
  const first = src[i]!;
  if (!/[A-Za-z_]/.test(first)) return null;
  while (i < src.length && /[A-Za-z0-9_]/.test(src[i]!)) i++;
  const name = src.slice(0, i);
  while (i < src.length && (src[i] === " " || src[i] === "\t")) i++;
  if (src[i] !== "=") return null;
  if (src[i + 1] === "=") return null;
  i++;
  // allow leading '=' (so "x = =$a" treated as declaration whose expr is "=$a"?
  // No: expr is just expression after '='. We don't support nested formula prefix.
  const exprSrc = src.slice(i).trim();
  if (exprSrc === "") return null;
  // If exprSrc starts with '=', strip it (so "total = =$a+$b" is allowed as
  // syntactic sugar for "total = $a+$b").
  const cleaned = exprSrc.startsWith("=") ? exprSrc.slice(1).trim() : exprSrc;
  if (cleaned === "") return null;
  return { name, exprSrc: cleaned };
}

export { TokenizeError };
