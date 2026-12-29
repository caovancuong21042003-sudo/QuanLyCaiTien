import { describe, expect, it } from "vitest";
import { buildFormulaHoverContent } from "../components/formula-hover/useFormulaHoverCard";
import { createSeedState } from "../../test-data/seed";
import { ref } from "../formula/ast";
import { astToBusinessExpression } from "../formula/ast-utils";
import { FormulaEngine } from "../formula/formula-engine";
import { CalculationReader } from "../services/calculation-reader";
import { effectiveProjectField, summaryMetricAsField } from "../domain/metadata";

describe("Formula hover", () => {
  it("tạo cây phụ thuộc cho trường được tính bởi một công thức khác", () => {
    const state = createSeedState();
    const project = state.projects.find((item) => item.id === "project-3");
    const field = state.fieldDefinitions.find((item) => item.id === "savingUsd");
    expect(project).toBeDefined();
    expect(field).toBeDefined();
    if (!project || !field) return;

    const engine = new FormulaEngine(state);
    const reader = new CalculationReader(state);
    const result = engine.calculate(project.id, field.id, state.selectedYear, 3, "plan");
    const content = buildFormulaHoverContent({
      formula: reader.formulaExpression(project.id, field.id, state.selectedYear, 3, "plan"),
      result,
      state,
      projectId: project.id,
      resultField: field,
    });

    const calculatedInput = content?.inputs?.find((item) => item.label === "Giờ cải thiện");
    expect(content?.formula).toContain("Kế hoạch · Tháng 3");
    expect(reader.formulaExpression(project.id, field.id, state.selectedYear, 7, "plan")).toContain(
      "Kế hoạch · Tháng 7",
    );
    expect(calculatedInput?.formula).toBeTruthy();
    expect(calculatedInput?.context).toContain("T3");
    expect(calculatedInput?.children?.map((item) => item.label)).toEqual(
      expect.arrayContaining(["Sản lượng tháng", "Cycle hiện tại", "Cycle mục tiêu"]),
    );
  });

  it("hiển thị giá trị tham chiếu và kết quả với tiền tố, hậu tố theo dự án", () => {
    const state = createSeedState();
    const project = state.projects[0];
    const field = state.fieldDefinitions.find((item) => item.code === "targetMonthlySaving");
    expect(project).toBeDefined();
    expect(field).toBeDefined();
    if (!project || !field) return;
    state.projectFormulaOverrides = state.projectFormulaOverrides.filter(
      (item) => !(item.projectId === project.id && item.fieldId === field.id),
    );
    const reductionField = state.fieldDefinitions.find(
      (item) => item.code === "targetMonthlyReduction",
    );
    expect(reductionField).toBeDefined();
    if (!reductionField) return;
    reductionField.inputMode = "manual";
    reductionField.formula = undefined;
    const reductionValue = state.fieldValues.find(
      (item) => item.projectId === project.id && item.fieldId === reductionField.id,
    )!;
    reductionValue.value = {
      numericValue: 0.0005,
      leftNote: "Mức giảm",
      rightNote: "%/tháng",
    };
    const savingValue = state.fieldValues.find(
      (item) => item.projectId === project.id && item.fieldId === field.id,
    )!;
    savingValue.value = { numericValue: 106.20012, rightNote: "USD/tháng" };
    field.inputMode = "formula";
    field.formula = {
      id: "formula-test-saving",
      ast: ref(reductionField.id),
      internalExpression: `[ref:${reductionField.id}]`,
      businessExpression: `[${reductionField.label}]`,
    };
    state.projectFormulaOverrides.push({
      id: "formula-test-saving-project",
      projectId: project.id,
      fieldId: field.id,
      formula: field.formula,
    });

    const engine = new FormulaEngine(state);
    const formula = engine.formulaExpression(
      project.id,
      field.id,
      state.selectedYear,
      12,
      "actual",
    );
    const result = engine.evaluate(
      project.id,
      ref(reductionField.id),
      state.selectedYear,
      12,
      "actual",
    );
    const content = buildFormulaHoverContent({
      formula,
      result,
      state,
      projectId: project.id,
      resultField: field,
    });
    const expectedReductionLabel = effectiveProjectField(state, project.id, reductionField).label;
    expect(content?.inputs?.some((item) => item.label === expectedReductionLabel)).toBe(true);
    expect(content?.inputs?.some((item) => item.value.includes("Mức giảm"))).toBe(true);
    expect(content?.inputs?.some((item) => item.value.includes("%/tháng"))).toBe(true);
    expect(content?.inputs?.some((item) => item.label === "Hiện trạng")).toBe(false);
    expect(content?.inputs?.some((item) => item.label === "Mục tiêu đạt được")).toBe(false);
    expect(content?.result).toContain("USD/tháng");
  });

  it("chỉ hiển thị hai nguồn trực tiếp của công thức lũy kế tổng hợp", () => {
    const state = createSeedState();
    const project = state.projects[0];
    const metric = state.monthlySummaryMetrics.find((item) => item.id === "savingUsd");
    expect(project).toBeDefined();
    expect(metric).toBeDefined();
    if (!project || !metric) return;

    const engine = new FormulaEngine(state, {
      filteredProjectIds: state.projects.map((item) => item.id),
    });
    const result = engine.calculateSummaryRowAtMonth(
      project.id,
      "summary-row-cumulative",
      metric.id,
      state.selectedYear,
      2,
      "plan",
    );
    const definition = state.summaryFormulas.find(
      (item) =>
        item.targetKind === "row" &&
        item.summaryId === "summary-row-cumulative" &&
        item.metricId === metric.id &&
        item.columnId === "plan",
    )!;
    const content = buildFormulaHoverContent({
      formula: astToBusinessExpression(definition.formula.ast, state, undefined, "plan", 2),
      result,
      state,
      resultField: summaryMetricAsField(metric),
    });

    expect(content?.formula).toContain("[Tổng cộng · Hiệu quả · Kế hoạch · Tháng 2]");
    expect(astToBusinessExpression(definition.formula.ast, state)).toContain("Tháng hiện tại");
    expect(content?.inputs).toHaveLength(2);
    expect(content?.inputs?.map((item) => item.label)).toEqual([
      "Lũy kế · Hiệu quả",
      "Tổng cộng · Hiệu quả",
    ]);
    expect(content?.inputs?.map((item) => item.context)).toEqual([
      "Kế hoạch · T1",
      "Kế hoạch · T2",
    ]);
  });
});
