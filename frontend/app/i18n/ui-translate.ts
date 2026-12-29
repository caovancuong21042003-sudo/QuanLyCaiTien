import type { AppLanguage } from "./messages";
import { getCurrentLanguage } from "./lang-store";
import { translateDynamicUiJa, uiPhrasesJa } from "./ui-phrases-ja";

function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, k) =>
    params[k] !== undefined ? String(params[k]) : `{${k}}`,
  );
}

/**
 * Dịch nhãn/câu giao diện từ Tiếng Việt gốc sang ngôn ngữ hiện hành (`vi` hoặc `ja`).
 * - Khi `vi`: trả nguyên văn tiếng Việt (đảm bảo 100% tương thích các test tiếng Việt hiện có).
 * - Khi `ja`: tra bảng từ điển UI tĩnh -> quy tắc mẫu động -> fallback tiếng Việt.
 */
export function translateUi(
  viText: string,
  params?: Record<string, string | number>,
  lang: AppLanguage = getCurrentLanguage(),
): string {
  if (lang === "vi") return interpolate(viText, params);

  const normalized = viText.replace(/\s+/g, " ").trim();
  const exactTemplate = uiPhrasesJa[viText] ?? uiPhrasesJa[normalized];
  if (exactTemplate) return interpolate(exactTemplate, params);

  const interpolated = interpolate(viText, params);
  const normalizedInterpolated = interpolated.replace(/\s+/g, " ").trim();
  const exactInterpolated = uiPhrasesJa[interpolated] ?? uiPhrasesJa[normalizedInterpolated];
  if (exactInterpolated) return exactInterpolated;

  const dynamic = translateDynamicUiJa(normalizedInterpolated);
  if (dynamic) return dynamic;

  return interpolated;
}

export function translateMonth(month: number, lang: AppLanguage = getCurrentLanguage()): string {
  return lang === "ja" ? `${month}月度` : `T${month}`;
}
