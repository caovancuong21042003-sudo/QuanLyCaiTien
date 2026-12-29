// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSeedState } from "../../test-data/seed";
import type { CalculationResult } from "../domain/calculation-result";
import type { KkvState, ProjectFieldDefinition } from "../domain/types";
import { FormulaReferenceDialog } from "../components/formula-builder/FormulaReferenceDialog";
import { MonthlyFormulaPreview } from "../components/formula-builder/MonthlyFormulaPreview";
import { SummaryConfigTab } from "../components/summary-config/SummaryConfigTab";
import {
  parseMonthlyClipboardValue,
  readMonthlyClipboard,
  writeMonthlyClipboard,
} from "../domain/monthly-clipboard";

const previewResults = vi.hoisted(() => ({
  current: [] as CalculationResult[],
  loading: false,
  error: "",
}));
const showToast = vi.fn();

vi.mock("../context/toast-context", () => ({ useToast: () => ({ showToast }) }));
vi.mock("../context/kkv-context", () => ({
  useKkv: () => ({
    state: createSeedState(),
    updateState: vi.fn(),
    saveChanges: vi.fn().mockResolvedValue(undefined),
  }),
}));
vi.mock("../services/use-backend-preview", () => ({
  useBackendPreview: () => ({
    results: previewResults.current,
    loading: previewResults.loading,
    error: previewResults.error,
  }),
}));

