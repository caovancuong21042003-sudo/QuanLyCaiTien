import { parseEditorValue } from "./field-behavior";
import type { ProjectFieldDefinition } from "./types";
import { translateUi } from "../i18n/ui-translate";

export function readMonthlyClipboard(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"' && (quoted || (!cell && (index === 0 || /[\t\r\n]/.test(text[index - 1]))))) {
      if (quoted && text[index + 1] === '"') {
        cell += '"';
        index++;
      } else quoted = !quoted;
    } else if (!quoted && /[\t\r\n]/.test(char)) {
      rows[rows.length - 1].push(cell);
      cell = "";
      if (char !== "\t") {
        if (char === "\r" && text[index + 1] === "\n") index++;
        if (index === text.length - 1) return rows;
        rows.push([]);
      }
    } else cell += char;
  }
  if (quoted) throw new Error(translateUi("Nội dung dán có ô văn bản chưa đóng dấu ngoặc kép."));
  rows[rows.length - 1].push(cell);
  return rows;
}

export function writeMonthlyClipboard(rows: unknown[][]): string {
  return rows
    .map((row) =>
      row
        .map((value) => {
          const cell = value == null ? "" : String(value);
          return /["\r\n\t]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
        })
        .join("\t"),
    )
    .join("\n");
}

export function parseMonthlyClipboardValue(raw: string, field: ProjectFieldDefinition): unknown {
  if (field.semanticType === "Text") return parseEditorValue(raw, field);
  const value = raw.trim();
  if (!value) return null;
  if (field.semanticType === "Date") {
    const localDate = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    const iso = localDate
      ? [localDate[3], localDate[2].padStart(2, "0"), localDate[1].padStart(2, "0")].join("-")
      : value;
    const date = new Date(iso);
    if (
      /^\d{4}-\d{2}-\d{2}$/.test(iso) &&
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === iso
    )
      return iso;
    throw new Error(translateUi("Ngày phải theo định dạng DD/MM/YYYY hoặc YYYY-MM-DD."));
  }
  if (field.semanticType === "Boolean") {
    const normalized = value.toLocaleLowerCase("vi");
    if (["true", "có", "あり"].includes(normalized)) return true;
    if (["false", "không", "なし"].includes(normalized)) return false;
    throw new Error(translateUi("Giá trị phải là Có hoặc Không."));
  }
  // Hỗ trợ định dạng Việt Nam (1.000.000 hoặc 1.234,5), Mỹ (1,000,000 hoặc 1,234.5),
  // ký tự tiền tệ / phần trăm từ Excel ($1,200.50, -$540, ¥1,200, 15%, 2,1%)
  // và số thập phân chuẩn (1.234 giữ nguyên thập phân, 12,5 đổi thành 12.5).
  let compact = value.replaceAll(/\s+/g, "");
  const hadCurrency = /^[-+]?[$¥₫€£]|[$¥₫€£]$/.test(compact);
  compact = compact
    .replace(/^([-+]?)[$¥₫€£]+/, "$1")
    .replace(/[$¥₫€£%]+$/, "");
  let normalized = compact;
  if (
    /^[-+]?\d{1,3}(\.\d{3})+(,\d+)$/.test(compact) ||
    /^[-+]?\d{1,3}(\.\d{3}){2,}$/.test(compact)
  ) {
    // 1.234,5 hoặc 1.000.000 (VN không mơ hồ)
    normalized = compact.replaceAll(".", "").replace(",", ".");
  } else if (
    /^[-+]?\d{1,3}(,\d{3})+(\.\d+)$/.test(compact) ||
    /^[-+]?\d{1,3}(,\d{3}){2,}$/.test(compact) ||
    (hadCurrency && /^[-+]?\d{1,3}(,\d{3})+$/.test(compact))
  ) {
    // 1,234.5, 1,000,000 hoặc tiền tệ $1,200 / ¥1,200 (US/JP không mơ hồ)
    normalized = compact.replaceAll(",", "");
  } else if (/^[-+]?\d+,\d+$/.test(compact)) {
    // 12,5 (VN thập phân không phân nhóm)
    normalized = compact.replace(",", ".");
  }
  const parsed = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(normalized)
    ? parseEditorValue(normalized, field)
    : null;
  if (parsed == null) throw new Error(translateUi("Giá trị phải là số."));
  return parsed;
}
