import type { CalculationResult } from "../domain/calculation-result";
import type { KkvState } from "../domain/types";
import {
  monthlyFieldColumns,
  monthlyFieldsForProject,
  projectFieldsForProject,
} from "../domain/metadata";
import { translateUi } from "../i18n/ui-translate";

export interface CalculationQuery {
  projectId: string;
  fieldId: string;
  year: number;
  month: number;
  columnId: string;
  kind?: "field" | "metric" | "summaryColumn" | "summaryRow" | "summaryIntersection";
  summaryId?: string;
  summaryColumnId?: string;
}

export function calculationQueries(state: KkvState): CalculationQuery[] {
  const fields = state.projects
    .filter((project) => project.year === state.selectedYear)
    .flatMap((project) =>
      [
        ...projectFieldsForProject(state, project.id),
        ...monthlyFieldsForProject(state, project.id),
      ].flatMap((field) =>
        state.periods.flatMap((period) =>
          (field.scope === "monthly"
            ? monthlyFieldColumns(state, project.id, field.id)
            : state.monthlyColumns
          ).map((column) => ({
            projectId: project.id,
            fieldId: field.id,
            year: project.year,
            month: period.month,
            columnId: column.id,
          })),
        ),
      ),
    );
  const projects = state.projects.filter((p) => p.year === state.selectedYear);
  const summary: CalculationQuery[] = [];
  for (const metric of state.monthlySummaryMetrics) {
    for (const column of state.monthlyColumns) {
      for (const project of projects) {
        for (const period of state.periods)
          summary.push({
            kind: "metric",
            projectId: project.id,
            fieldId: metric.id,
            year: state.selectedYear,
            month: period.month,
            columnId: column.id,
          });
        for (const group of state.summaryColumns)
          summary.push({
            kind: "summaryColumn",
            summaryId: group.id,
            projectId: project.id,
            fieldId: metric.id,
            year: state.selectedYear,
            month: 12,
            columnId: column.id,
          });
      }
      for (const row of state.summaryRows) {
        const base = {
          projectId: projects[0]?.id ?? "",
          fieldId: metric.id,
          year: state.selectedYear,
          columnId: column.id,
          summaryId: row.id,
        };
        for (const period of state.periods)
          summary.push({ ...base, kind: "summaryRow", month: period.month });
        for (const group of state.summaryColumns)
          summary.push({
            ...base,
            kind: "summaryIntersection",
            summaryColumnId: group.id,
            month: 12,
          });
      }
    }
  }
  return [...fields, ...summary];
}
export async function loadCalculations(
  state: KkvState,
  configurationVersion: string,
  dataVersion: string,
  signal: AbortSignal,
  filteredProjectIds?: readonly string[],
  requestedQueries?: CalculationQuery[],
) {
  const queries = requestedQueries ?? calculationQueries(state);
  const results: Record<string, CalculationResult> = {};
  for (let i = 0; i < queries.length; i += 2000) {
    const response = await fetch("/api/calculations/batch", {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        configurationVersion,
        dataVersion,
        projectVersions: Object.fromEntries(
          state.projects.map((project) => [project.id, project.version ?? ""]),
        ),
        queries: queries.slice(i, i + 2000),
        filteredProjectIds,
      }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok)
      throw Object.assign(
        new Error(
          body?.detail || translateUi(`Không thể tải kết quả tính từ máy chủ (HTTP ${response.status}).`),
        ),
        {
          status: response.status,
        },
      );
    Object.assign(results, body?.results ?? {});
  }
  return results;
}
