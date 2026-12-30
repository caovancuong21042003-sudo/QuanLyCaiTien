import type { FormulaAst } from "./ast";
import {
  canonicalFunctionName,
  formulaFunctionNames,
  hasValidFunctionArity,
} from "./function-catalog";
import { translateUi } from "../i18n/ui-translate";

const knownFunctionNames = new Set(formulaFunctionNames());

/** Tìm tên hàm không tồn tại hoặc sai số lượng tham số trong AST để báo lỗi cụ thể cho người dùng. */
export function diagnoseFormulaAst(ast: FormulaAst | null | undefined): string | undefined {
  if (!ast) return undefined;
  if (ast.kind === "binary") {
    return diagnoseFormulaAst(ast.left) ?? diagnoseFormulaAst(ast.right);
  }
  if (ast.kind === "function") {
    const rawName = ast.name.toUpperCase();
    const canonical = canonicalFunctionName(rawName);
    if (!knownFunctionNames.has(rawName) && !knownFunctionNames.has(canonical)) {
      return translateUi(`Hàm “${ast.name}” không được hỗ trợ.`);
    }
    if (!hasValidFunctionArity(canonical, ast.args.length)) {
      return translateUi(`Hàm ${canonical} sai số lượng tham số.`);
    }
    for (const arg of ast.args) {
      const nested = diagnoseFormulaAst(arg);
      if (nested) return nested;
    }
  }
  return undefined;
}

export interface ParenthesisAnalysis {
  missingClosingCount: number;
  unexpectedClosingIndexes: number[];
  unmatchedOpeningIndexes: number[];
  balanced: boolean;
}

/**
 * Kiểm tra ngoặc trên biểu thức nội bộ. Nội dung nằm trong chuỗi và reference
 * không tham gia cân bằng ngoặc vì đó là dữ liệu, không phải cú pháp công thức.
 */
export function analyzeParentheses(source: string): ParenthesisAnalysis {
  const openings: number[] = [];
  const unexpectedClosingIndexes: number[] = [];
  let insideString = false;
  let insideReference = false;

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === '"' && !insideReference) {
      insideString = !insideString;
      continue;
    }
    if (insideString) continue;
    if (character === "[") {
      insideReference = true;
      continue;
    }
    if (character === "]" && insideReference) {
      insideReference = false;
      continue;
    }
    if (insideReference) continue;

    if (character === "(") openings.push(index);
    else if (character === ")") {
      if (openings.length) openings.pop();
      else unexpectedClosingIndexes.push(index);
    }
  }

  return {
    missingClosingCount: openings.length,
    unexpectedClosingIndexes,
    unmatchedOpeningIndexes: openings,
    balanced: openings.length === 0 && unexpectedClosingIndexes.length === 0,
  };
}

export function completeMissingClosingParentheses(source: string): {
  source: string;
  addedCount: number;
} {
  const analysis = analyzeParentheses(source);
  if (analysis.unexpectedClosingIndexes.length || !analysis.missingClosingCount)
    return { source, addedCount: 0 };
  return {
    source: `${source}${")".repeat(analysis.missingClosingCount)}`,
    addedCount: analysis.missingClosingCount,
  };
}

/** So sánh ý nghĩa công thức, không phụ thuộc label hiển thị hay ID bản ghi lưu trữ. */
export function formulasAreEquivalent(left: FormulaAst | undefined, right: FormulaAst) {
  return Boolean(left) && JSON.stringify(left) === JSON.stringify(right);
}
