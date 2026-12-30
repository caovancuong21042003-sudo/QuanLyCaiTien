import { describe, expect, it } from "vitest";
import { createSeedState } from "../../test-data/seed";
import { monthlyFieldForSummaryMetric } from "../domain/metadata";
import { FormulaEngine } from "../formula/formula-engine";
import { parseFormula } from "../formula/parser";

describe("cấu hình tổng hợp", () => {
  it("ghi đè Không tổng hợp loại dự án khỏi chỉ tiêu kế thừa từ mẫu", () => {
    const state = createSeedState();
    const project = state.projects.find(
      (candidate) => monthlyFieldForSummaryMetric(state, candidate.id, "savingUsd") != null,
    )!;
    const inheritedField = monthlyFieldForSummaryMetric(state, project.id, "savingUsd")!;

    const existing = state.projectMonthlyFieldConfigs.find(
      (config) => config.projectId === project.id && config.fieldId === inheritedField.id,
    );
    if (existing) existing.summaryMetricId = null;
    else
      state.projectMonthlyFieldConfigs.push({
        projectId: project.id,
        fieldId: inheritedField.id,
        summaryMetricId: null,
      });

    expect(monthlyFieldForSummaryMetric(state, project.id, "savingUsd")).toBeUndefined();
  });

  it("tổng hợp field riêng của dự án qua metricId thay vì dựa vào tên field", () => {
    const state = createSeedState();
    const project = state.projects[0];
    const source = state.fieldDefinitions.find((field) => field.id === "savingUsd")!;
    const privateField = {
      ...structuredClone(source),
      id: "private-saving-for-project-1",
      code: "privateSavingForProject1",
      label: "Giá trị cải tiến riêng",
      projectId: project.id,
      inputMode: "manual" as const,
      formula: undefined,
      columnFormulas: undefined,
    };
    state.fieldDefinitions.push(privateField);
    const inheritedSavingConfig = state.projectMonthlyFieldConfigs.find(
      (config) => config.projectId === project.id && config.fieldId === "savingUsd",
    );
    if (inheritedSavingConfig) inheritedSavingConfig.summaryMetricId = null;
    else
      state.projectMonthlyFieldConfigs.push({
        projectId: project.id,
        fieldId: "savingUsd",
        summaryMetricId: null,
      });
    state.projectMonthlyFieldConfigs.push({
      projectId: project.id,
      fieldId: privateField.id,
      visible: true,
      summaryMetricId: "savingUsd",
      allowedColumnIds: state.monthlyColumns.map((column) => column.id),
    });
    state.monthlyValues.push({
      projectId: project.id,
      fieldId: privateField.id,
      year: state.selectedYear,
      month: 1,
      columnId: "actual",
      value: 123,
    });

    const engine = new FormulaEngine(state, { filteredProjectIds: [project.id] });
    const result = engine.calculateSummaryRowAtMonth(
      project.id,
      "summary-row-total",
      "savingUsd",
      state.selectedYear,
      1,
      "actual",
    );

    expect(result.state).toBe("Value");
    expect(result.value).toEqual({ kind: "scalar", value: 123 });
    expect(result.trace.some((entry) => entry.fieldId === privateField.id)).toBe(true);
  });

  it("tạo Tổng năm và Tổng cộng dưới dạng metadata mặc định", () => {
    const state = createSeedState();

    expect(state.summaryColumns).toEqual([
      expect.objectContaining({
        code: "annualTotal",
        label: "Tổng năm",
        months: state.periods.map((period) => period.month),
        columnIds: state.monthlyColumns.map((column) => column.id),
        enabled: true,
      }),
    ]);
    expect(state.summaryRows[0]).toEqual(
      expect.objectContaining({
        code: "grandTotal",
        label: "Tổng cộng",
        showInMonthlyColumns: true,
        summaryColumnIds: ["summary-column-year"],
        enabled: true,
      }),
    );
    expect(state.summaryRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "cumulativeTotal",
          label: "Lũy kế",
          showInMonthlyColumns: true,
          summaryColumnIds: ["summary-column-year"],
        }),
      ]),
    );
    expect(state.summaryFormulas).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          targetKind: "column",
          summaryId: "summary-column-year",
          metricId: "savingUsd",
          columnId: "actual",
        }),
        expect.objectContaining({
          targetKind: "row",
          summaryId: "summary-row-total",
          metricId: "savingUsd",
          columnId: "actual",
        }),
      ]),
    );
    const monthlyTotal = state.summaryFormulas.find(
      (formula) =>
        formula.targetKind === "row" &&
        formula.metricId === "savingUsd" &&
        formula.columnId === "actual",
    );
    expect(monthlyTotal?.formula.ast).toMatchObject({
      kind: "function",
      args: [expect.objectContaining({ projectScope: "filtered" })],
    });
    const cumulativeTotal = state.summaryFormulas.find(
      (formula) =>
        formula.targetKind === "row" &&
        formula.summaryId === "summary-row-cumulative" &&
        formula.metricId === "savingUsd" &&
        formula.columnId === "actual",
    );
    expect(cumulativeTotal?.formula.ast).toMatchObject({ kind: "binary", operator: "+" });
    if (cumulativeTotal?.formula.ast.kind !== "binary")
      throw new Error("Công thức lũy kế chưa phải phép cộng theo tháng.");
    expect(cumulativeTotal.formula.ast.right).toMatchObject({
      kind: "summaryReference",
      summaryId: "summary-row-total",
      period: { kind: "current" },
    });
    expect(cumulativeTotal.formula.ast.left).toMatchObject({
      kind: "summaryReference",
      summaryId: "summary-row-cumulative",
      period: { kind: "previous" },
    });
  });

  it("lũy kế hiệu quả bằng tổng các dòng tổng cộng từ T1 đến tháng hiện tại", () => {
    const state = createSeedState();
    const projectIds = state.projects
      .filter((project) => project.year === state.selectedYear)
      .map((project) => project.id);
    const engine = new FormulaEngine(state, { filteredProjectIds: projectIds });

    for (const columnId of ["plan", "actual"]) {
      const totalFormula = state.summaryFormulas.find(
        (item) =>
          item.targetKind === "row" &&
          item.summaryId === "summary-row-total" &&
          item.metricId === "savingUsd" &&
          item.columnId === columnId,
      )!;
      const cumulativeFormula = state.summaryFormulas.find(
        (item) =>
          item.targetKind === "row" &&
          item.summaryId === "summary-row-cumulative" &&
          item.metricId === "savingUsd" &&
          item.columnId === columnId,
      )!;
      let expected = 0;

      for (let month = 1; month <= 12; month += 1) {
        const monthly = engine.evaluate(
          projectIds[0] ?? "",
          totalFormula.formula.ast,
          state.selectedYear,
          month,
          columnId,
        );
        const cumulative = engine.evaluate(
          projectIds[0] ?? "",
          cumulativeFormula.formula.ast,
          state.selectedYear,
          month,
          columnId,
        );
        const monthlyValue = monthly.value.kind === "scalar" ? monthly.value.value : null;
        const cumulativeValue = cumulative.value.kind === "scalar" ? cumulative.value.value : null;
        if (typeof monthlyValue === "number") expected += monthlyValue;
        expect(cumulativeValue).toBeCloseTo(expected, 8);
      }
    }
  });

  it("tham chiếu kết quả tổng hợp để tính chênh lệch lũy kế theo tháng và Tổng năm", () => {
    const state = createSeedState();
    const projectIds = state.projects
      .filter((project) => project.year === state.selectedYear)
      .map((project) => project.id);
    const engine = new FormulaEngine(state, { filteredProjectIds: projectIds });
    const projectId = projectIds[0] ?? "";

    for (let month = 1; month <= 12; month += 1) {
      const plan = engine.calculateSummaryRowAtMonth(
        projectId,
        "summary-row-cumulative",
        "savingUsd",
        state.selectedYear,
        month,
        "plan",
      );
      const actual = engine.calculateSummaryRowAtMonth(
        projectId,
        "summary-row-cumulative",
        "savingUsd",
        state.selectedYear,
        month,
        "actual",
      );
      const variance = engine.calculateSummaryRowAtMonth(
        projectId,
        "summary-row-cumulative-variance",
        "savingUsd",
        state.selectedYear,
        month,
        "actual",
      );
      const planValue = plan.value.kind === "scalar" ? Number(plan.value.value) : 0;
      const actualValue = actual.value.kind === "scalar" ? Number(actual.value.value) : 0;
      const varianceValue = variance.value.kind === "scalar" ? Number(variance.value.value) : 0;
      expect(varianceValue).toBeCloseTo(actualValue - planValue, 8);
    }

    const annualVariance = engine.calculateSummaryRowAtSummaryColumn(
      projectId,
      "summary-row-cumulative-variance",
      "savingUsd",
      state.selectedYear,
      "summary-column-year",
      "actual",
    );
    const annualPlan = engine.calculateSummaryRowAtSummaryColumn(
      projectId,
      "summary-row-cumulative",
      "savingUsd",
      state.selectedYear,
      "summary-column-year",
      "plan",
    );
    const annualActual = engine.calculateSummaryRowAtSummaryColumn(
      projectId,
      "summary-row-cumulative",
      "savingUsd",
      state.selectedYear,
      "summary-column-year",
      "actual",
    );
    const annualPlanValue = annualPlan.value.kind === "scalar" ? Number(annualPlan.value.value) : 0;
    const annualActualValue =
      annualActual.value.kind === "scalar" ? Number(annualActual.value.value) : 0;
    const annualVarianceValue =
      annualVariance.value.kind === "scalar" ? Number(annualVariance.value.value) : 0;
    expect(annualVarianceValue).toBeCloseTo(annualActualValue - annualPlanValue, 8);
  });

  it("đọc được cú pháp reference tổng hợp và chặn vòng lặp", () => {
    const ast = parseFormula(
      "[summary:row|summary-row-cumulative|savingUsd|actual|current] - [summary:row|summary-row-cumulative|savingUsd|plan|previous]",
    );
    expect(ast).toMatchObject({
      kind: "binary",
      left: {
        kind: "summaryReference",
        summaryKind: "row",
        columnId: "actual",
        period: { kind: "current" },
      },
      right: {
        kind: "summaryReference",
        summaryKind: "row",
        columnId: "plan",
        period: { kind: "previous" },
      },
    });

    const state = createSeedState();
    const variance = state.summaryFormulas.find(
      (item) => item.id === "summary-formula-cumulative-variance-saving-actual",
    )!;
    variance.formula.ast = {
      kind: "summaryReference",
      summaryKind: "row",
      summaryId: "summary-row-cumulative-variance",
      metricId: "savingUsd",
      columnId: "actual",
    };
    const engine = new FormulaEngine(state);
    const result = engine.calculateSummaryRowAtMonth(
      state.projects[0]?.id ?? "",
      "summary-row-cumulative-variance",
      "savingUsd",
      state.selectedYear,
      1,
      "actual",
    );
    expect(result).toMatchObject({ state: "Error", errorCode: "CircularDependency" });
  });

  it("ưu tiên công thức cột tổng hợp riêng theo projectId và fallback về công thức chung cho các dự án khác", () => {
    const state = createSeedState();
    const annualSummaryId = state.summaryColumns[0].id;
    const [projectA, projectB] = state.projects;
    const baseEngine = new FormulaEngine(state);
    const baseA = baseEngine.calculateSummaryColumn(
      projectA.id,
      annualSummaryId,
      "savingUsd",
      state.selectedYear,
      "actual",
    );
    const baseB = baseEngine.calculateSummaryColumn(
      projectB.id,
      annualSummaryId,
      "savingUsd",
      state.selectedYear,
      "actual",
    );

    // Ghi đè công thức Tổng năm cho riêng projectA thành hằng số 9999 để kiểm chứng tách biệt hoàn toàn
    state.summaryFormulas.push({
      id: "summary-formula-override-project-a",
      targetKind: "column",
      summaryId: annualSummaryId,
      metricId: "savingUsd",
      columnId: "actual",
      projectId: projectA.id,
      formula: {
        id: "formula-override-project-a",
        ast: { kind: "literal", value: 9999 },
        internalExpression: "9999",
        businessExpression: "9999",
      },
    });

    const overrideEngine = new FormulaEngine(state);
    const nextA = overrideEngine.calculateSummaryColumn(
      projectA.id,
      annualSummaryId,
      "savingUsd",
      state.selectedYear,
      "actual",
    );
    const nextB = overrideEngine.calculateSummaryColumn(
      projectB.id,
      annualSummaryId,
      "savingUsd",
      state.selectedYear,
      "actual",
    );

    expect(baseA.value.kind === "scalar" ? baseA.value.value : null).not.toBe(9999);
    expect(nextA.value.kind === "scalar" ? nextA.value.value : null).toBe(9999);
    expect(nextB.value.kind === "scalar" ? nextB.value.value : null).toBe(
      baseB.value.kind === "scalar" ? baseB.value.value : null,
    );
  });

  it("công thức cột tổng hợp riêng của dự án tham chiếu được trực tiếp trường riêng của dự án đó", () => {
    const state = createSeedState();
    const annualSummaryId = state.summaryColumns[0].id;
    const projectA = state.projects[0];
    const projectFieldId = "custom-project-bonus";
    state.fieldDefinitions.push({
      id: projectFieldId,
      code: projectFieldId,
      label: "Thưởng riêng dự án A",
      scope: "project",
      ownerType: "project",
      ownerId: projectA.id,
      columnType: "standalone",
      semanticType: "Number",
      displayMode: "number",
      displayPrecision: 2,
      inputMode: "manual",
      rowIndex: 1,
      sortOrder: 999,
    });
    state.fieldValues.push({
      projectId: projectA.id,
      fieldId: projectFieldId,
      value: 500,
    });

    const baseEngine = new FormulaEngine(state);
    const baseAnnual = baseEngine.calculateSummaryColumn(
      projectA.id,
      annualSummaryId,
      "savingUsd",
      state.selectedYear,
      "actual",
    );
    const baseNum = baseAnnual.value.kind === "scalar" ? Number(baseAnnual.value.value) : 0;
    expect(baseNum).toBeGreaterThan(0);

    state.summaryFormulas.push({
      id: "summary-formula-override-with-project-field",
      targetKind: "column",
      summaryId: annualSummaryId,
      metricId: "savingUsd",
      columnId: "actual",
      projectId: projectA.id,
      formula: {
        id: "formula-override-with-project-field",
        ast: {
          kind: "binary",
          operator: "+",
          left: {
            kind: "function",
            name: "SUM",
            args: [
              {
                kind: "metricReference",
                metricId: "savingUsd",
                columnId: "actual",
                period: { kind: "range", from: 1, to: 12 },
              },
            ],
          },
          right: {
            kind: "fieldReference",
            fieldId: projectFieldId,
          },
        },
        internalExpression: `SUM([metric:savingUsd|actual|range:1..12]) + [ref:${projectFieldId}]`,
        businessExpression: "SUM([Hiệu quả]) + [Thưởng riêng dự án A]",
      },
    });

    const overrideEngine = new FormulaEngine(state);
    const result = overrideEngine.calculateSummaryColumn(
      projectA.id,
      annualSummaryId,
      "savingUsd",
      state.selectedYear,
      "actual",
    );
    expect(result.state).toBe("Value");
    expect(result.value.kind === "scalar" ? result.value.value : null).toBeCloseTo(
      baseNum + 500,
      6,
    );
  });

  it("công thức tổng hợp chung hỗ trợ Lịch làm việc (workingDays) và Cột thông tin dự án chung (pcol)", () => {
    const state = createSeedState();
    const annualSummaryId = state.summaryColumns[0].id;
    const projectA = state.projects[0];
    const investmentSummaryCol = state.summaryProjectColumns.find((col) =>
      col.label.toLowerCase().includes("vốn"),
    );
    expect(investmentSummaryCol).toBeTruthy();

    // Test 1: Cột tổng hợp chung dùng lịch làm việc (SUM workingDays T1..T12)
    const calAst = parseFormula("SUM([ref:workingDays||range:1-12])");
    state.summaryFormulas = state.summaryFormulas.map((item) =>
      item.targetKind === "column" &&
      item.summaryId === annualSummaryId &&
      item.metricId === "savingUsd" &&
      item.columnId === "actual"
        ? {
            ...item,
            formula: {
              ...item.formula,
              ast: calAst,
              internalExpression: "SUM([ref:workingDays||range:1-12])",
            },
          }
        : item,
    );
    const calEngine = new FormulaEngine(state);
    const calRes = calEngine.calculateSummaryColumn(
      projectA.id,
      annualSummaryId,
      "savingUsd",
      state.selectedYear,
      "actual",
    );
    const expectedDays = state.calendarValues
      .filter((v) => v.fieldId === "workingDays" && v.year === state.selectedYear)
      .reduce((sum, v) => sum + Number(v.value ?? 0), 0);
    expect(calRes.state).toBe("Value");
    expect(calRes.value.kind === "scalar" ? calRes.value.value : null).toBe(expectedDays);

    // Test 2: Cột tổng hợp chung dùng Cột thông tin dự án chung (pcol)
    const pcolAst = parseFormula(`[pcol:${investmentSummaryCol!.id}] * 2`);
    state.summaryFormulas = state.summaryFormulas.map((item) =>
      item.targetKind === "column" &&
      item.summaryId === annualSummaryId &&
      item.metricId === "savingUsd" &&
      item.columnId === "actual"
        ? {
            ...item,
            formula: {
              ...item.formula,
              ast: pcolAst,
              internalExpression: `[pcol:${investmentSummaryCol!.id}] * 2`,
            },
          }
        : item,
    );
    const pcolEngine = new FormulaEngine(state);
    const pcolRes = pcolEngine.calculateSummaryColumn(
      projectA.id,
      annualSummaryId,
      "savingUsd",
      state.selectedYear,
      "actual",
    );
    expect(pcolRes.state).toBe("Value");
    expect(pcolRes.value.kind === "scalar" ? Number(pcolRes.value.value) : 0).toBeGreaterThan(0);
  });
});
