export type TokenType =
  | "number"
  | "ident"
  | "varRef"
  | "lparen"
  | "rparen"
  | "comma"
  | "plus"
  | "minus"
  | "star"
  | "slash"
  | "percent"
  | "eq"
  | "lt"
  | "le"
  | "gt"
  | "ge"
  | "eqeq"
  | "neq"
  | "eof";

export interface Token {
  type: TokenType;
  value: string;
  pos: number;
}

const SINGLE: Record<string, TokenType> = {
  "(": "lparen",
  ")": "rparen",
  ",": "comma",
  "+": "plus",
  "-": "minus",
  "*": "star",
  "/": "slash",
  "%": "percent",
};

export class TokenizeError extends Error {
  constructor(
    message: string,
    public pos: number,
  ) {
    super(message);
  }
}

export function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const n = src.length;

  while (i < n) {
    const c = src[i]!;

    if (c === " " || c === "\t" || c === "\r" || c === "\n") {
      i++;
      continue;
    }

    if (SINGLE[c]) {
      tokens.push({ type: SINGLE[c]!, value: c, pos: i });
      i++;
      continue;
    }

    if (c === "=") {
      if (src[i + 1] === "=") {
        tokens.push({ type: "eqeq", value: "==", pos: i });
        i += 2;
      } else {
        tokens.push({ type: "eq", value: "=", pos: i });
        i++;
      }
      continue;
    }

    if (c === "<") {
      if (src[i + 1] === "=") {
        tokens.push({ type: "le", value: "<=", pos: i });
        i += 2;
      } else {
        tokens.push({ type: "lt", value: "<", pos: i });
        i++;
      }
      continue;
    }

    if (c === ">") {
      if (src[i + 1] === "=") {
        tokens.push({ type: "ge", value: ">=", pos: i });
        i += 2;
      } else {
        tokens.push({ type: "gt", value: ">", pos: i });
        i++;
      }
      continue;
    }

    if (c === "!" && src[i + 1] === "=") {
      tokens.push({ type: "neq", value: "!=", pos: i });
      i += 2;
      continue;
    }

    if (c === "$") {
      const start = i;
      i++;
      const nameStart = i;
      while (i < n && isIdentPart(src[i]!, i === nameStart)) i++;
      if (i === nameStart) {
        throw new TokenizeError("Expected variable name after '$'", start);
      }
      tokens.push({
        type: "varRef",
        value: src.slice(nameStart, i),
        pos: start,
      });
      continue;
    }

    if (isDigit(c) || (c === "." && isDigit(src[i + 1] ?? ""))) {
      const start = i;
      while (i < n && (isDigit(src[i]!) || src[i] === ".")) i++;
      tokens.push({ type: "number", value: src.slice(start, i), pos: start });
      continue;
    }

    if (isIdentPart(c, true)) {
      const start = i;
      while (i < n && isIdentPart(src[i]!, false)) i++;
      tokens.push({ type: "ident", value: src.slice(start, i), pos: start });
      continue;
    }

    throw new TokenizeError(`Unexpected character '${c}'`, i);
  }

  tokens.push({ type: "eof", value: "", pos: n });
  return tokens;
}

function isDigit(c: string): boolean {
  return c >= "0" && c <= "9";
}

function isIdentPart(c: string, first: boolean): boolean {
  if (c === "_") return true;
  if (c >= "a" && c <= "z") return true;
  if (c >= "A" && c <= "Z") return true;
  if (!first && c >= "0" && c <= "9") return true;
  return false;
}
