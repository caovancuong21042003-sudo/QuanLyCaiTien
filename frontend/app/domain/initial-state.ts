import type { KkvState } from "./types";

/** State giao diện trước khi API tải xong; không chứa dữ liệu demo hoặc bản sao dữ liệu lưu. */
export function createInitialState(year = new Date().getFullYear()): KkvState {
  return {
    projectCatalogItems: [],
    projectInformationFields: [],
    selectedYear: year,
    availableYears: [year],
    periods: Array.from({ length: 12 }, (_, index) => ({
      month: index + 1,
      label: `T${index + 1}`,
    })),
    projects: [],
    fieldDefinitions: [],
    fieldValues: [],
    projectMonthlyLayouts: [],
    projectFieldConfigs: [],
    projectMonthlyFieldConfigs: [],
    projectFieldTemplates: [],
    monthlySummaryMetrics: [],
    summaryProjectColumns: [],
    columnGroups: [],
    monthlyColumns: [],
    summaryColumns: [],
    summaryRows: [],
    summaryFormulas: [],
    monthlyValues: [],
    calendarValues: [],
    formulaOverrides: [],
    projectFormulaOverrides: [],
    chartDefinitions: [],
  };
}
