import type { FormulaAst } from "../formula/ast";
import { astToBusinessExpression, referencesInAst, serializeAst } from "../formula/ast-utils";
import { createClientId } from "../utils/id";
import { translateUi } from "../i18n/ui-translate";
import {
  baseFormulaForProject,
  effectiveMonthlySummaryMetricId,
  effectiveProjectSummaryColumn,
  monthlyFieldColumns,
  monthlyFieldsForProject,
  monthlyLayoutForProject,
  numericValueNotes,
  projectFieldsForProject,
} from "./metadata";
import type {
  FormulaDefinition,
  KkvState,
  Project,
  ProjectFieldDefinition,
  ProjectFieldTemplate,
} from "./types";

/** Dựng bản xem trước cho dialog; việc lưu mẫu và chuyển nguồn thật được backend thực hiện. */
export function templateFromProject(
  state: KkvState,
  project: Project,
): {
  template: ProjectFieldTemplate;
  definitions: ProjectFieldDefinition[];
} {
  const monthly = monthlyFieldsForProject(state, project.id);
  const information = projectFieldsForProject(state, project.id);
  const selected = new Map([...monthly, ...information].map((field) => [field.id, field]));
  const allMonths = Array.from({ length: 12 }, (_, index) => index + 1);
  const annualRules = state.formulaOverrides.filter(
    (item) =>
      item.projectId === project.id &&
      item.year === project.year &&
      allMonths.every((month) => item.months.includes(month)),
  );
  const projectSuffix = (field: ProjectFieldDefinition) => {
    if (field.semanticType !== "Number") return field.suffix;
    const stored = state.fieldValues.find(
      (item) => item.projectId === project.id && item.fieldId === field.id,
    )?.value;
    return numericValueNotes(stored).rightNote?.trim() || field.suffix;
  };
  const formulas = (field: ProjectFieldDefinition) =>
    field.scope === "monthly"
      ? monthlyFieldColumns(state, project.id, field.id).flatMap((column) => {
          const formula =
            annualRules.find((item) => item.fieldId === field.id && item.columnId === column.id)
              ?.formula ?? baseFormulaForProject(state, project.id, field, column.id);
          return formula ? [{ columnId: column.id, formula }] : [];
        })
      : (() => {
          const formula =
            state.projectFormulaOverrides.find(
              (item) => item.projectId === project.id && item.fieldId === field.id,
            )?.formula ??
            baseFormulaForProject(state, project.id, field, state.monthlyColumns[0]?.id ?? "");
          return formula ? [{ columnId: undefined, formula }] : [];
        })();
  const visit = (field: ProjectFieldDefinition) => {
    formulas(field).forEach(({ formula }) =>
      referencesInAst(formula.ast).forEach((id) => {
        if (selected.has(id)) return;
        const dependency = state.fieldDefinitions.find((item) => item.id === id);
        if (!dependency || dependency.scope === "calendar") return;
        if (dependency.ownerType === "project" && dependency.ownerId !== project.id)
          throw new Error(translateUi("Công thức tham chiếu trường của dự án khác."));
        selected.set(id, dependency);
        visit(dependency);
      }),
    );
  };
  [...selected.values()].forEach(visit);
  const ids = new Map([...selected.keys()].map((id) => [id, createClientId("field")]));
  const remap = (ast: FormulaAst): FormulaAst => {
    if (ast.kind === "fieldReference")
      return { ...ast, fieldId: ids.get(ast.fieldId) ?? ast.fieldId };
    if (ast.kind === "binary") return { ...ast, left: remap(ast.left), right: remap(ast.right) };
    if (ast.kind === "function") return { ...ast, args: ast.args.map(remap) };
    return ast;
  };
  const definitions: ProjectFieldDefinition[] = [...selected.values()].map((field) => ({
    ...structuredClone(field),
    id: ids.get(field.id)!,
    code: ids.get(field.id)!,
    ownerType: "library",
    ownerId: undefined,
    deletedAt: undefined,
    formula: undefined,
    columnFormulas: undefined,
  }));
  const context = { ...state, fieldDefinitions: [...state.fieldDefinitions, ...definitions] };
  const copyFormula = (formula: FormulaDefinition): FormulaDefinition => {
    const ast = remap(formula.ast);
    return {
      ...formula,
      id: createClientId("formula"),
      ast,
      internalExpression: serializeAst(ast),
      businessExpression: astToBusinessExpression(ast, context),
    };
  };
  definitions.forEach((field, index) => {
    const source = [...selected.values()][index];
    const copied = formulas(source).map(({ columnId, formula }) => ({
      ...copyFormula(formula),
      columnId,
    }));
    if (field.scope === "project") field.formula = copied[0];
    else field.columnFormulas = copied;
  });
  const layout = structuredClone(monthlyLayoutForProject(state, project.id));
  return {
    definitions,
    template: {
      id: "",
      label: `Mẫu từ ${project.name}`,
      description: project.improvementItem?.trim()
        ? `Tạo từ dự án ${project.name} (${project.improvementItem.trim()}).`
        : `Tạo từ cấu hình của dự án ${project.name}.`,
      projectFields: information.map((field) => ({
        fieldId: ids.get(field.id)!,
        sortOrder: field.sortOrder,
        displayLabel: field.label,
        displaySuffix: projectSuffix(field),
        summaryProjectColumnId: effectiveProjectSummaryColumn(state, project.id, field.id),
        visible: true,
      })),
      fields: monthly.map((field) => ({
        fieldId: ids.get(field.id)!,
        displayLabel: field.label,
        displaySuffix: field.suffix,
        allowedColumnIds: monthlyFieldColumns(state, project.id, field.id).map(
          (column) => column.id,
        ),
        summaryMetricId: effectiveMonthlySummaryMetricId(state, project.id, field.id),
      })),
      monthlyLayout: {
        rows: layout.rows,
        placements: layout.placements.map((item) => ({ ...item, fieldId: ids.get(item.fieldId)! })),
      },
      formulas: [...monthly, ...information].flatMap((source) =>
        formulas(source).map(({ columnId, formula }) => ({
          fieldId: ids.get(source.id)!,
          columnId,
          formula: copyFormula(formula),
        })),
      ),
    },
  };
}
