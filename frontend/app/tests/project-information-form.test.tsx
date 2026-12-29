// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ProjectInformationForm } from "../components/projects/ProjectInformationForm";
import { createSeedState } from "../../test-data/seed";
import type { Project } from "../domain/types";

vi.mock("../components/rich-text/RichTextEditor", () => ({
  RichTextEditor: () => <div>Rich text editor</div>,
}));
it("uses configured labels and visibility in view mode", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const state = createSeedState();
  state.projectInformationFields.find((f) => f.id === "name")!.label = "Dự án cải thiện";
  state.projectInformationFields.find((f) => f.id === "targetCode")!.visible = false;
  const description = state.projectInformationFields.find((f) => f.id === "description")!;
  description.label = "Chi tiết cải tiến";
  description.visible = true;
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    await act(async () =>
      root.render(
        <ProjectInformationForm
          state={state}
          project={{
            ...state.projects[0],
            targetCode: "MUST-BE-HIDDEN",
            description: { type: "doc", content: [{ type: "paragraph" }] },
          }}
          readOnly
        />,
      ),
    );
    expect(host.textContent).toContain("Dự án cải thiện");
    expect(host.textContent).toContain(state.projects[0].name);
    expect(host.textContent).not.toContain("MUST-BE-HIDDEN");
    const descriptionLabel = [...host.querySelectorAll("p")].find(
      (item) => item.textContent === "Chi tiết cải tiến",
    );
    expect(descriptionLabel?.nextElementSibling?.textContent).toBe("—");
    expect(host.querySelectorAll("input")).toHaveLength(0);
  } finally {
    await act(async () => root.unmount());
  }
});
it("changing category clears descendant IDs in the actual edit form", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const state = createSeedState();
  state.projectCatalogItems.push({
    id: "other-category",
    kind: "category",
    code: "OTHER",
    label: "Khối khác",
    enabled: true,
    sortOrder: 20,
  });
  let current!: Project;
  function Probe() {
    const [project, setProject] = useState(state.projects[0]);
    current = project;
    return (
      <ProjectInformationForm
        state={state}
        project={project}
        onChange={(patch) => setProject((p) => ({ ...p, ...patch }))}
      />
    );
  }
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<Probe />));
    const category = host.querySelector<HTMLElement>('[role="combobox"]')!;
    await act(async () => category.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (e) => e.textContent === "Khối khác",
    )!;
    await act(async () => option.click());
    expect(current.categoryId).toBe("other-category");
    expect(current.strategicMeasureId).toBeNull();
    expect(current.improvementItemId).toBeNull();
    expect(current.departmentId).toBe(state.projects[0].departmentId);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
it("commits a typed catalog name on blur without writing to the catalog list", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const state = createSeedState();
  const count = state.projectCatalogItems.length;
  let current!: Project;
  function Probe() {
    const [project, setProject] = useState(state.projects[0]);
    current = project;
    return (
      <ProjectInformationForm
        state={state}
        project={project}
        onChange={(patch) => setProject((p) => ({ ...p, ...patch }))}
      />
    );
  }
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<Probe />));
    const department = host.querySelectorAll<HTMLInputElement>('input[role="combobox"]')[3];
    await act(async () => department.focus());
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        department,
        "Bộ phận mới",
      );
      department.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => department.blur());
    expect(current.departmentId).toBeNull();
    expect(current.catalogDrafts?.departmentId).toBe("Bộ phận mới");
    expect(state.projectCatalogItems).toHaveLength(count);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
