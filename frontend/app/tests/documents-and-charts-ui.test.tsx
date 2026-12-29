// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSeedState } from "../../test-data/seed";
import { ProjectDocuments } from "../components/projects/ProjectDocuments";
import { ProjectDocumentPreview } from "../components/projects/ProjectDocumentPreview";
import {
  maxDocumentSize,
  workbookType,
  wordType,
  type ProjectDocument,
  type WorkbookPreview,
  type WordPreviewBlock,
} from "../services/project-documents-api";
import { buildChartData } from "../domain/chart-data";
import { createChartDefinition } from "../domain/chart-definition";
import { FormulaEngine } from "../formula/formula-engine";

const showToast = vi.fn();
vi.mock("../context/toast-context", () => ({ useToast: () => ({ showToast }) }));

describe("Tài liệu dự án, Xem trước Excel/Word/Ảnh và Biểu đồ", () => {
  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    showToast.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("chặn tải tệp rỗng hoặc vượt quá 20 MB và bảo vệ xóa tệp đang có liên kết", async () => {
    const linkedDoc: ProjectDocument = {
      id: "doc-linked",
      projectId: "p1",
      fileName: "bang-tinh.xlsx",
      contentType: workbookType,
      size: 2048,
      createdAt: "2026-12-24T00:00:00Z",
      links: [{ id: "link-1", fieldId: "savingUsd", month: 1, columnId: "actual" }],
    };
    const freeDoc: ProjectDocument = {
      id: "doc-free",
      projectId: "p1",
      fileName: "anh-hien-truong.png",
      contentType: "image/png",
      size: 512,
      createdAt: "2026-12-24T00:00:00Z",
      links: [],
    };
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204, json: async () => null });
    vi.stubGlobal("fetch", fetchMock);
    const refresh = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          <ProjectDocuments
            projectId="p1"
            visible
            library={{ items: [linkedDoc, freeDoc], loading: false, error: "", refresh }}
            onCloseTarget={vi.fn()}
            targetLabel={() => "Hiệu quả · Thực tế · T1"}
            savePendingChanges={vi.fn().mockResolvedValue(undefined)}
          />,
        ),
      );

      // 1. Tải lên tệp 0 byte và tệp > 20 MB -> báo lỗi, không gọi fetch
      const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
      const emptyFile = new File([], "rong.pdf", { type: "application/pdf" });
      const oversizedFile = new File(["x"], "qua-lon.pdf", { type: "application/pdf" });
      Object.defineProperty(oversizedFile, "size", { value: maxDocumentSize + 1 });
      Object.defineProperty(input, "files", { value: [emptyFile, oversizedFile] });
      await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
      expect(host.textContent).toContain("rong.pdf");
      expect(host.textContent).toContain("qua-lon.pdf");
      expect(fetchMock).not.toHaveBeenCalled();

      // 2. Bấm xóa tệp đang có liên kết -> mở hộp thoại xem liên kết thay vì xóa ngay
      const deleteLinkedBtn = host.querySelector<HTMLButtonElement>(
        'button[aria-label="Xóa bang-tinh.xlsx"]',
      )!;
      await act(async () => deleteLinkedBtn.click());
      const linksDialog = document.querySelector('[role="dialog"]')!;
      expect(linksDialog.textContent).toContain("Hiệu quả · Thực tế · T1");
      expect(fetchMock).not.toHaveBeenCalled();
      const closeLinksBtn = [...linksDialog.querySelectorAll("button")].find(
        (button) => button.textContent === "Đóng",
      )!;
      await act(async () => closeLinksBtn.click());

      // 3. Bấm xóa tệp không có liên kết -> mở dialog xác nhận -> gọi DELETE
      const deleteFreeBtn = host.querySelector<HTMLButtonElement>(
        'button[aria-label="Xóa anh-hien-truong.png"]',
      )!;
      await act(async () => deleteFreeBtn.click());
      const confirmDialog = [...document.querySelectorAll('[role="dialog"]')].find((d) =>
        d.textContent?.includes("Xóa tài liệu khỏi dự án?"),
      )!;
      expect(confirmDialog.textContent).toContain("anh-hien-truong.png");
      const confirmDeleteBtn = [...confirmDialog.querySelectorAll("button")].find(
        (button) => button.textContent === "Xóa tài liệu",
      )!;
      await act(async () => confirmDeleteBtn.click());
      expect(fetchMock).toHaveBeenCalledWith("/api/projects/p1/documents/doc-free", {
        method: "DELETE",
      });
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("ProjectDocumentPreview phân trang Excel (Hàng tiếp / Cột tiếp), hiển thị Word và chuyển ảnh", async () => {
    const excelDoc: ProjectDocument = {
      id: "doc-xls",
      projectId: "p1",
      fileName: "bao-cao.xlsx",
      contentType: workbookType,
      size: 5000,
      createdAt: "2026-12-24T00:00:00Z",
      links: [],
    };
    const page1: WorkbookPreview = {
      sheets: ["Sheet1", "Sheet2"],
      sheet: "Sheet1",
      row: 1,
      column: 1,
      endRow: 60,
      endColumn: 24,
      lastRow: 120,
      lastColumn: 30,
      rowPageSize: 60,
      columnPageSize: 24,
      rowDimensions: [{ index: 1, size: 24 }],
      columnDimensions: [{ index: 1, size: 100 }],
      rows: [[{ address: "A1", value: "100", formula: null, rowSpan: 1, columnSpan: 1 }]],
    };
    const page2: WorkbookPreview = {
      ...page1,
      row: 61,
      endRow: 120,
      rowDimensions: [{ index: 61, size: 24 }],
      rows: [[{ address: "A61", value: "200", formula: "=SUM(A1:A60)", rowSpan: 1, columnSpan: 1 }]],
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => page1 })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => page2 });
    vi.stubGlobal("fetch", fetchMock);

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(<ProjectDocumentPreview document={excelDoc} onClose={vi.fn()} />),
      );
      const dialog = document.querySelector('[role="dialog"]')!;
      expect(dialog.textContent).toContain("Hàng 1–60 / 120");
      const nextRowBtn = [...dialog.querySelectorAll<HTMLButtonElement>("button")].find(
        (button) => button.textContent === "Hàng tiếp",
      )!;
      expect(nextRowBtn.disabled).toBe(false);
      await act(async () => nextRowBtn.click());
      expect(fetchMock).toHaveBeenLastCalledWith(
        "/api/projects/p1/documents/doc-xls/workbook?row=61&column=1&sheet=Sheet1",
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
      expect(dialog.textContent).toContain("Hàng 61–120 / 120");

      // Nhảy nhanh tới hàng 95 bằng ô "Tới hàng"
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ...page2, row: 95, endRow: 120 }),
      });
      const jumpInput = dialog.querySelector<HTMLInputElement>('input[type="number"]')!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          jumpInput,
          "95",
        );
        jumpInput.dispatchEvent(new Event("input", { bubbles: true }));
      });
      const goBtn = [...dialog.querySelectorAll<HTMLButtonElement>("button")].find(
        (button) => button.textContent === "Đi",
      )!;
      await act(async () => goBtn.click());
      expect(fetchMock).toHaveBeenLastCalledWith(
        "/api/projects/p1/documents/doc-xls/workbook?row=95&column=1&sheet=Sheet1",
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );

      // Kiểm tra xem trước Word (.docx)
      const wordDoc: ProjectDocument = {
        ...excelDoc,
        id: "doc-word",
        fileName: "huong-dan.docx",
        contentType: wordType,
      };
      const wordBlocks: WordPreviewBlock[] = [
        { kind: "heading", runs: [{ text: "Quy trình cải tiến", bold: false, italic: false }] },
        {
          kind: "paragraph",
          runs: [
            { text: "Bước 1", bold: true, italic: false },
            { text: ": Đo công suất", bold: false, italic: false },
          ],
        },
      ];
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => wordBlocks });
      await act(async () =>
        root.render(<ProjectDocumentPreview document={wordDoc} onClose={vi.fn()} />),
      );
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Quy trình cải tiến");
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Bước 1: Đo công suất");

      // Kiểm tra xem trước Ảnh với nút chuyển Ảnh trước / Ảnh tiếp và Zoom
      const imgDoc: ProjectDocument = {
        ...excelDoc,
        id: "doc-img",
        fileName: "may-1.png",
        contentType: "image/png",
      };
      const onPrev = vi.fn();
      const onNext = vi.fn();
      await act(async () =>
        root.render(
          <ProjectDocumentPreview
            document={imgDoc}
            onClose={vi.fn()}
            onPreviousImage={onPrev}
            onNextImage={onNext}
          />,
        ),
      );
      const imgDialog = document.querySelector('[role="dialog"]')!;
      const zoomBtn = imgDialog.querySelector<HTMLButtonElement>('button[aria-label="Phóng to ảnh"]')!;
      await act(async () => zoomBtn.click());
      expect(imgDialog.querySelector('button[aria-label="Thu nhỏ ảnh"]')).not.toBeNull();
      const nextImgBtn = [...imgDialog.querySelectorAll<HTMLButtonElement>("button")].find(
        (button) => button.textContent === "Ảnh tiếp",
      )!;
      await act(async () => nextImgBtn.click());
      expect(onNext).toHaveBeenCalledOnce();
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("buildChartData sắp xếp dự án theo giá trị giảm dần và tăng dần chính xác", () => {
    const state = createSeedState();
    const chart = createChartDefinition(state, "summary");
    chart.categoryAxis = "project";
    chart.categorySort = "valueDesc";
    chart.series = [
      {
        ...chart.series[0],
        sourceKind: "summaryColumn",
        summaryRowId: undefined,
        summaryColumnId: state.summaryColumns[0].id,
        metricId: state.monthlySummaryMetrics[0].id,
        columnId: state.monthlyColumns[0].id,
      },
    ];
    const engine = new FormulaEngine(state, {
      filteredProjectIds: state.projects.map((p) => p.id),
    });

    const desc = buildChartData(state, chart, state.projects, engine);
    const descTotals = desc.series[0].values.map((v) => v ?? 0);
    expect(descTotals).toEqual([...descTotals].sort((a, b) => b - a));

    const asc = buildChartData(
      state,
      { ...chart, categorySort: "valueAsc" },
      state.projects,
      engine,
    );
    const ascTotals = asc.series[0].values.map((v) => v ?? 0);
    expect(ascTotals).toEqual([...ascTotals].sort((a, b) => a - b));
  });
});
