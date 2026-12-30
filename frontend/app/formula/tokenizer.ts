export type TokenType =
  | "number"
  | "string"
  | "identifier"
  | "reference"
  | "operator"
  | "leftParen"
  | "rightParen"
  | "comma"
  | "eof";
export interface Token {
  type: TokenType;
  value: string;
}

const twoCharOperators = [">=", "<=", "!=", "<>"];

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < source.length) {
    const character = source[index];
    if (/\s/.test(character)) {
      index += 1;
      continue;
    }
    if (character === "[") {
      const end = source.indexOf("]", index);
      if (end < 0) throw new Error("InvalidFormula");
      tokens.push({ type: "reference", value: source.slice(index + 1, end) });
      index = end + 1;
      continue;
    }
    if (/\d|\./.test(character)) {
      const match = source.slice(index).match(/^\d*\.?\d+/);
      if (!match) throw new Error("InvalidFormula");
      index += match[0].length;
      if (source[index] === "%") {
        // Hỗ trợ trực tiếp số phần trăm như 15% = 0.15, 2.5% = 0.025
        tokens.push({ type: "number", value: String(Number(match[0]) / 100) });
        index += 1;
      } else {
        tokens.push({ type: "number", value: match[0] });
      }
      continue;
    }
    if (character === '"') {
      const end = source.indexOf('"', index + 1);
      if (end < 0) throw new Error("InvalidFormula");
      tokens.push({ type: "string", value: source.slice(index + 1, end) });
      index = end + 1;
      continue;
    }
    if (/[A-Za-z_]/.test(character)) {
      const match = source.slice(index).match(/^[A-Za-z_][A-Za-z0-9_]*/)!;
      const value = match[0];
      const nextCharacter = source.slice(index + value.length).trimStart()[0];
      const prev = tokens[tokens.length - 1];
      const afterOperand =
        prev != null && ["number", "string", "reference", "rightParen"].includes(prev.type);
      const isLogicalOperator =
        ["AND", "OR"].includes(value.toUpperCase()) && (afterOperand || nextCharacter !== "(");
      tokens.push({
        type: isLogicalOperator ? "operator" : "identifier",
        value: value.toUpperCase(),
      });
      index += value.length;
      continue;
    }
    const pair = source.slice(index, index + 2);
    if (twoCharOperators.includes(pair)) {
      tokens.push({ type: "operator", value: pair === "<>" ? "!=" : pair });
      index += 2;
      continue;
    }
    if ("+-*/^><=".includes(character)) {
      tokens.push({ type: "operator", value: character });
      index += 1;
      continue;
    }
    // Hỗ trợ các ký hiệu toán tử Unicode thường gặp khi dán từ bên ngoài: × ÷ − –
    if (character === "×") {
      tokens.push({ type: "operator", value: "*" });
      index += 1;
      continue;
    }
    if (character === "÷") {
      tokens.push({ type: "operator", value: "/" });
      index += 1;
      continue;
    }
    if (character === "−" || character === "–") {
      tokens.push({ type: "operator", value: "-" });
      index += 1;
      continue;
    }
    if (character === "(") tokens.push({ type: "leftParen", value: character });
    else if (character === ")") tokens.push({ type: "rightParen", value: character });
    else if (character === "," || character === ";")
      tokens.push({ type: "comma", value: character });
    else throw new Error("InvalidFormula");
    index += 1;
  }
  return [...tokens, { type: "eof", value: "" }];
}
