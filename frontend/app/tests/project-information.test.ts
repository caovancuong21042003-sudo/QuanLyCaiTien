import { expect, it } from "vitest";
import { createSeedState } from "../../test-data/seed";
import {
  projectCatalogPatch,
  defaultProjectInformationFields,
  projectCatalogOptions,
  projectInformationPatch,
  validateProjectInformation,
} from "../domain/project-information";
import {
  filterProjects,
  projectTargetKey,
  projectTargetOptions,
  type ProjectFilterValues,
} from "../components/projects/ProjectFilters";

it("resets dependent selections when the classification parent changes", () => {
  expect(projectInformationPatch("categoryId", "new-category")).toEqual({
    categoryId: "new-category",
    strategicMeasureId: null,
    improvementItemId: null,
  });
  expect(projectInformationPatch("strategicMeasureId", "new-strategy")).toEqual({
    strategicMeasureId: "new-strategy",
    improvementItemId: null,
  });
});
it("stores new labels only in the draft and reuses exact existing names", () => {
  const state = createSeedState();
  const project = state.projects[0];
  const selected = state.projectCatalogItems.find((item) => item.id === project.departmentId)!;
  expect(
    projectCatalogPatch("departmentId", `  ${selected.label.toUpperCase()}  `, project, state),
  ).toEqual({ departmentId: selected.id, catalogDrafts: undefined });
  const draft = projectCatalogPatch(
    "categoryId",
    "  Khối   mới  ",
    { ...project, catalogDrafts: { strategicMeasureId: "Con cũ", improvementItemId: "Cháu cũ" } },
    state,
  );
  expect(draft).toEqual({
    categoryId: null,
    strategicMeasureId: null,
    improvementItemId: null,
    catalogDrafts: { categoryId: "Khối mới" },
  });
  expect(state.projectCatalogItems.some((item) => item.label === "Khối mới")).toBe(false);
});
it("accepts typed labels for mandatory catalog fields before the server assigns IDs", () => {
  const state = createSeedState();
  state.projectInformationFields.find((f) => f.id === "departmentId")!.required = true;
  const project = {
    ...state.projects[0],
    departmentId: null,
    catalogDrafts: { departmentId: "Bộ phận mới" },
  };
  expect(validateProjectInformation(state, project)).toBeUndefined();
});
it("only offers the matching branch and retains existing disabled assignments", () => {
  const state = createSeedState();
  const project = state.projects[0];
  state.projectCatalogItems.push({
    id: "other",
    kind: "strategicMeasure",
    code: "OTHER",
    label: "Other",
    parentId: "other-category",
    enabled: true,
    sortOrder: 1,
  });
  const current = state.projectCatalogItems.find((i) => i.id === project.strategicMeasureId)!;
  current.enabled = false;
  expect(
    projectCatalogOptions(state, "strategicMeasureId", project).some((i) => i.id === current.id),
  ).toBe(true);
  expect(
    projectCatalogOptions(state, "strategicMeasureId", project).some((i) => i.id === "other"),
  ).toBe(false);
  expect(
    projectCatalogOptions(state, "strategicMeasureId", {
      ...project,
      strategicMeasureId: null,
    }).some((i) => i.id === current.id),
  ).toBe(false);
});
it("validates configured mandatory fields including rich text content", () => {
  const state = createSeedState();
  const project = { ...state.projects[0], targetCode: "" };
  state.projectInformationFields = defaultProjectInformationFields();
  state.projectInformationFields.find((f) => f.id === "targetCode")!.required = true;
  expect(validateProjectInformation(state, project)).toContain("Mã sản phẩm");
  project.targetCode = "SKU-A";
  state.projectInformationFields.find((f) => f.id === "description")!.required = true;
  project.description = { type: "doc", content: [{ type: "paragraph" }] };
  expect(validateProjectInformation(state, project)).toContain("Nội dung cải tiến");
});
it("filters by catalog IDs even when labels are identical and searches product codes", () => {
  const state = createSeedState();
  const first = { ...state.projects[0], targetCode: "PART-123" };
  const second = { ...first, id: "other", categoryId: "other-category" };
  const filters: ProjectFilterValues = {
    search: "",
    categoryId: first.categoryId!,
    strategicMeasureId: "",
    improvementItemId: "",
    departmentId: "",
    owner: "",
    targets: [],
  };
  expect(filterProjects([first, second], filters).map((p) => p.id)).toEqual([first.id]);
  expect(filterProjects([first], { ...filters, search: "part-123" })).toHaveLength(1);
});
it("combines multiple product selections with department and search filters", () => {
  const original = createSeedState().projects[0];
  const first = {
    ...original,
    id: "a",
    targetName: "Máy ép",
    targetCode: "M-1",
    departmentId: "SP",
  };
  const second = { ...first, id: "b", targetCode: "M-2" };
  const otherDepartment = { ...first, id: "c", departmentId: "PD" };
  const projects = [first, second, otherDepartment];
  const filters: ProjectFilterValues = {
    search: "",
    categoryId: "",
    strategicMeasureId: "",
    improvementItemId: "",
    departmentId: "SP",
    owner: "",
    targets: [projectTargetKey(first), projectTargetKey(second)],
  };
  expect(filterProjects(projects, filters).map((p) => p.id)).toEqual(["a", "b"]);
  expect(filterProjects(projects, { ...filters, search: "m-2" }).map((p) => p.id)).toEqual(["b"]);
  expect(
    filterProjects(projects, { ...filters, targets: [projectTargetKey(first)] }).map((p) => p.id),
  ).toEqual(["a"]);
  expect(filterProjects(projects, { ...filters, targets: [], departmentId: "" })).toHaveLength(3);
});
it("deduplicates product options while distinguishing codes and retaining code-only targets", () => {
  const project = createSeedState().projects[0];
  const first = { ...project, targetName: "Máy ép", targetCode: "M-1" };
  const second = { ...first, id: "b", targetCode: "M-2" };
  const options = projectTargetOptions([
    first,
    { ...first, id: "copy", targetName: "  Máy ép  " },
    second,
    { ...first, targetName: "", targetCode: "M-3" },
    { ...first, targetName: " ", targetCode: "" },
  ]);
  expect(options).toHaveLength(3);
  expect(options.map((option) => option.label)).toContain("Máy ép · M-1");
  expect(options.map((option) => option.label)).toContain("Máy ép · M-2");
  expect(options.map((option) => option.label)).toContain("M-3");
});