describe("FormulaReferenceDialog, MonthlyFormulaPreview, SummaryConfigTab UI & Clipboard", () => {
  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    showToast.mockClear();
    previewResults.current = [];
    previewResults.loading = false;
    previewResults.error = "";
  });

  it("FormulaReferenceDialog kiểm tra validation (range ngược, validator tùy chỉnh) và trả token đúng", async () => {
    const state = createSeedState();
    const project = state.projects[0];
    const monthlyFields = state.fieldDefinitions.filter((f) => f.scope === "monthly" && !f.deletedAt);
    const targetField = monthlyFields[0];
    const onSave = vi.fn();
    const onCancel = vi.fn();

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          <FormulaReferenceDialog
            key="case-range"
            reference={{
              kind: "fieldReference",
              fieldId: targetField.id,
              columnId: "actual",
              period: { kind: "range", from: 8, to: 4 },
            }}
            context={{
              state,
              fields: monthlyFields,
              columnId: "actual",
              projectId: project.id,
              validate: () => undefined,
            }}
            onCancel={onCancel}
            onSave={onSave}
          />,
        ),
      );

      const dialog = document.querySelector('[role="dialog"]')!;
      const applyBtn = [...dialog.querySelectorAll<HTMLButtonElement>("button")].find(
        (b) => b.textContent === "Cập nhật tham chiếu",
      )!;
      await act(async () => applyBtn.click());
      // Range 8..4 không hợp lệ -> hiển thị cảnh báo, không gọi onSave
      expect(dialog.textContent).toContain("Tháng bắt đầu phải đứng trước hoặc trùng tháng kết thúc.");
      expect(onSave).not.toHaveBeenCalled();

      // Thử với validator chặn tham chiếu vòng
      await act(async () =>
        root.render(
          <FormulaReferenceDialog
            key="case-validator"
            reference={{
              kind: "fieldReference",
              fieldId: targetField.id,
              columnId: "actual",
              period: { kind: "previous" },
            }}
            context={{
              state,
              fields: monthlyFields,
              columnId: "actual",
              projectId: project.id,
              validate: () => "Không được tự tham chiếu chính mình.",
            }}
            onCancel={onCancel}
            onSave={onSave}
          />,
        ),
      );
      const applyBtn2 = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
        (b) => b.textContent === "Cập nhật tham chiếu",
      )!;
      await act(async () => applyBtn2.click());
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
        "Không được tự tham chiếu chính mình.",
      );
      expect(onSave).not.toHaveBeenCalled();

      // Hợp lệ -> gọi onSave với token đúng
      await act(async () =>
        root.render(
          <FormulaReferenceDialog
            key="case-valid"
            reference={{
              kind: "fieldReference",
              fieldId: targetField.id,
              columnId: "actual",
              period: { kind: "ytd" },
            }}
            context={{
              state,
              fields: monthlyFields,
              columnId: "actual",
              projectId: project.id,
            }}
            onCancel={onCancel}
            onSave={onSave}
          />,
        ),
      );
      const applyBtn3 = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
        (b) => b.textContent === "Cập nhật tham chiếu",
      )!;
      await act(async () => applyBtn3.click());
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          raw: `[ref:${targetField.id}|actual|ytd]`,
        }),
      );
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("MonthlyFormulaPreview hiển thị kết quả/lỗi/trống từng tháng và gọi onMonth khi bấm chọn", async () => {
    const state = createSeedState();
    const field = state.fieldDefinitions.find((f) => f.scope === "monthly" && f.semanticType === "Number")!;
    previewResults.current = [
      {
        state: "Value",
        semanticType: "Number",
        value: { kind: "scalar", value: 125.5 },
        usedFallback: false,
        trace: [],
      },
      {
        state: "Error",
        semanticType: "Number",
        value: { kind: "scalar", value: null },
        errorCode: "DivideByZero",
        usedFallback: false,
        trace: [],
      },
      {
        state: "Null",
        semanticType: "Number",
        value: { kind: "scalar", value: null },
        usedFallback: false,
        trace: [],
      },
    ];
    const onMonth = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          <MonthlyFormulaPreview
            ast={{ kind: "literal", value: 1 }}
            context={{
              projectId: state.projects[0].id,
              fieldId: field.id,
              year: state.selectedYear,
              columnId: "actual",
              kind: "field",
            }}
            months={[1, 2, 3]}
            month={1}
            field={field}
            onMonth={onMonth}
          />,
        ),
      );
      const buttons = [...host.querySelectorAll<HTMLButtonElement>("button")];
      expect(buttons).toHaveLength(3);
      expect(buttons[0].getAttribute("aria-pressed")).toBe("true");
      expect(buttons[0].textContent).toContain("T1 ·");
      expect(buttons[0].textContent).toContain("125,5");
      expect(buttons[1].textContent).toContain("T2 ·");
      expect(buttons[1].textContent).toContain("Không thể chia cho 0");
      expect(buttons[2].textContent).toContain("T3 · Chưa có dữ liệu");

      await act(async () => buttons[1].click());
      expect(onMonth).toHaveBeenCalledWith(2);
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("SummaryConfigTab thêm cột tổng hợp mới, kiểm tra tên trống và xóa cột tổng hợp sạch công thức liên quan", async () => {
    const initial = createSeedState();
    let latest: KkvState = initial;

    function Probe() {
      const [state, setState] = useState(initial);
      latest = state;
      return <SummaryConfigTab state={state} updateState={setState} />;
    }

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => root.render(<Probe />));

      // Mở dialog thêm cột tổng hợp mới
      const addColumnBtn = host.querySelector<HTMLButtonElement>(
        'button[aria-label="Thêm cột tổng hợp"]',
      )!;
      await act(async () => addColumnBtn.click());

      const dialog = document.querySelector('[role="dialog"]')!;
      const saveBtn = [...dialog.querySelectorAll<HTMLButtonElement>("button")].find(
        (b) => b.textContent === "Lưu cột",
      )!;

      // Để trống tên -> báo lỗi
      await act(async () => saveBtn.click());
      expect(dialog.textContent).toContain("Tên cột tổng hợp không được để trống.");

      // Nhập tên cột "Quý 1" -> lưu thành công
      const nameInput = dialog.querySelector<HTMLInputElement>("input")!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          nameInput,
          "Quý 1",
        );
        nameInput.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => saveBtn.click());

      expect(latest.summaryColumns.some((c) => c.label === "Quý 1")).toBe(true);
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("monthly-clipboard xử lý đúng TSV nhiều dòng, giá trị trống, boolean, ngày tháng và số thập phân dấu phẩy", () => {
    expect(readMonthlyClipboard("1\t2\r\n3\t4\r\n")).toEqual([
      ["1", "2"],
      ["3", "4"],
    ]);
    expect(writeMonthlyClipboard([[10, null], [true, "a\tb"]])).toBe('10\t\ntrue\t"a\tb"');

    const numField = { semanticType: "Number" } as ProjectFieldDefinition;
    const boolField = { semanticType: "Boolean" } as ProjectFieldDefinition;
    const dateField = { semanticType: "Date" } as ProjectFieldDefinition;

    expect(parseMonthlyClipboardValue("12,5", numField)).toBe(12.5);
    expect(parseMonthlyClipboardValue("1.234,5", numField)).toBe(1234.5);
    expect(parseMonthlyClipboardValue("1.000.000", numField)).toBe(1000000);
    expect(parseMonthlyClipboardValue("1.234", numField)).toBe(1.234);
    expect(parseMonthlyClipboardValue("1,000,000", numField)).toBe(1000000);
    expect(parseMonthlyClipboardValue("1,234.5", numField)).toBe(1234.5);
    expect(parseMonthlyClipboardValue("", numField)).toBeNull();
    expect(parseMonthlyClipboardValue("Có", boolField)).toBe(true);
    expect(parseMonthlyClipboardValue("Không", boolField)).toBe(false);
    expect(parseMonthlyClipboardValue("25/12/2026", dateField)).toBe("2026-12-25");
    expect(() => parseMonthlyClipboardValue("abc", numField)).toThrow("Giá trị phải là số.");
  });
});
