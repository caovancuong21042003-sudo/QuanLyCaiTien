// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { createSeedState } from "../../test-data/seed";
import type { KkvState, ProjectFieldDefinition } from "../domain/types";
import { ProjectDetailPage } from "../pages/ProjectDetailPage";

let initialState: KkvState;
let latest: KkvState;
const saved = vi.fn();
const openFormula = vi.fn();

vi.mock("../context/toast-context", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("../context/kkv-context", () => ({
  useKkv() {
    const [state, setState] = useState(initialState);
    latest = state;
    return {
      state,
      updateState: (update: (current: KkvState) => KkvState) => {
        saved();
        setState(update);
      },
    };
  },
}));
vi.mock("../pages/FormulaConfigPage", () => ({
  FormulaConfigPage: ({ quickEditor }: { quickEditor: unknown }) => {
    openFormula(quickEditor);
    return null;
  },
}));

it("pastes one edit batch without writing formula cells and opens the exact clicked cell", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const seed = createSeedState();
  const project = { ...seed.projects[0], templateId: undefined };
  const manual: ProjectFieldDefinition = {
    id: "manual",
    code: "manual",
    label: "Nhập liệu",
    scope: "monthly",
    ownerType: "project",
    ownerId: project.id,
    columnType: "standalone",
    semanticType: "Number",
    displayMode: "number",
    displayPrecision: 2,
    inputMode: "manual",
    rowIndex: 1,
    sortOrder: 10,
  };
  const computed: ProjectFieldDefinition = {
    ...manual,
    id: "computed",
    code: "computed",
    label: "Có công thức",
    inputMode: "formula",
    sortOrder: 20,
    formula: {
      id: "test-formula",
      ast: { kind: "literal", value: 100 },
      businessExpression: "100",
      internalExpression: "100",
    },
  };
  const column = seed.monthlyColumns[0];
  initialState = {
    ...seed,
    projects: [project],
    selectedYear: project.year,
    monthlyColumns: [column],
    summaryColumns: [],
    fieldDefinitions: [manual, computed],
    projectMonthlyFieldConfigs: [],
    projectMonthlyLayouts: [],
    monthlyValues: [],
    formulaOverrides: [],
  };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () =>
      root.render(
        <ProjectDetailPage
          projectId={project.id}
          section="monthly"
          onSelectProject={vi.fn()}
          onSectionChange={vi.fn()}
          onBack={vi.fn()}
        />,
      ),
    );
    await act(async () => {
      [...host.querySelectorAll("button")]
        .find((button) => button.textContent === "Chỉnh sửa")!
        .click();
    });
    const first = host.querySelector<HTMLElement>('[data-monthly-cell="0:0"]')!;
    expect(first.querySelector("input")).not.toBeNull();
    expect(host.querySelector('[data-monthly-cell="1:0"] input')).toBeNull();
    const viewport = host.querySelector<HTMLElement>(
      '[role="region"][aria-label="Dữ liệu 12 tháng"]',
    )!;
    Object.assign(viewport, {
      setPointerCapture: vi.fn(),
      hasPointerCapture: () => true,
      releasePointerCapture: vi.fn(),
    });
    const dragCell = async (from: number, to: number, target: HTMLElement = first) => {
      await act(async () => {
        target.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            pointerType: "mouse",
            clientX: from,
            buttons: 1,
          }),
        );
        viewport.dispatchEvent(
          new PointerEvent("pointermove", {
            bubbles: true,
            pointerId: 1,
            pointerType: "mouse",
            clientX: to,
            buttons: 1,
          }),
        );
        viewport.dispatchEvent(
          new PointerEvent("pointerup", {
            bubbles: true,
            pointerId: 1,
            pointerType: "mouse",
            clientX: to,
          }),
        );
      });
    };
    await dragCell(150, 50);
    expect(viewport.scrollLeft).toBe(100);
    expect(document.activeElement).not.toBe(first);
    await dragCell(50, 150);
    expect(viewport.scrollLeft).toBe(0);
    await dragCell(150, 50, first.querySelector("input")!);
    expect(viewport.scrollLeft).toBe(100);
    await dragCell(50, 150, first.querySelector("input")!);
    expect(viewport.scrollLeft).toBe(0);
    const panButton = host.querySelector<HTMLButtonElement>('[aria-label="Kéo để cuộn bảng"]')!;
    await act(async () => panButton.click());
    expect(panButton.getAttribute("aria-pressed")).toBe("true");
    expect(first.querySelector("input")).toBeNull();
    await dragCell(150, 50);
    expect(viewport.scrollLeft).toBe(100);
    await dragCell(50, 150);
    expect(viewport.scrollLeft).toBe(0);
    await act(async () => panButton.click());

    const input = first.querySelector<HTMLInputElement>("input")!;
    await act(async () => input.focus());
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        input,
        "1.109999",
      );
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => input.blur());
    expect(input.value).toBe("1.11");
    expect(latest.monthlyValues).toMatchObject([
      { fieldId: manual.id, columnId: column.id, month: 1, value: 1.109999 },
    ]);
    await act(async () => input.focus());
    expect(input.value).toBe("1.109999");
    await act(async () => input.blur());
    expect(saved).toHaveBeenCalledTimes(1);

    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", {
      value: { types: ["text/plain"], getData: () => "5\t6\r\n999\t999" },
    });
    await act(async () => {
      input.focus();
      input.dispatchEvent(paste);
    });
    expect(saved).toHaveBeenCalledTimes(2);
    expect(latest.monthlyValues).toMatchObject([
      { fieldId: manual.id, columnId: column.id, month: 1, value: 5 },
      { fieldId: manual.id, columnId: column.id, month: 2, value: 6 },
    ]);
    const target = host.querySelector('[data-monthly-cell="1:1"]')!;
    await act(async () => {
      target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    });
    await act(async () => {
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
        .find((item) => item.textContent === "Cấu hình công thức")!
        .click();
    });
    expect(openFormula).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: project.id,
        fieldId: computed.id,
        columnId: column.id,
        month: 2,
      }),
    );
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
