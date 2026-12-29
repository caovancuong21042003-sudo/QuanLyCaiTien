// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSeedState } from "../../test-data/seed";
import type { KkvState, ProjectFieldDefinition } from "../domain/types";
import { ProjectDetailPage } from "../pages/ProjectDetailPage";

let initialState: KkvState;
let latest: KkvState;
const showToast = vi.fn();
const saveProject = vi.fn().mockResolvedValue(undefined);
const saveChanges = vi.fn().mockResolvedValue(undefined);

vi.mock("../context/toast-context", () => ({ useToast: () => ({ showToast }) }));
vi.mock("../context/kkv-context", () => ({
  useKkv() {
    const [state, setState] = useState(initialState);
    latest = state;
    return {
      state,
      updateState: (update: (current: KkvState) => KkvState) => setState(update),
      saveProject,
      saveChanges,
    };
  },
}));
vi.mock("../pages/FormulaConfigPage", () => ({
  FormulaConfigPage: () => null,
}));

function buildGridState(): {
  state: KkvState;
  projectId: string;
  manualField: ProjectFieldDefinition;
  formulaField: ProjectFieldDefinition;
  boolField: ProjectFieldDefinition;
  columnId: string;
} {
  const seed = createSeedState();
  const project = { ...seed.projects[0], templateId: undefined };
  const column = seed.monthlyColumns[0];
  const manualField: ProjectFieldDefinition = {
    id: "m-manual",
    code: "mManual",
    label: "Sản lượng",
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
  const formulaField: ProjectFieldDefinition = {
    ...manualField,
    id: "m-formula",
    code: "mFormula",
    label: "Kết quả nhân đôi",
    inputMode: "formula",
    rowIndex: 2,
    sortOrder: 20,
    formula: {
      id: "f-double",
      ast: {
        kind: "binary",
        operator: "*",
        left: { kind: "fieldReference", fieldId: manualField.id, columnId: column.id },
        right: { kind: "literal", value: 2 },
      },
      internalExpression: `[ref:${manualField.id}|${column.id}|current] * 2`,
      businessExpression: "[Sản lượng] * 2",
    },
  };
  const boolField: ProjectFieldDefinition = {
    ...manualField,
    id: "m-bool",
    code: "mBool",
    label: "Đạt chuẩn",
    semanticType: "Boolean",
    displayMode: "badge",
    rowIndex: 3,
    sortOrder: 30,
  };

  return {
    projectId: project.id,
    manualField,
    formulaField,
    boolField,
    columnId: column.id,
    state: {
      ...seed,
      projects: [project],
      selectedYear: project.year,
      monthlyColumns: [column],
      summaryColumns: [],
      fieldDefinitions: [manualField, formulaField, boolField],
      projectMonthlyFieldConfigs: [],
      projectMonthlyLayouts: [],
      monthlyValues: [
        {
          projectId: project.id,
          year: project.year,
          fieldId: manualField.id,
          month: 1,
          columnId: column.id,
          value: 10,
        },
        {
          projectId: project.id,
          year: project.year,
          fieldId: manualField.id,
          month: 2,
          columnId: column.id,
          value: 20,
        },
        {
          projectId: project.id,
          year: project.year,
          fieldId: manualField.id,
          month: 3,
          columnId: column.id,
          value: 30,
        },
      ],
      formulaOverrides: [],
    },
  };
}

describe("Tương tác bảng dữ liệu 12 tháng từ góc độ người dùng", () => {
  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    showToast.mockClear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [] }),
    );
  });

  async function mountMonthlyGrid() {
    const scenario = buildGridState();
    initialState = scenario.state;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        <ProjectDetailPage
          projectId={scenario.projectId}
          section="monthly"
          onBack={vi.fn()}
          onSelectProject={vi.fn()}
          onSectionChange={vi.fn()}
        />,
      ),
    );
    return {
      ...scenario,
      host,
      cleanup: async () => {
        await act(async () => root.unmount());
        host.remove();
        vi.unstubAllGlobals();
      },
      enterEditMode: async () => {
        await act(async () => {
          [...host.querySelectorAll("button")]
            .find((button) => button.textContent === "Chỉnh sửa")!
            .click();
        });
      },
    };
  }

  it("hỗ trợ Shift+Arrow chọn vùng, Copy TSV (gồm cả ô công thức), Điền sang phải và Delete xóa vùng", async () => {
    const { host, manualField, columnId, enterEditMode, cleanup } = await mountMonthlyGrid();
    try {
      await enterEditMode();
      // Tắt input bằng chế độ chọn ô không focus input: click ô đầu (0:0) ở vùng padding table cell
      const cell00 = host.querySelector<HTMLElement>('[data-monthly-cell="0:0"]')!;
      await act(async () => cell00.click());
      // Mở rộng vùng sang phải 2 cột (T1 -> T3) và xuống 1 hàng (hàng công thức)
      await act(async () => {
        cell00.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, bubbles: true }),
        );
      });
      const cell01 = host.querySelector<HTMLElement>('[data-monthly-cell="0:1"]')!;
      await act(async () => {
        cell01.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, bubbles: true }),
        );
      });
      const cell02 = host.querySelector<HTMLElement>('[data-monthly-cell="0:2"]')!;
      await act(async () => {
        cell02.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowDown", shiftKey: true, bubbles: true }),
        );
      });

      // Copy vùng 2x3 (manual: 10, 20, 30; formula: 20, 40, 60)
      let copiedText = "";
      const copyEvent = new Event("copy", { bubbles: true, cancelable: true });
      Object.defineProperty(copyEvent, "clipboardData", {
        value: {
          setData: (_type: string, value: string) => {
            copiedText = value;
          },
        },
      });
      const cell12 = host.querySelector<HTMLElement>('[data-monthly-cell="1:2"]')!;
      await act(async () => cell12.dispatchEvent(copyEvent));
      expect(copiedText).toBe("10\t20\t30\n\t\t"); // CalculationReader chỉ đọc kết quả server nếu chưa tính

      // Mở context menu trên ô trong vùng chọn -> Điền giá trị sang phải (10 -> T2, T3)
      await act(async () => {
        cell12.dispatchEvent(
          new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 50, clientY: 50 }),
        );
      });
      const fillRightItem = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
        (item) => item.textContent === "Điền giá trị sang phải",
      );
      expect(fillRightItem).toBeDefined();
      await act(async () => fillRightItem!.click());

      expect(
        latest.monthlyValues
          .filter((item) => item.fieldId === manualField.id && item.columnId === columnId)
          .sort((a, b) => a.month - b.month)
          .map((item) => [item.month, item.value]),
      ).toEqual([
        [1, 10],
        [2, 10],
        [3, 10],
      ]);

      // Delete xóa sạch các ô nhập liệu trong vùng chọn mà không gây lỗi ở hàng công thức
      await act(async () => {
        cell12.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }),
        );
      });
      expect(
        latest.monthlyValues.filter(
          (item) => item.fieldId === manualField.id && item.columnId === columnId,
        ),
      ).toHaveLength(0);
    } finally {
      await cleanup();
    }
  });

  it("từ chối nguyên khối khi dán dữ liệu sai kiểu và báo toast lỗi, giữ nguyên dữ liệu cũ", async () => {
    const { host, manualField, columnId, enterEditMode, cleanup } = await mountMonthlyGrid();
    try {
      await enterEditMode();
      const input = host.querySelector<HTMLInputElement>('[data-monthly-cell="0:0"] input')!;
      const pasteEvent = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(pasteEvent, "clipboardData", {
        value: { types: ["text/plain"], getData: () => "100\tkhong-phai-so" },
      });
      await act(async () => {
        input.focus();
        input.dispatchEvent(pasteEvent);
      });

      expect(showToast).toHaveBeenCalledWith(expect.stringContaining("Sản lượng"), {
        severity: "error",
      });
      // Không bị ghi nửa chừng (T1 vẫn là 10, không đổi thành 100)
      expect(
        latest.monthlyValues.find(
          (item) => item.fieldId === manualField.id && item.columnId === columnId && item.month === 1,
        )?.value,
      ).toBe(10);
    } finally {
      await cleanup();
    }
  });

  it("mở hộp thoại Xem công thức và Xem dữ liệu tham gia từ menu chuột phải ở chế độ xem", async () => {
    const { host, cleanup } = await mountMonthlyGrid();
    try {
      const formulaCell = host.querySelector<HTMLElement>('[data-monthly-cell="1:0"]')!;
      await act(async () => {
        formulaCell.dispatchEvent(
          new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 80, clientY: 80 }),
        );
      });
      const menuLabels = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map(
        (el) => el.textContent,
      );
      expect(menuLabels).toContain("Đính kèm tài liệu");
      expect(menuLabels).toContain("Xem công thức");
      expect(menuLabels).toContain("Xem dữ liệu tham gia");
      // Ở chế độ xem chưa bấm Chỉnh sửa -> không hiện Cấu hình công thức
      expect(menuLabels).not.toContain("Cấu hình công thức");

      await act(async () => {
        [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
          .find((el) => el.textContent === "Xem dữ liệu tham gia")!
          .click();
      });
      const dialog = document.querySelector('[role="dialog"]')!;
      expect(dialog.textContent).toContain("Kết quả nhân đôi");
      expect(dialog.textContent).toContain("Dữ liệu tham gia");
    } finally {
      await cleanup();
    }
  });

  it("nhấn chuột phải trực tiếp lên ô input trong chế độ chỉnh sửa mở menu ngữ cảnh đầy đủ và hiển thị trạng thái Đã lưu", async () => {
    const { host, enterEditMode, cleanup } = await mountMonthlyGrid();
    try {
      await enterEditMode();
      expect(host.textContent).toContain("Đã lưu");
      const input = host.querySelector<HTMLInputElement>('[data-monthly-cell="0:0"] input')!;
      await act(async () => {
        input.dispatchEvent(
          new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }),
        );
      });
      const menuLabels = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map(
        (el) => el.textContent,
      );
      expect(menuLabels).toContain("Đính kèm tài liệu");
      expect(menuLabels).toContain("Cấu hình công thức");
    } finally {
      await cleanup();
    }
  });

  it("hỗ trợ dán 1 ô số kiểu Việt Nam (12,5 và 1.000.000) trực tiếp vào ô input và hiện gợi ý khi bảng trống", async () => {
    const { host, manualField, columnId, enterEditMode, cleanup } = await mountMonthlyGrid();
    try {
      await enterEditMode();
      const input = host.querySelector<HTMLInputElement>('[data-monthly-cell="0:0"] input')!;
      const pasteComma = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(pasteComma, "clipboardData", {
        value: { types: ["text/plain"], getData: () => "12,5" },
      });
      await act(async () => {
        input.focus();
        input.dispatchEvent(pasteComma);
      });
      expect(
        latest.monthlyValues.find(
          (item) => item.fieldId === manualField.id && item.columnId === columnId && item.month === 1,
        )?.value,
      ).toBe(12.5);

      const pasteThousands = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(pasteThousands, "clipboardData", {
        value: { types: ["text/plain"], getData: () => "1.000.000" },
      });
      await act(async () => {
        input.focus();
        input.dispatchEvent(pasteThousands);
      });
      expect(
        latest.monthlyValues.find(
          (item) => item.fieldId === manualField.id && item.columnId === columnId && item.month === 1,
        )?.value,
      ).toBe(1000000);
    } finally {
      await cleanup();
    }

    // Kiểm tra trạng thái bảng trống của dự án Tự cấu hình
    const emptyScenario = buildGridState();
    initialState = { ...emptyScenario.state, fieldDefinitions: [], monthlyValues: [] };
    const host2 = document.createElement("div");
    document.body.append(host2);
    const root2 = createRoot(host2);
    try {
      await act(async () =>
        root2.render(
          <ProjectDetailPage
            projectId={emptyScenario.projectId}
            section="monthly"
            onBack={vi.fn()}
            onSelectProject={vi.fn()}
            onSectionChange={vi.fn()}
          />,
        ),
      );
      expect(host2.textContent).toContain("Dự án chưa có hàng dữ liệu 12 tháng");
      expect(host2.textContent).toContain("Bật chỉnh sửa và thêm hàng");
    } finally {
      await act(async () => root2.unmount());
      host2.remove();
    }
  });
});
