// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { createSeedState } from "../../test-data/seed";
import { binary, ref } from "../formula/ast";
import { FormulaEngine } from "../formula/formula-engine";
import { effectiveProjectField, projectFieldsForProject } from "../domain/metadata";
import { templateFromProject } from "../domain/template-from-project";
import type { KkvState, Project, ProjectFieldDefinition } from "../domain/types";
import { FormulaConfigPage } from "../pages/FormulaConfigPage";

let popupInitialState: KkvState;
let popupLatestState: KkvState;
const saveChanges = vi.fn().mockResolvedValue(undefined);

vi.mock("../context/kkv-context", () => ({
  useKkv() {
    const [state, setState] = useState(popupInitialState);
    popupLatestState = state;
    return { state, ready: true, updateState: setState, saveChanges };
  },
  ProjectWorkspaceBoundary: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("../context/toast-context", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("../services/use-backend-preview", () => ({
  useBackendPreview: () => ({ results: [], error: "", loading: false }),
}));
vi.mock("../services/workspace-api", () => ({
  workspaceApi: { templateFormulaImpact: vi.fn().mockResolvedValue({ projectCount: 2 }) },
}));

describe("Luồng tiết kiệm điện: tạo mẫu, kế thừa, ghi đè cục bộ và quay lại công thức mẫu", () => {
  function buildElectricityScenario() {
    const seed = createSeedState();
    const sourceProject: Project = {
      ...seed.projects[0],
      id: "project-elec-1",
      name: "Tiết kiệm điện xưởng A",
      templateId: undefined,
    };
    const unitPriceField: ProjectFieldDefinition = {
      id: "elec-unit-price",
      code: "elecUnitPrice",
      label: "Đơn giá điện",
      scope: "project",
      ownerType: "project",
      ownerId: sourceProject.id,
      columnType: "standalone",
      semanticType: "Number",
      displayMode: "number",
      displayPrecision: 3,
      inputMode: "manual",
      rowIndex: 2,
      sortOrder: 10,
    };
    const kwhSavedField: ProjectFieldDefinition = {
      id: "elec-kwh-saved",
      code: "elecKwhSaved",
      label: "Điện năng tiết kiệm",
      scope: "monthly",
      ownerType: "project",
      ownerId: sourceProject.id,
      columnType: "standalone",
      semanticType: "Number",
      displayMode: "number",
      displayPrecision: 2,
      suffix: "kWh",
      inputMode: "manual",
      rowIndex: 1,
      sortOrder: 10,
    };
    const savingEffectField: ProjectFieldDefinition = {
      id: "elec-saving-usd",
      code: "elecSavingUsd",
      label: "Hiệu quả tiết kiệm điện",
      scope: "monthly",
      ownerType: "project",
      ownerId: sourceProject.id,
      columnType: "standalone",
      semanticType: "Number",
      displayMode: "number",
      displayPrecision: 2,
      suffix: "USD",
      inputMode: "manual",
      rowIndex: 2,
      sortOrder: 20,
    };

    const annualAst = binary(
      "*",
      ref(kwhSavedField.id, "actual", { kind: "current" }),
      ref(unitPriceField.id),
    );
    const partialPlanAst = binary(
      "*",
      ref(kwhSavedField.id, "plan", { kind: "current" }),
      { kind: "literal", value: 0.2 },
    );

    const state: KkvState = {
      ...seed,
      projects: [sourceProject],
      selectedYear: sourceProject.year,
      fieldDefinitions: [
        ...seed.fieldDefinitions.filter((f) => f.scope === "calendar"),
        unitPriceField,
        kwhSavedField,
        savingEffectField,
      ],
      projectFieldTemplates: [],
      projectFieldConfigs: [
        { projectId: sourceProject.id, fieldId: unitPriceField.id, visible: true, sortOrder: 10 },
      ],
      projectMonthlyFieldConfigs: [
        {
          projectId: sourceProject.id,
          fieldId: kwhSavedField.id,
          visible: true,
          allowedColumnIds: ["plan", "actual"],
        },
        {
          projectId: sourceProject.id,
          fieldId: savingEffectField.id,
          visible: true,
          allowedColumnIds: ["plan", "actual"],
        },
      ],
      projectMonthlyLayouts: [],
      fieldValues: [
        {
          projectId: sourceProject.id,
          fieldId: unitPriceField.id,
          value: { numericValue: 0.12, rightNote: "USD/kWh" },
        },
      ],
      monthlyValues: [
        {
          projectId: sourceProject.id,
          year: sourceProject.year,
          fieldId: kwhSavedField.id,
          month: 1,
          columnId: "actual",
          value: 1000,
        },
        {
          projectId: sourceProject.id,
          year: sourceProject.year,
          fieldId: kwhSavedField.id,
          month: 2,
          columnId: "actual",
          value: 2000,
        },
      ],
      formulaOverrides: [
        {
          id: "override-full-year-actual",
          projectId: sourceProject.id,
          fieldId: savingEffectField.id,
          year: sourceProject.year,
          columnId: "actual",
          months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
          formula: {
            id: "f-elec-annual",
            columnId: "actual",
            ast: annualAst,
            internalExpression: `[ref:${kwhSavedField.id}|actual|current] * [ref:${unitPriceField.id}]`,
            businessExpression: "[Điện năng tiết kiệm] * [Đơn giá điện]",
          },
        },
        {
          id: "override-partial-t2-plan",
          projectId: sourceProject.id,
          fieldId: savingEffectField.id,
          year: sourceProject.year,
          columnId: "plan",
          months: [2],
          formula: {
            id: "f-elec-t2-plan",
            columnId: "plan",
            ast: partialPlanAst,
            internalExpression: `[ref:${kwhSavedField.id}|plan|current] * 0.2`,
            businessExpression: "[Điện năng tiết kiệm] * 0.2",
          },
        },
      ],
      projectFormulaOverrides: [],
    };

    return { state, sourceProject, unitPriceField, kwhSavedField, savingEffectField };
  }

  it("đưa công thức đủ 12 tháng và hậu tố USD/kWh vào mẫu; dự án thứ hai kế thừa độc lập và giữ ngoại lệ T2", () => {
    const { state, sourceProject } = buildElectricityScenario();

    const { template, definitions } = templateFromProject(state, sourceProject);
    const savedTemplate = { ...template, id: "template-elec-saving" };

    // 1. Hậu tố USD/kWh được đưa vào trường thông tin dự án của mẫu
    const templateUnitPrice = savedTemplate.projectFields?.find(
      (item) => item.displayLabel === "Đơn giá điện",
    );
    expect(templateUnitPrice?.displaySuffix).toBe("USD/kWh");

    // 2. Công thức đủ 12 tháng trên cột actual được đưa vào mẫu; ngoại lệ chỉ T2 trên cột plan KHÔNG vào mẫu
    const savingTemplateDef = definitions.find((d) => d.label === "Hiệu quả tiết kiệm điện")!;
    const kwhTemplateDef = definitions.find((d) => d.label === "Điện năng tiết kiệm")!;
    const priceTemplateDef = definitions.find((d) => d.label === "Đơn giá điện")!;
    expect(savingTemplateDef).toBeDefined();
    expect(kwhTemplateDef.suffix).toBe("kWh");

    const actualFormula = savedTemplate.formulas?.find(
      (f) => f.fieldId === savingTemplateDef.id && f.columnId === "actual",
    );
    const planFormula = savedTemplate.formulas?.find(
      (f) => f.fieldId === savingTemplateDef.id && f.columnId === "plan",
    );
    expect(actualFormula).toBeDefined();
    expect(actualFormula!.formula.internalExpression).toContain(kwhTemplateDef.id);
    expect(actualFormula!.formula.internalExpression).toContain(priceTemplateDef.id);
    expect(planFormula).toBeUndefined();

    // 3. Tạo dự án thứ hai từ mẫu mới và tính độc lập với đơn giá & số liệu riêng
    const project2: Project = {
      ...sourceProject,
      id: "project-elec-2",
      name: "Tiết kiệm điện xưởng B",
      templateId: savedTemplate.id,
    };
    const project1Converted: Project = { ...sourceProject, templateId: savedTemplate.id };
    const nextState: KkvState = {
      ...state,
      projects: [project1Converted, project2],
      fieldDefinitions: [...state.fieldDefinitions, ...definitions],
      projectFieldTemplates: [savedTemplate],
      projectFieldConfigs: [],
      projectMonthlyFieldConfigs: [],
      fieldValues: [
        {
          projectId: project1Converted.id,
          fieldId: priceTemplateDef.id,
          value: { numericValue: 0.12 },
        },
        {
          projectId: project2.id,
          fieldId: priceTemplateDef.id,
          value: { numericValue: 0.15 },
        },
      ],
      monthlyValues: [
        {
          projectId: project1Converted.id,
          year: project1Converted.year,
          fieldId: kwhTemplateDef.id,
          month: 1,
          columnId: "actual",
          value: 1000,
        },
        {
          projectId: project1Converted.id,
          year: project1Converted.year,
          fieldId: kwhTemplateDef.id,
          month: 2,
          columnId: "actual",
          value: 2000,
        },
        {
          projectId: project2.id,
          year: project2.year,
          fieldId: kwhTemplateDef.id,
          month: 1,
          columnId: "actual",
          value: 500,
        },
        {
          projectId: project2.id,
          year: project2.year,
          fieldId: kwhTemplateDef.id,
          month: 2,
          columnId: "actual",
          value: 800,
        },
      ],
      formulaOverrides: [],
    };

    // Dự án 2 kế thừa hậu tố USD/kWh từ mẫu mà không cần gõ lại rightNote
    const p2Fields = projectFieldsForProject(nextState, project2.id);
    const p2PriceField = effectiveProjectField(nextState, project2.id, priceTemplateDef);
    expect(p2Fields.some((f) => f.id === priceTemplateDef.id && f.suffix === "USD/kWh")).toBe(true);
    expect(p2PriceField.suffix).toBe("USD/kWh");

    const engine1 = new FormulaEngine(nextState);
    expect(
      engine1.calculate(project1Converted.id, savingTemplateDef.id, nextState.selectedYear, 1, "actual")
        .value,
    ).toEqual({ kind: "scalar", value: 120 });
    expect(
      engine1.calculate(project2.id, savingTemplateDef.id, nextState.selectedYear, 1, "actual").value,
    ).toEqual({ kind: "scalar", value: 75 });
    expect(
      engine1.calculate(project2.id, savingTemplateDef.id, nextState.selectedYear, 2, "actual").value,
    ).toEqual({ kind: "scalar", value: 120 });

    // 4. Thêm ghi đè chỉ T2 ở dự án 2, sau đó sửa công thức mẫu (nhân thêm hệ số 2)
    const p2T2Override = {
      id: "override-p2-t2",
      projectId: project2.id,
      fieldId: savingTemplateDef.id,
      year: project2.year,
      columnId: "actual",
      months: [2],
      formula: {
        id: "f-p2-t2",
        columnId: "actual",
        ast: { kind: "literal" as const, value: 999 },
        internalExpression: "999",
        businessExpression: "999",
      },
    };
    const updatedTemplateAst = binary("*", actualFormula!.formula.ast, {
      kind: "literal",
      value: 2,
    });
    const stateAfterTemplateEdit: KkvState = {
      ...nextState,
      projectFieldTemplates: [
        {
          ...savedTemplate,
          formulas: savedTemplate.formulas!.map((f) =>
            f.fieldId === savingTemplateDef.id && f.columnId === "actual"
              ? {
                  ...f,
                  formula: {
                    ...f.formula,
                    ast: updatedTemplateAst,
                    businessExpression: `${f.formula.businessExpression} * 2`,
                  },
                }
              : f,
          ),
        },
      ],
      formulaOverrides: [p2T2Override],
    };

    const engine2 = new FormulaEngine(stateAfterTemplateEdit);
    // Dự án 1 cập nhật theo mẫu mới: 1000 * 0.12 * 2 = 240
    expect(
      engine2.calculate(
        project1Converted.id,
        savingTemplateDef.id,
        stateAfterTemplateEdit.selectedYear,
        1,
        "actual",
      ).value,
    ).toEqual({ kind: "scalar", value: 240 });
    // Dự án 2 T1 cập nhật theo mẫu mới: 500 * 0.15 * 2 = 150
    expect(
      engine2.calculate(
        project2.id,
        savingTemplateDef.id,
        stateAfterTemplateEdit.selectedYear,
        1,
        "actual",
      ).value,
    ).toEqual({ kind: "scalar", value: 150 });
    // Dự án 2 T2 vẫn giữ nguyên ghi đè riêng: 999
    expect(
      engine2.calculate(
        project2.id,
        savingTemplateDef.id,
        stateAfterTemplateEdit.selectedYear,
        2,
        "actual",
      ).value,
    ).toEqual({ kind: "scalar", value: 999 });

    // 5. Quay lại công thức mẫu cho T2 của dự án 2 -> kết quả về 800 * 0.15 * 2 = 240
    const stateAfterRevert: KkvState = {
      ...stateAfterTemplateEdit,
      formulaOverrides: [],
    };
    const engine3 = new FormulaEngine(stateAfterRevert);
    expect(
      engine3.calculate(
        project2.id,
        savingTemplateDef.id,
        stateAfterRevert.selectedYear,
        2,
        "actual",
      ).value,
    ).toEqual({ kind: "scalar", value: 240 });
  });

  it(
    "popup công thức hiển thị xem trước và xóa ngoại lệ khi bấm Quay lại công thức mẫu",
    { timeout: 15_000 },
    async () => {
      Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
      popupInitialState = createSeedState();
      const project = popupInitialState.projects[0];
      const template = popupInitialState.projectFieldTemplates.find(
        (item) => item.id === project.templateId,
      )!;
      const templateFormula = template.formulas!.find((item) => item.columnId)!;
      const { fieldId, columnId } = templateFormula;
      popupInitialState.formulaOverrides = [
        {
          id: "override-t2-revert",
          projectId: project.id,
          fieldId,
          columnId: columnId!,
          year: project.year,
          months: [2],
          formula: {
            id: "private-t2-formula",
            ast: { kind: "literal", value: 777 },
            internalExpression: "777",
            businessExpression: "777",
            columnId,
          },
        },
      ];

      const router = createMemoryRouter(
        [
          {
            path: "/project",
            element: (
              <FormulaConfigPage
                quickEditor={{
                  projectId: project.id,
                  fieldId,
                  columnId,
                  month: 2,
                  onClose: vi.fn(),
                }}
              />
            ),
          },
        ],
        { initialEntries: ["/project"] },
      );
      const host = document.createElement("div");
      document.body.append(host);
      const root = createRoot(host);
      try {
        await act(async () => root.render(<RouterProvider router={router} />));
        const revertButton = [
          ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
        ].find((button) => button.textContent?.startsWith("Quay lại công thức mẫu"));
        expect(revertButton).toBeDefined();

        await act(async () => revertButton!.click());
        // Hộp thoại xác nhận hiển thị công thức mẫu sẽ thay thế
        const confirmDialog = [...document.querySelectorAll('[role="dialog"]')].at(-1)!;
        expect(confirmDialog.textContent).toContain("Dùng lại công thức mẫu?");
        expect(confirmDialog.textContent).toContain("Sau khi quay lại");
        expect(confirmDialog.textContent).toContain("777");
        const confirmButton = [
          ...confirmDialog.querySelectorAll<HTMLButtonElement>("button"),
        ].find((button) => button.textContent === "Xóa công thức riêng và dùng mẫu");
        expect(confirmButton).toBeDefined();

        await act(async () => confirmButton!.click());
        expect(popupLatestState.formulaOverrides).toHaveLength(0);
      } finally {
        await act(async () => root.unmount());
        host.remove();
      }
    },
  );
});
