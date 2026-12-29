import { describe, expect, it } from "vitest";
import { createSeedState } from "../../test-data/seed";
import { buildChartData as readChartData } from "../domain/chart-data";
import { FormulaEngine } from "../formula/formula-engine";
const buildChartData: typeof readChartData = (state, chart, projects) =>
  readChartData(
    state,
    chart,
    projects,
    new FormulaEngine(state, { filteredProjectIds: projects.map((p) => p.id) }),
  );
import type { ChartDefinition } from "../domain/types";
import { createChartDefinition } from "../domain/chart-definition";
import { attachServerCalculations } from "../services/calculation-cache";
import { scalar, valueResult } from "../domain/calculation-result";

describe("chart data", () => {
  it("biểu đồ đọc đúng kết quả backend theo bộ lọc", () => {
    const state = createSeedState();
    const chart = state.chartDefinitions.find((item) => item.id === "chart-monthly-saving")!;
    const projects = state.projects.slice(0, 1);
    const key = `summary-row-month|${chart.series[0].summaryRowId}|${chart.series[0].metricId}|${state.selectedYear}|1|${chart.series[0].columnId}`;
    attachServerCalculations(
      state,
      { [key]: valueResult(scalar(12345)) },
      projects.map((project) => project.id),
    );
    expect(buildChartData(state, chart, projects).series[0].values[0]).toBe(12345);
  });
  it("lưu columnId khi tạo biểu đồ mới, không lưu mã kỹ thuật của cột", () => {
    const state = createSeedState();
    state.monthlyColumns.unshift({
      id: "column-custom-id",
      code: "customTechnicalCode",
      label: "Cột tùy chỉnh",
      sortOrder: 0,
    });

    const chart = createChartDefinition(state, "summary");

    expect(chart.series[0].columnId).toBe("column-custom-id");
  });

  it("tách khóa nguồn biểu đồ tổng hợp và biểu đồ dự án", () => {
    const state = createSeedState();
    const summarySeries = state.chartDefinitions
      .filter((chart) => chart.dashboardScope === "summary")
      .flatMap((chart) => chart.series);
    const projectSeries = state.chartDefinitions
      .filter((chart) => chart.dashboardScope === "project")
      .flatMap((chart) => chart.series);

    expect(summarySeries.every((series) => Boolean(series.metricId) && !series.fieldId)).toBe(true);
    expect(projectSeries.every((series) => Boolean(series.fieldId) && !series.metricId)).toBe(true);
  });

  it("uses the configured summary row for all twelve months", () => {
    const state = createSeedState();
    const chart = state.chartDefinitions.find((item) => item.id === "chart-monthly-saving")!;
    const projects = state.projects.filter((project) => project.year === state.selectedYear);

    const data = buildChartData(state, chart, projects);

    expect(data.categories).toHaveLength(12);
    expect(data.categories[0]).toEqual({ key: "m:1", label: "T1" });
    expect(data.series).toHaveLength(2);
    expect(data.series[0].values.some((value) => value != null)).toBe(true);
    expect(data.series[1].values.some((value) => value != null)).toBe(true);
  });

  it("applies the filtered project scope before calculating a summary row", () => {
    const state = createSeedState();
    const chart = state.chartDefinitions.find((item) => item.id === "chart-monthly-saving")!;
    const projects = state.projects.filter((project) => project.year === state.selectedYear);

    const allData = buildChartData(state, chart, projects);
    const oneProjectData = buildChartData(state, chart, projects.slice(0, 1));

    expect(oneProjectData.series[0].values).not.toEqual(allData.series[0].values);
  });

  it("keeps projects on a stable project axis", () => {
    const state = createSeedState();
    const projects = state.projects
      .filter((project) => project.year === state.selectedYear)
      .slice(0, 3)
      .reverse();
    const chart: ChartDefinition = {
      id: "project-chart",
      name: "Theo dự án",
      categoryAxis: "project",
      filterScope: "followPageFilters",
      size: "half",
      height: "small",
      sortOrder: 1,
      series: [
        {
          id: "project-series",
          label: "Hiệu quả",
          sourceKind: "monthlyField",
          fieldId: "savingUsd",
          columnId: "actual",
          month: 5,
          renderer: "column",
          valueAxis: "left",
          color: "#135D66",
          showValue: false,
        },
      ],
    };

    const data = buildChartData(state, chart, projects);

    expect(data.categories.map((item) => item.key)).toEqual(projects.map((item) => item.id));
    expect(data.categories.map((item) => item.label)).toEqual(projects.map((item) => item.name));
  });

  it("compares annual summary values by project and sorts them by value", () => {
    const state = createSeedState();
    const chart = state.chartDefinitions.find(
      (item) => item.id === "chart-project-saving-comparison",
    )!;
    const projects = state.projects.filter((project) => project.year === state.selectedYear);

    const data = buildChartData(state, chart, projects);
    const values = data.series[0].values.filter((value): value is number => value != null);

    expect(data.categories).toHaveLength(projects.length);
    expect(values.length).toBeGreaterThan(0);
    expect(values).toEqual([...values].sort((left, right) => right - left));
  });

  it("reads monthly fields directly for the selected project dashboard", () => {
    const state = createSeedState();
    const chart = state.chartDefinitions.find(
      (item) => item.id === "chart-project-detail-monthly-saving",
    )!;
    const project = state.projects.find((item) => item.year === state.selectedYear)!;

    const data = buildChartData(state, chart, [project]);

    expect(data.categories).toHaveLength(12);
    expect(data.series).toHaveLength(2);
    expect(data.series[0].values.some((value) => value != null)).toBe(true);
  });

  it("keeps prefix and suffix as two independent chart decorations", () => {
    const state = createSeedState();
    const field = state.fieldDefinitions.find((item) => item.id === "savingUsd")!;
    field.prefix = "$";
    field.suffix = "USD";
    const chart = state.chartDefinitions.find(
      (item) => item.id === "chart-project-detail-monthly-saving",
    )!;
    const project = state.projects.find((item) => item.year === state.selectedYear)!;

    const data = buildChartData(state, chart, [project]);

    expect(data.series[0].prefix).toBe("$");
    expect(data.series[0].suffix).toBe("USD");
  });
});
