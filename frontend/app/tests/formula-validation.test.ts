import { describe, expect, it } from "vitest";
import {
  analyzeParentheses,
  completeMissingClosingParentheses,
  diagnoseFormulaAst,
  formulasAreEquivalent,
} from "../formula/formula-validation";
import { binary, lit, ref } from "../formula/ast";

describe("kiểm tra dấu ngoặc công thức", () => {
  it("nhận biết công thức đã cân bằng", () => {
    expect(analyzeParentheses("ROUND(([a] + 2) / 3)").balanced).toBe(true);
  });

  it("đếm dấu đóng còn thiếu và tự bổ sung ở cuối", () => {
    const result = completeMissingClosingParentheses("ROUND(([a] + 2");
    expect(result).toEqual({ source: "ROUND(([a] + 2))", addedCount: 2 });
  });

  it("không tự sửa khi có dấu đóng thừa", () => {
    const analysis = analyzeParentheses("([a] + 2))");
    expect(analysis.unexpectedClosingIndexes).toEqual([9]);
    expect(completeMissingClosingParentheses("([a] + 2))").addedCount).toBe(0);
  });

  it("bỏ qua dấu ngoặc nằm trong chuỗi và reference", () => {
    expect(analyzeParentheses('IF(TRUE, "Nội dung (mẫu)", [ref:field(code)])').balanced).toBe(true);
  });

  it("nhận biết công thức riêng có cùng ý nghĩa với công thức mẫu", () => {
    const template = binary("*", ref("reduction"), lit(2));

    expect(formulasAreEquivalent(template, binary("*", ref("reduction"), lit(2)))).toBe(true);
    expect(formulasAreEquivalent(template, binary("*", ref("reduction"), lit(3)))).toBe(false);
  });

  it("chẩn đoán đúng hàm không tồn tại và sai số lượng tham số", () => {
    expect(
      diagnoseFormulaAst({ kind: "function", name: "FOOBAR", args: [lit(1), lit(2)] }),
    ).toContain("FOOBAR");
    expect(diagnoseFormulaAst({ kind: "function", name: "IFBLANK", args: [lit(1)] })).toContain(
      "IFBLANK",
    );
    expect(diagnoseFormulaAst({ kind: "function", name: "ROUND", args: [lit(3.6)] })).toBeUndefined();
    expect(
      diagnoseFormulaAst({ kind: "function", name: "IFBLANK", args: [lit(null), lit(5)] }),
    ).toBeUndefined();
  });
});
