import type { ChartDefinition, KkvState } from "./types";
import { createClientId } from "../utils/id";

export function createChartDefinition(
  state: KkvState,
  dashboardScope: NonNullable<ChartDefinition["dashboardScope"]>,
): ChartDefinition {
  const row = state.summaryRows.find((item) => item.enabled && item.showInMonthlyColumns);
  const availableMetrics = state.monthlySummaryMetrics.filter(
    (item) => item.enabled && item.semanticType === "Number",
  );
  const field =
    dashboardScope === "summary"
      ? (availableMetrics.find((item) => item.code === "savingUsd") ?? availableMetrics[0])
      : (state.fieldDefinitions.find((item) => item.code === "savingUsd") ??
        state.fieldDefinitions.find(
          (item) => item.scope === "monthly" && item.semanticType === "Number",
        ));
  const column = state.monthlyColumns[0];
  const scopeCharts = (state.chartDefinitions ?? []).filter(
    (item) => (item.dashboardScope ?? "summary") === dashboardScope,
  );

  return {
    id: createClientId("chart"),
    name: "Biểu đồ mới",
    description: "",
    dashboardScope,
    categoryAxis: "month",
    presentation: "cartesian",
    filterScope: "followPageFilters",
    size: "half",
    height: "medium",
    orientation: "vertical",
    categorySort: "source",

    columnMode: "grouped",
    sortOrder: Math.max(0, ...scopeCharts.map((item) => item.sortOrder)) + 10,
    series: [
      {
        id: createClientId("chart-series"),
        label: column?.label ?? "Chuỗi 1",
        sourceKind: dashboardScope === "project" ? "monthlyField" : "summaryRow",
        summaryRowId: dashboardScope === "summary" ? row?.id : undefined,
        ...(dashboardScope === "project"
          ? { fieldId: field?.id ?? "", metricId: undefined }
          : { metricId: field?.id ?? "", fieldId: undefined }),
        columnId: column?.id ?? "",
        renderer: "column",
        valueAxis: "left",
        color: "#135D66",
        showValue: false,
      },
    ],
  };
}
