import { isReservedSqlWord } from "@workspace/schemas/visual-query";

/** SQL as words, names, values and signs: as much as reading a SELECT takes. */

export class SqlSyntaxError extends Error {}

export interface SqlToken {
  kind: "word" | "quoted" | "string" | "number" | "op";
  text: string;
  /** Lower-case word, or the name inside the quotes. */
  value: string;
  start: number;
  end: number;
}

const OPERATORS = ["::", "<=", ">=", "<>", "!=", "||", "->>", "->", ":=", "=="];

export function tokenizeSql(sql: string): { tokens: SqlToken[]; hasComments: boolean } {
  const tokens: SqlToken[] = [];
  let hasComments = false;
  let i = 0;
  const push = (kind: SqlToken["kind"], end: number, value: string) => {
    tokens.push({ kind, text: sql.slice(i, end), value, start: i, end });
    i = end;
  };
  /** The end of a quoted run; a doubled quote stands for itself. */
  const quotedEnd = (quote: string): number => {
    let j = i + 1;
    while (j < sql.length) {
      if (sql[j] === quote) {
        if (sql[j + 1] !== quote) return j + 1;
        j += 1;
      }
      j += 1;
    }
    throw new SqlSyntaxError();
  };
  while (i < sql.length) {
    const rest = sql.slice(i, i + 80);
    const ch = sql[i]!;
    if (/\s/.test(ch)) {
      i += 1;
    } else if (rest.startsWith("--")) {
      hasComments = true;
      const end = sql.indexOf("\n", i);
      i = end < 0 ? sql.length : end;
    } else if (rest.startsWith("/*")) {
      hasComments = true;
      const end = sql.indexOf("*/", i + 2);
      if (end < 0) throw new SqlSyntaxError();
      i = end + 2;
    } else if (ch === "'") {
      const end = quotedEnd("'");
      push("string", end, sql.slice(i + 1, end - 1).replace(/''/g, "'"));
    } else if (ch === '"') {
      const end = quotedEnd('"');
      push("quoted", end, sql.slice(i + 1, end - 1).replace(/""/g, '"'));
    } else if (/[A-Za-z_\u0080-\uffff]/.test(ch)) {
      const word = /^[\w$\u0080-\uffff]+/.exec(sql.slice(i))![0];
      push("word", i + word.length, word.toLowerCase());
    } else if (/\d/.test(ch) || (ch === "." && /\d/.test(sql[i + 1] ?? ""))) {
      const number = /^(?:\d[\d_]*\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(sql.slice(i))![0];
      push("number", i + number.length, number);
    } else {
      const op = OPERATORS.filter((o) => rest.startsWith(o)).sort(
        (a, b) => b.length - a.length,
      )[0];
      push("op", i + (op ?? ch).length, op ?? ch);
    }
  }
  return { tokens, hasComments };
}

export const isWord = (token: SqlToken | undefined, ...words: string[]) =>
  token?.kind === "word" && words.includes(token.value);
export const isOp = (token: SqlToken | undefined, op: string) =>
  token?.kind === "op" && token.value === op;
export const isName = (token: SqlToken | undefined) =>
  token?.kind === "quoted" ||
  (token?.kind === "word" && !isReservedSqlWord(token.value));

/** Whether a piece of SQL reads from the table with this alias. */
export function mentionsAlias(text: string, alias: string): boolean {
  const { tokens } = tokenizeSql(text);
  return tokens.some((_, i) => isAliasAt(tokens, i, alias));
}

/** The same piece of SQL after a table got another alias. */
export function renameAliasIn(text: string, from: string, to: string): string {
  const { tokens } = tokenizeSql(text);
  let out = "";
  let at = 0;
  tokens.forEach((token, i) => {
    if (!isAliasAt(tokens, i, from)) return;
    out += text.slice(at, token.start) + to;
    at = token.end;
  });
  return out + text.slice(at);
}

function isAliasAt(tokens: readonly SqlToken[], i: number, alias: string): boolean {
  return (
    (tokens[i]!.kind === "word" || tokens[i]!.kind === "quoted") &&
    tokens[i]!.value.toLowerCase() === alias.toLowerCase() &&
    isOp(tokens[i + 1], ".") &&
    !isOp(tokens[i - 1], ".")
  );
}
