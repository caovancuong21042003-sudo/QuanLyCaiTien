import { expect, it } from "vitest";
import { CalculationReader } from "../services/calculation-reader";
import { createSeedState } from "../../test-data/seed";
import { attachServerCalculations } from "../services/calculation-cache";
import { scalar, valueResult } from "../domain/calculation-result";
import { chartQueries } from "../services/chart-queries";

it("reads entered values immediately but never calculates a missing derived result", () => {
  const state = createSeedState();
  const engine = new CalculationReader(state);
  const project = state.projects[0];
  const input = state.monthlyValues.find(
    (v) =>
      v.projectId === project.id &&
      !engine.formulaExpression(project.id, v.fieldId, v.year, v.month, v.columnId),
  )!;
  expect(input).toBeDefined();
  expect(
    engine.calculate(project.id, input.fieldId, input.year, input.month, input.columnId).value,
  ).toEqual(scalar(input.value));
  expect(
    engine.calculateMetric(project.id, state.monthlySummaryMetrics[0].id, project.year, 1, "actual")
      .state,
  ).toBe("Null");
  const derived = state.fieldDefinitions.find((f) =>
    engine.formulaExpression(project.id, f.id, project.year, 1, "actual"),
  )!;
  expect(derived).toBeDefined();
  expect(engine.calculate(project.id, derived.id, project.year, 1, "actual").state).toBe("Null");
});
it("reads the correct filter cache for summary intersections", () => {
  const state = createSeedState();
  const ids = [state.projects[0].id];
  const key = `summary-row-column|row|column|metric|${state.selectedYear}|actual`;
  attachServerCalculations(state, { [key]: valueResult(scalar(99)) }, ids);
  expect(
    new CalculationReader(state, { filteredProjectIds: ids }).calculateSummaryRowAtSummaryColumn(
      ids[0],
      "row",
      "metric",
      state.selectedYear,
      "column",
      "actual",
    ).value,
  ).toEqual(scalar(99));
  expect(
    new CalculationReader(state).calculateSummaryRowAtSummaryColumn(
      ids[0],
      "row",
      "metric",
      state.selectedYear,
      "column",
      "actual",
    ).state,
  ).toBe("Null");
});
it("requests only cells referenced by the displayed chart", () => {
  const state = createSeedState();
  const chart = state.chartDefinitions.find((c) => c.id === "chart-monthly-saving")!;
  const queries = chartQueries(state, chart, state.projects.slice(0, 1));
  expect(queries).toHaveLength(chart.series.length * 12);
  expect(
    queries.every((q) =>
      chart.series.some((s) => s.columnId === q.columnId && s.metricId === q.fieldId),
    ),
  ).toBe(true);
  expect(queries.every((q) => q.kind === "summaryRow")).toBe(true);
});
