// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { createSeedState } from "../../test-data/seed";
import { ProjectFieldManagerDrawer } from "../components/projects/ProjectFieldManagerDrawer";
import { effectiveProjectField } from "../domain/metadata";

vi.mock("../context/toast-context", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("../components/rich-text/RichTextEditor", () => ({ RichTextEditor: () => null }));

it("lists hidden and deleted project fields together and updates after restoring", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  let state = createSeedState();
  const project = state.projects[0];
  state.projectFieldConfigs = state.projectFieldConfigs.filter(
    (config) => config.projectId !== project.id,
  );
  const template = state.projectFieldTemplates.find((item) => item.id === project.templateId)!;
  const [active, inheritedHidden, overriddenHidden] = template.projectFields!;
  const label = (id: string) =>
    effectiveProjectField(
      state,
      project.id,
      state.fieldDefinitions.find((field) => field.id === id)!,
    ).label;
  inheritedHidden.visible = false;
  state.projectFieldConfigs.push({
    projectId: project.id,
    fieldId: overriddenHidden.fieldId,
    visible: false,
  });
  state.fieldDefinitions.push({
    ...state.fieldDefinitions.find((field) => field.id === active.fieldId)!,
    id: "private-default-visible",
    code: "PRIVATE-DEFAULT",
    label: "Chỉ tiêu riêng mặc định bật",
    ownerType: "project",
    ownerId: project.id,
  });
  state.fieldDefinitions.push({
    ...state.fieldDefinitions.find((field) => field.id === "private-default-visible")!,
    id: "private-deleted",
    code: "PRIVATE-DELETED",
    label: "Chỉ tiêu riêng đã xóa",
    deletedAt: "2026-01-01T00:00:00.000Z",
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const render = () =>
    root.render(
      <ProjectFieldManagerDrawer
        open
        state={state}
        projectId={project.id}
        updateState={(update) => {
          state = update(state);
          render();
        }}
        onClose={vi.fn()}
        onAdded={vi.fn()}
        onConfigureFormula={vi.fn()}
      />,
    );
  try {
    await act(async () => render());
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain(label(active.fieldId));
    expect(dialog.textContent).toContain("Chỉ tiêu riêng mặc định bật");
    expect(dialog.textContent).not.toContain(label(inheritedHidden.fieldId));
    const activeList = dialog.querySelector('[aria-label="Danh sách chỉ tiêu đang sử dụng"]')!;
    const selectField = (fieldLabel: string) =>
      [...activeList.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")]
        .find((button) => button.textContent?.startsWith(fieldLabel))!
        .click();
    const editingField = () => dialog.querySelector("h2")?.textContent;
    expect(editingField()).toBe(label(active.fieldId));
    await act(async () => selectField("Chỉ tiêu riêng mặc định bật"));
    expect(editingField()).toBe("Chỉ tiêu riêng mặc định bật");
    await act(async () => selectField(label(active.fieldId)));
    expect(editingField()).toBe(label(active.fieldId));
    expect(dialog.querySelectorAll("h2")).toHaveLength(1);
    const firstRow = activeList.firstElementChild!;
    const privateRow = [...activeList.children].find((row) =>
      row.textContent?.includes("Chỉ tiêu riêng mặc định bật"),
    )!;
    const transfer = { effectAllowed: "", dropEffect: "", setData: vi.fn() };
    const drag = (target: Element, type: string, clientY = 0) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientY });
      Object.defineProperty(event, "dataTransfer", { value: transfer });
      target.dispatchEvent(event);
    };
    await act(async () => drag(privateRow.querySelector('[draggable="true"]')!, "dragstart"));
    await act(async () => drag(firstRow, "dragover", -1));
    await act(async () => drag(firstRow, "drop", -1));
    expect(activeList.firstElementChild).toBe(privateRow);
    expect(editingField()).toBe(label(active.fieldId));
    expect(dialog.textContent).not.toContain("Đã tùy chỉnh so với mẫu");

    await act(async () => {
      privateRow.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click();
    });
    await act(async () => {
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
        .find((item) => item.textContent === "Đưa xuống dưới")!
        .click();
    });
    expect(activeList.firstElementChild).toBe(firstRow);
    expect(editingField()).toBe(label(active.fieldId));
    const openInactiveTab = () =>
      [...dialog.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
        .find((item) => item.textContent === "Không sử dụng")!
        .click();
    const restoreField = (fieldLabel: string) => {
      const fieldName = [...dialog.querySelectorAll("p")].find(
        (item) => item.textContent === fieldLabel,
      );
      const actions = [...fieldName!.closest(".MuiPaper-root")!.querySelectorAll("button")];
      actions.find((button) => button.textContent === "Đưa lại vào dự án")!.click();
    };
    await act(async () => openInactiveTab());
    expect(dialog.textContent).not.toContain(label(active.fieldId));
    expect(dialog.textContent).not.toContain("Chỉ tiêu riêng mặc định bật");
    expect(dialog.textContent).toContain(label(inheritedHidden.fieldId));
    expect(dialog.textContent).toContain(label(overriddenHidden.fieldId));
    expect(dialog.textContent).not.toContain("Đang ẩn");
    expect(dialog.textContent).toContain("Chỉ tiêu riêng đã xóa");
    expect(dialog.textContent).not.toContain("Đã xóa");
    await act(async () => restoreField(label(overriddenHidden.fieldId)));
    expect(dialog.textContent).toContain(label(overriddenHidden.fieldId));
    await act(async () => openInactiveTab());
    expect(dialog.textContent).not.toContain(label(overriddenHidden.fieldId));
    expect(dialog.textContent).toContain(label(inheritedHidden.fieldId));
    await act(async () => restoreField("Chỉ tiêu riêng đã xóa"));
    expect(dialog.textContent).toContain("Chỉ tiêu riêng đã xóa");
    await act(async () => openInactiveTab());
    expect(dialog.textContent).not.toContain("Chỉ tiêu riêng đã xóa");
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
