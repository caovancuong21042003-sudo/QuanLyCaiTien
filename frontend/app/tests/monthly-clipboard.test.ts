import { describe, expect, it } from "vitest";
import {
  parseMonthlyClipboardValue,
  readMonthlyClipboard,
  writeMonthlyClipboard,
} from "../domain/monthly-clipboard";
import type { ProjectFieldDefinition, SemanticType } from "../domain/types";

const field = (semanticType: SemanticType) => ({ semanticType }) as ProjectFieldDefinition;

describe("monthly data clipboard", () => {
  it("keeps relative positions, blank cells, and Excel row endings", () => {
    expect(readMonthlyClipboard("1\t\t3\r\n4\t5\t\r\n")).toEqual([
      ["1", "", "3"],
      ["4", "5", ""],
    ]);
  });

  it("keeps quoted tabs, newlines, and quotes in a single cell", () => {
    const rows = [
      ["Dòng 1\r\nDòng 2", 'Có "ngoặc"\tvà tab', ""],
      ["", "0"],
    ];
    expect(readMonthlyClipboard(writeMonthlyClipboard(rows))).toEqual(rows);
    expect(() => readMonthlyClipboard('1\t"chưa đóng')).toThrow();
  });

  it("parses Vietnamese numeric and date input and rejects invalid values", () => {
    expect(parseMonthlyClipboardValue("1.234,5", field("Number"))).toBe(1234.5);
    expect(parseMonthlyClipboardValue("1,234.5", field("Number"))).toBe(1234.5);
    expect(parseMonthlyClipboardValue("$1,200.50", field("Number"))).toBe(1200.5);
    expect(parseMonthlyClipboardValue("-$540.0", field("Number"))).toBe(-540);
    expect(parseMonthlyClipboardValue("¥1,200", field("Number"))).toBe(1200);
    expect(parseMonthlyClipboardValue("15%", field("Number"))).toBe(15);
    expect(parseMonthlyClipboardValue("2,1%", field("Number"))).toBe(2.1);
    expect(parseMonthlyClipboardValue("1.234", field("Number"))).toBe(1.234);
    expect(parseMonthlyClipboardValue("0", field("Number"))).toBe(0);
    expect(parseMonthlyClipboardValue("", field("Number"))).toBeNull();
    expect(() => parseMonthlyClipboardValue("abc", field("Number"))).toThrow();
    expect(parseMonthlyClipboardValue("29/02/2024", field("Date"))).toBe("2024-02-29");
    expect(() => parseMonthlyClipboardValue("29/02/2026", field("Date"))).toThrow();
    expect(parseMonthlyClipboardValue("Không", field("Boolean"))).toBe(false);
  });
});
