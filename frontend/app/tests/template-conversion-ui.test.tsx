// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSeedState } from "../../test-data/seed";
import { ConfigTemplatesTab } from "../components/project-field-config/ConfigTemplatesTab";

const convert = vi.hoisted(() => vi.fn());
const getProjectState = vi.hoisted(() => vi.fn());
const saveChanges = vi.hoisted(() => vi.fn());
vi.mock("../context/kkv-context", () => ({
  useKkv: () => ({ createTemplateFromProject: convert, getProjectState, saveChanges }),
}));
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

it("keeps the template available when deletion is rejected and allows a later retry", async () => {
  const initialState = createSeedState();
  const template = initialState.projectFieldTemplates[0];
  initialState.projects = [];
  initialState.projectFieldTemplates = [template];
  saveChanges.mockRejectedValueOnce(new Error("Không thể xóa mẫu đang được dự án sử dụng."));
  saveChanges.mockResolvedValueOnce(undefined);
  function Probe() {
    const [state, setState] = useState(initialState);
    return <ConfigTemplatesTab state={state} updateState={setState} />;
  }
  await act(async () =>
    root.render(
      <MemoryRouter>
        <Probe />
      </MemoryRouter>,
    ),
  );
  const deleteTemplate = async () => {
    await act(async () =>
      container.querySelector<HTMLButtonElement>('button[aria-label="Xóa mẫu"]')!.click(),
    );
    await act(async () => {
      [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')]
        .find((button) => button.textContent === "Xóa mẫu")!
        .click();
    });
  };
  await deleteTemplate();
  expect(container.textContent).toContain("Không thể xóa mẫu đang được dự án sử dụng.");
  expect(container.textContent).toContain(template.label);
  await deleteTemplate();
  expect(container.textContent).not.toContain(template.label);
  expect(saveChanges).toHaveBeenCalledTimes(2);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.clearAllMocks();
});

it("Tạo mẫu từ dự án gọi thao tác chuyển nguyên khối, không lưu mẫu riêng lẻ", async () => {
  const state = createSeedState();
  state.projects = state.projects.filter((project) => project.id === "project-4");
  getProjectState.mockResolvedValue(state);
  const updateState = vi.fn();
  let finish!: () => void;
  convert.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  await act(async () =>
    root.render(
      <MemoryRouter>
        <ConfigTemplatesTab state={state} updateState={updateState} />
      </MemoryRouter>,
    ),
  );
  const open = container.querySelector<HTMLButtonElement>('button[title="Open"]')!;
  await act(async () => open.click());
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((item) =>
    item.textContent?.includes(state.projects[0].name),
  )!;
  await act(async () => option.click());
  const create = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "Tạo mẫu từ dự án",
  )!;
  await act(async () => create.click());
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
  expect(dialog.textContent).toContain(`Tạo mẫu và chuyển dự án ${state.projects[0].name}`);
  expect(dialog.querySelector<HTMLFieldSetElement>("fieldset[disabled]")?.disabled).toBe(true);
  const save = [...dialog.querySelectorAll("button")].find(
    (button) => button.textContent === "Tạo mẫu và chuyển dự án",
  )!;
  await act(async () => save.click());
  expect(convert).toHaveBeenCalledWith(
    state,
    "project-4",
    `Mẫu từ ${state.projects[0].name}`,
    expect.any(String),
  );
  expect(updateState).not.toHaveBeenCalled();
  expect(save.disabled).toBe(true);
  await act(async () => finish());
});
