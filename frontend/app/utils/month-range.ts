import { translateMonth, translateUi } from "../i18n/ui-translate";

const DEFAULT_MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

const normalizedMonths = (months: number[]) =>
  [...new Set(months)]
    .filter((month) => Number.isInteger(month) && month >= 1 && month <= 12)
    .sort((first, second) => first - second);

export function formatMonthRange(months: number[], allMonths = DEFAULT_MONTHS): string {
  const normalized = normalizedMonths(months);
  const normalizedAll = normalizedMonths(allMonths);
  if (!normalized.length) return translateUi("Chưa áp dụng");
  if (
    normalized.length === normalizedAll.length &&
    normalized.every((month, index) => month === normalizedAll[index])
  )
    return translateUi("Tất cả các tháng");

  const ranges: string[] = [];
  let rangeStart = normalized[0];
  let previous = normalized[0];
  const fmtSpan = (a: number, b: number) =>
    a === b ? translateMonth(a) : translateUi(`T${a}–T${b}`);
  for (const month of normalized.slice(1)) {
    if (month === previous + 1) {
      previous = month;
      continue;
    }
    ranges.push(fmtSpan(rangeStart, previous));
    rangeStart = month;
    previous = month;
  }
  ranges.push(fmtSpan(rangeStart, previous));
  return ranges.join(", ");
}

export function formatMonthApplication(months: number[], allMonths = DEFAULT_MONTHS): string {
  const normalized = normalizedMonths(months);
  const normalizedAll = normalizedMonths(allMonths);
  if (!normalized.length) return translateUi("Chưa áp dụng tháng nào");
  if (
    normalized.length === normalizedAll.length &&
    normalized.every((month, index) => month === normalizedAll[index])
  )
    return translateUi("Áp dụng tất cả các tháng");
  return translateUi(`Áp dụng ${formatMonthRange(months, allMonths)}`);
}

export function formatMonthSelectionSummary(months: number[], allMonths = DEFAULT_MONTHS): string {
  const normalized = normalizedMonths(months);
  const normalizedAll = normalizedMonths(allMonths);
  if (!normalized.length) return translateUi("Chưa chọn tháng nào");
  if (
    normalized.length === normalizedAll.length &&
    normalized.every((month, index) => month === normalizedAll[index])
  )
    return translateUi("Tất cả các tháng");
  if (normalized.length === 1) return translateUi(`Tháng ${normalized[0]}`);

  const isContinuous = normalized.every(
    (month, index) => index === 0 || month === normalized[index - 1] + 1,
  );
  if (isContinuous) return translateUi(`Tháng ${normalized[0]}–${normalized.at(-1)}`);
  return translateUi(`${normalized.length} tháng đã chọn`);
}
