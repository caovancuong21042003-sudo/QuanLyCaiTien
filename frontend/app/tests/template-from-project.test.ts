import { describe, expect, it } from "vitest";
import { createSeedState } from "../../test-data/seed";
import { templateFromProject } from "../domain/template-from-project";
import { referencesInAst } from "../formula/ast-utils";
import { FormulaEngine } from "../formula/formula-engine";
import { monthlyFieldsForProject } from "../domain/metadata";

describe("Tạo mẫu từ dự án riêng", () => {
  it("xem trước công thức riêng cả năm và hậu tố hiện tại của chỉ tiêu số", () => {
    const state = createSeedState();
    const source = state.projects.find((item) => item.id === "project-4")!;
    state.formulaOverrides.push({
      id: "annual-saving",
      projectId: source.id,
      fieldId: "custom-saving",
      columnId: "plan",
      year: source.year,
      months: state.periods.map((period) => period.month),
      formula: {
        id: "formula-annual-saving",
        ast: { kind: "fieldReference", fieldId: "custom-price" },
        internalExpression: "[ref:custom-price]",
        businessExpression: "[Đơn giá điện]",
      },
    });
    const price = state.fieldValues.find(
      (value) => value.projectId === source.id && value.fieldId === "custom-price",
    )!;
    price.value = { numericValue: 0.12, rightNote: " USD/kWh " };
    const preview = templateFromProject(state, source);
    const copiedFieldId = (id: string) =>
      preview.definitions.find(
        (item) => item.label === state.fieldDefinitions.find((field) => field.id === id)?.label,
      )!.id;
    expect(
      preview.template.formulas?.find(
        (item) => item.fieldId === copiedFieldId("custom-saving") && item.columnId === "plan",
      )?.formula.ast,
    ).toMatchObject({ kind: "fieldReference", fieldId: copiedFieldId("custom-price") });
    expect(
      preview.template.projectFields?.find((item) => item.fieldId === copiedFieldId("custom-price"))
        ?.displaySuffix,
    ).toBe("USD/kWh");
  });
  it("field phụ thuộc ẩn trong mẫu không hiện thành dòng nhập, dự án có thể ghi đè hiện", () => {
    const state = createSeedState();
    const project = state.projects.find((item) => item.id === "project-1")!;
    const template = state.projectFieldTemplates.find((item) => item.id === project.templateId)!;
    const field = template.fields[0];
    field.visible = false;
    expect(
      monthlyFieldsForProject(state, project.id).some((item) => item.id === field.fieldId),
    ).toBe(false);
    state.projectMonthlyFieldConfigs.push({
      projectId: project.id,
      fieldId: field.fieldId,
      visible: true,
    });
    expect(
      monthlyFieldsForProject(state, project.id).some((item) => item.id === field.fieldId),
    ).toBe(true);
  });
  it("sao chép field và công thức sang thư viện, tính được cho dự án khác", () => {
    const state = createSeedState();
    const source = state.projects.find((item) => item.id === "project-4")!;
    const copy = templateFromProject(state, source);
    expect(copy.definitions.every((field) => field.ownerType === "library" && !field.ownerId)).toBe(
      true,
    );
    const sourceIds = state.fieldDefinitions
      .filter((field) => field.ownerId === source.id)
      .map((field) => field.id);
    expect(copy.definitions.every((field) => !sourceIds.includes(field.id))).toBe(true);
    expect(
      copy.template.formulas?.every((item) =>
        referencesInAst(item.formula.ast).every((id) => !sourceIds.includes(id)),
      ),
    ).toBe(true);
    copy.template.id = "test-cloned-template";
    state.fieldDefinitions.push(...copy.definitions);
    state.projectFieldTemplates.push(copy.template);
    const target = { ...source, id: "target-project", templateId: copy.template.id };
    state.projects.push(target);
    const findCopyId = (originalId: string) => {
      const original = state.fieldDefinitions.find((field) => field.id === originalId)!;
      return copy.definitions.find((field) => field.label === original.label)!.id;
    };
    state.fieldValues
      .filter((value) => value.projectId === source.id)
      .forEach((value) => {
        state.fieldValues.push({
          ...value,
          projectId: target.id,
          fieldId: findCopyId(value.fieldId),
        });
      });
    state.monthlyValues
      .filter((value) => value.projectId === source.id)
      .forEach((value) => {
        state.monthlyValues.push({
          ...value,
          projectId: target.id,
          fieldId: findCopyId(value.fieldId),
        });
      });
    const engine = new FormulaEngine(state);
    expect(engine.calculate(target.id, findCopyId("custom-saving"), 2026, 3, "plan").value).toEqual(
      engine.calculate(source.id, "custom-saving", 2026, 3, "plan").value,
    );
    expect(state.projects.find((item) => item.id === source.id)?.templateId).toBeUndefined();
  });
});
