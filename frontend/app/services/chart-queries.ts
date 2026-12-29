import type { ChartDefinition, KkvState, Project } from "../domain/types";
import type { CalculationQuery } from "./calculations-api";

export function chartQueries(
  state: KkvState,
  chart: ChartDefinition,
  projects: Project[],
): CalculationQuery[] {
  return chart.series.flatMap<CalculationQuery>((series) => {
    const fieldId =
      series.sourceKind === "monthlyField" ? (series.fieldId ?? "") : (series.metricId ?? "");
    if (!series.columnId || !fieldId) return [];
    const base = {
      year: state.selectedYear,
      columnId: series.columnId,
      fieldId,
    };
    if (chart.categoryAxis === "month") {
      const representativeId = projects[0]?.id;
      if (!representativeId) return [];
      if (series.sourceKind === "summaryRow" && !series.summaryRowId) return [];
      return state.periods.map((period) => ({
        ...base,
        projectId: representativeId,
        month: period.month,
        kind: series.sourceKind === "monthlyField" ? ("field" as const) : ("summaryRow" as const),
        summaryId: series.summaryRowId,
      }));
    }
    if (series.sourceKind === "summaryColumn" && !series.summaryColumnId) return [];
    return projects.map((project) => ({
      ...base,
      projectId: project.id,
      month: series.month ?? 12,
      kind:
        series.sourceKind === "summaryColumn"
          ? ("summaryColumn" as const)
          : series.sourceKind === "monthlyField"
            ? ("field" as const)
            : ("metric" as const),
      summaryId: series.summaryColumnId,
    }));
  });
}
