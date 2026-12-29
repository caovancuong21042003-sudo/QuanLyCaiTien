// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it, vi } from "vitest";
import type { KkvState } from "../domain/types";
import { FormulaConfigPage } from "../pages/FormulaConfigPage";
import { workspaceApi } from "../services/workspace-api";
import { createSeedState } from "../../test-data/seed";

let initialState: KkvState;
let latestState: KkvState;
const saveChanges = vi.fn().mockResolvedValue(undefined);

vi.mock("../context/kkv-context", () => ({
  useKkv() {
    const [state, setState] = useState(initialState);
    latestState = state;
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
vi.mock("../components/formula-builder/FormulaExpressionEditor", () => ({
  FormulaExpressionEditor: ({
    onChange,
  }: {
    onChange: (value: { business: string; internal: string }) => void;
  }) => (
    <button onClick={() => onChange({ business: "987", internal: "987" })}>Đổi biểu thức</button>
  ),
}));

it(
  "edits the template in the same quick popup while preserving the project's monthly override",
  { timeout: 15_000 },
  async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    initialState = createSeedState();
    const project = initialState.projects[0];
    const template = initialState.projectFieldTemplates.find(
      (item) => item.id === project.templateId,
    )!;
    const formula = template.formulas!.find((item) => item.columnId)!;
    const { fieldId, columnId } = formula;
    initialState.formulaOverrides = [
      {
        id: "private-month",
        projectId: project.id,
        fieldId,
        columnId: columnId!,
        year: project.year,
        months: [2],
        formula: {
          id: "private-formula",
          ast: { kind: "literal", value: 42 },
          internalExpression: "42",
          businessExpression: "42",
          columnId,
        },
      },
    ];
    const onClose = vi.fn();
    const router = createMemoryRouter(
      [
        {
          path: "/project",
          element: (
            <FormulaConfigPage
              quickEditor={{ projectId: project.id, fieldId, columnId, month: 2, onClose }}
            />
          ),
        },
      ],
      { initialEntries: ["/project"] },
    );
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const click = async (buttonText: string) => {
      const button = [
        ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
      ].find((item) => item.textContent === buttonText)!;
      await act(async () => button.click());
    };

    try {
      await act(async () => root.render(<RouterProvider router={router} />));
      const dialog = document.querySelector('[role="dialog"]')!;
      expect(dialog.textContent).toContain("Sửa công thức riêng");
      await click("Đổi biểu thức");
      await click("Sửa công thức mẫu");
      expect(document.body.textContent).toContain("Bỏ các thay đổi chưa lưu?");
      await click("Tiếp tục chỉnh sửa");
      expect(dialog.textContent).toContain("Sửa công thức riêng");
      await click("Sửa công thức mẫu");
      await click("Bỏ thay đổi");
      expect(document.querySelector('[role="dialog"]')).toBe(dialog);
      expect(dialog.textContent).toContain("Thay đổi sẽ áp dụng cho 2 dự án");
      expect(dialog.textContent).toContain("Áp dụng tất cả các tháng");
      expect(workspaceApi.templateFormulaImpact).toHaveBeenCalledWith(
        template.id,
        fieldId,
        columnId,
        expect.any(AbortSignal),
      );

      await click("Đổi biểu thức");
      await click("Lưu công thức mẫu");
      expect(saveChanges).toHaveBeenCalledTimes(1);
      expect(latestState.formulaOverrides).toEqual(initialState.formulaOverrides);
      const updated = latestState.projectFieldTemplates.find((item) => item.id === template.id)!;
      expect(
        updated.formulas!.find((item) => item.fieldId === fieldId && item.columnId === columnId)
          ?.formula.ast,
      ).toEqual({ kind: "literal", value: 987 });
      expect(dialog.textContent).toContain("Cấu hình công thức");
      expect(dialog.textContent).toContain("987");
      expect(dialog.textContent).toContain("42");
      const addPrivateButton = [...dialog.querySelectorAll("button")].find(
        (button) => button.textContent === "Thêm công thức riêng",
      );
      expect(addPrivateButton?.nextElementSibling?.textContent).toBe("Sửa công thức mẫu");
      expect(onClose).not.toHaveBeenCalled();
      expect(router.state.location.pathname).toBe("/project");
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  },
);
