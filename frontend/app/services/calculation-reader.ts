import type { KkvState } from "../domain/types";
import { scalar, valueResult, type CalculationResult } from "../domain/calculation-result";
import {
  baseFormulaForProject,
  defaultMonthlyColumnId,
  fieldDefinitionForProject,
} from "../domain/metadata";
import { astToBusinessExpression } from "../formula/ast-utils";
import { calculationKey, serverCalculationsFor } from "./calculation-cache";

/** Reads server results; missing results remain empty until the API responds. */
export class CalculationReader {
  constructor(
    private readonly state: KkvState,
    private readonly context: { filteredProjectIds?: readonly string[] } = {},
  ) {}
  private result(key: string): CalculationResult {
    return (
      serverCalculationsFor(this.state, this.context.filteredProjectIds)?.[key] ??
      valueResult(scalar(null))
    );
  }
  calculate(
    projectId: string,
    fieldId: string,
    year: number,
    month: number,
    columnId = defaultMonthlyColumnId(this.state),
  ) {
    const server = serverCalculationsFor(this.state, this.context.filteredProjectIds)?.[
      calculationKey(projectId, fieldId, year, month, columnId)
    ];
    if (server) return server;
    const field = fieldDefinitionForProject(this.state, projectId, fieldId);
    if (!field || this.formulaExpression(projectId, fieldId, year, month, columnId))
      return valueResult(scalar(null));
    // Display the entered value immediately; derived values always await the API.
    const stored =
      field.scope === "project"
        ? this.state.fieldValues.find((v) => v.projectId === projectId && v.fieldId === fieldId)
        : field.scope === "calendar"
          ? this.state.calendarValues.find(
              (v) => v.fieldId === fieldId && v.year === year && v.month === month,
            )
          : this.state.monthlyValues.find(
              (v) =>
                v.projectId === projectId &&
                v.fieldId === fieldId &&
                v.year === year &&
                v.month === month &&
                v.columnId === columnId,
            );
    const raw = stored?.value;
    return valueResult(
      scalar(
        raw && typeof raw === "object" && "numericValue" in raw ? raw.numericValue : (raw ?? null),
      ),
      field.semanticType,
    );
  }
  calculateMetric(
    projectId: string,
    metricId: string,
    year: number,
    month: number,
    columnId = defaultMonthlyColumnId(this.state),
  ) {
    return this.result(`metric|${projectId}|${metricId}|${year}|${month}|${columnId}`);
  }
  calculateSummaryColumn(
    projectId: string,
    summaryColumnId: string,
    metricId: string,
    year: number,
    columnId: string,
  ) {
    return this.result(
      `summary-column|${projectId}|${summaryColumnId}|${metricId}|${year}|${columnId}`,
    );
  }
  calculateSummaryRowAtMonth(
    _projectId: string,
    summaryRowId: string,
    metricId: string,
    year: number,
    month: number,
    columnId: string,
  ) {
    return this.result(
      `summary-row-month|${summaryRowId}|${metricId}|${year}|${month}|${columnId}`,
    );
  }
  calculateSummaryRowAtSummaryColumn(
    _projectId: string,
    summaryRowId: string,
    metricId: string,
    year: number,
    summaryColumnId: string,
    columnId: string,
  ) {
    return this.result(
      `summary-row-column|${summaryRowId}|${summaryColumnId}|${metricId}|${year}|${columnId}`,
    );
  }
  formulaExpression(
    projectId: string,
    fieldId: string,
    year: number,
    month: number,
    columnId = defaultMonthlyColumnId(this.state),
  ): string | undefined {
    const field = fieldDefinitionForProject(this.state, projectId, fieldId);
    if (!field) return;
    const project = this.state.projects.find((item) => item.id === projectId);
    if (field.scope !== "calendar" && project && project.year !== year) return;
    const matches = this.state.formulaOverrides.filter(
      (item) =>
        item.fieldId === fieldId &&
        item.columnId === columnId &&
        item.year === year &&
        item.months.includes(month),
    );
    const formula =
      field.scope === "project"
        ? (this.state.projectFormulaOverrides.find(
            (item) => item.projectId === projectId && item.fieldId === fieldId,
          )?.formula ?? baseFormulaForProject(this.state, projectId, field, columnId))
        : field.scope === "calendar"
          ? field.inputMode === "formula"
            ? field.formula
            : undefined
          : ((
              matches.find((item) => item.projectId === projectId) ??
              matches.find((item) => !item.projectId)
            )?.formula ?? baseFormulaForProject(this.state, projectId, field, columnId));
    return formula
      ? astToBusinessExpression(formula.ast, this.state, projectId, columnId, month)
      : undefined;
  }
}
export type CalculationSource = Pick<
  CalculationReader,
  | "calculate"
  | "calculateMetric"
  | "calculateSummaryColumn"
  | "calculateSummaryRowAtMonth"
  | "calculateSummaryRowAtSummaryColumn"
>;
