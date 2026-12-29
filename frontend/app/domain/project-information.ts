import type {
  KkvState,
  Project,
  ProjectCatalogItem,
  ProjectInformationField,
  ProjectInformationRole,
} from "./types";
import { richTextToPlainText } from "./metadata";
import { translateUi } from "../i18n/ui-translate";

export function projectOptionLabel(project: Project): string {
  const target =
    project.targetCode ||
    (project.targetName && !project.name.includes(project.targetName) ? project.targetName : "");
  return [project.name, ...new Set([project.department, target].filter(Boolean))].join(" · ");
}

export const informationSections = {
  classification: "Phân loại và phụ trách",
  target: "Đối tượng áp dụng",
  description: "Nội dung cải tiến",
} as const;
export const projectCatalogLabels = {
  category: "Khối / nhóm",
  strategicMeasure: "Định hướng trọng điểm",
  improvementItem: "Hạng mục cải tiến",
  department: "Bộ phận thực hiện",
} as const;
export const catalogRoles = {
  categoryId: "category",
  strategicMeasureId: "strategicMeasure",
  improvementItemId: "improvementItem",
  departmentId: "department",
} as const;
export const projectInformationLabel = (
  state: KkvState,
  role: ProjectInformationRole,
  fallback: string,
) => state.projectInformationFields.find((field) => field.id === role)?.label ?? translateUi(fallback);
export function projectCatalogOptions(
  state: KkvState,
  role: keyof typeof catalogRoles,
  project: Project,
): ProjectCatalogItem[] {
  const parentId =
    role === "strategicMeasureId"
      ? project.categoryId
      : role === "improvementItemId"
        ? project.strategicMeasureId
        : null;
  return state.projectCatalogItems
    .filter(
      (item) =>
        item.kind === catalogRoles[role] &&
        (item.enabled || item.id === project[role]) &&
        ((role !== "strategicMeasureId" && role !== "improvementItemId") ||
          item.parentId === parentId),
    )
    .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, "vi"));
}
export function projectInformationPatch(
  role: ProjectInformationRole,
  value: unknown,
): Partial<Project> {
  if (role === "categoryId")
    return {
      categoryId: value as string | null,
      strategicMeasureId: null,
      improvementItemId: null,
    };
  if (role === "strategicMeasureId")
    return { strategicMeasureId: value as string | null, improvementItemId: null };
  return { [role]: value };
}
export function validateProjectInformation(state: KkvState, project: Project): string | undefined {
  for (const field of state.projectInformationFields.filter((f) => f.visible && f.required)) {
    const value =
      project[field.id] ?? project.catalogDrafts?.[field.id as keyof typeof catalogRoles];
    const missing =
      field.id === "description"
        ? !richTextToPlainText(value).trim()
        : value == null || (typeof value === "string" && !value.trim());
    if (missing) return translateUi(`${field.label} không được để trống.`);
  }
  if (!project.name.trim()) return translateUi("Tên dự án không được để trống.");
}
export function projectCatalogPatch(
  role: keyof typeof catalogRoles,
  selection: ProjectCatalogItem | string | null,
  project: Project,
  state?: KkvState,
): Partial<Project> {
  const catalogDrafts = { ...project.catalogDrafts };
  const descendants =
    role === "categoryId"
      ? (["strategicMeasureId", "improvementItemId"] as const)
      : role === "strategicMeasureId"
        ? (["improvementItemId"] as const)
        : [];
  delete catalogDrafts[role];
  for (const child of descendants) delete catalogDrafts[child];
  const label = typeof selection === "string" ? selection.trim().replace(/\s+/g, " ") : "";
  if (label && state) {
    const key = (text: string) =>
      text.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleUpperCase("vi");
    selection =
      projectCatalogOptions(state, role, project).find((item) => key(item.label) === key(label)) ??
      selection;
  }
  if (typeof selection === "string" && label) catalogDrafts[role] = label;
  return {
    ...projectInformationPatch(
      role,
      typeof selection === "object" ? (selection?.id ?? null) : null,
    ),
    catalogDrafts: Object.keys(catalogDrafts).length ? catalogDrafts : undefined,
  };
}
export function informationDisplayModes(
  role: ProjectInformationRole,
): ProjectInformationField["displayMode"][] {
  if (["name", "targetName", "owner"].includes(role)) return ["text", "multiline"];
  if (role === "description") return ["richText"];
  if (role in catalogRoles || role === "startMonth") return ["select"];
  return ["text"];
}
export function defaultProjectInformationFields(): ProjectInformationField[] {
  const rows: [
    ProjectInformationRole,
    string,
    ProjectInformationField["section"],
    ProjectInformationField["displayMode"],
    boolean?,
  ][] = [
    ["name", "Tên dự án", "classification", "text", true],
    ["categoryId", "Khối / nhóm", "classification", "select"],
    ["strategicMeasureId", "Định hướng trọng điểm", "classification", "select"],
    ["improvementItemId", "Hạng mục cải tiến", "classification", "select"],
    ["departmentId", "Bộ phận thực hiện", "classification", "select"],
    ["owner", "Người phụ trách", "classification", "text"],
    ["startMonth", "Tháng bắt đầu", "classification", "select", true],
    ["targetName", "Sản phẩm / thiết bị / phạm vi áp dụng", "target", "multiline"],
    ["targetCode", "Mã sản phẩm / thiết bị", "target", "text"],
    ["description", "Nội dung cải tiến", "description", "richText"],
  ];
  return rows.map(([id, label, section, displayMode, required], i) => ({
    id,
    label,
    section,
    displayMode,
    required: !!required,
    visible: true,
    sortOrder: (i + 1) * 10,
  }));
}
