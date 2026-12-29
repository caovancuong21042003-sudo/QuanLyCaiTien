// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { KkvProvider, WorkspaceBoundary } from "../context/kkv-context";
import { ProjectTablePage } from "../pages/ProjectTablePage";
import { createSeedState } from "../../test-data/seed";
import { I18nProvider, useI18n, useLocalizedState } from "../i18n/i18n-context";
import { LocalizationConfigTab } from "../components/project-field-config/LocalizationConfigTab";
import { ExportSummaryDialog } from "../components/projects/ExportSummaryDialog";
import { DiscardChangesDialog } from "../components/DiscardChangesDialog";
import { TableWorkspace } from "../components/table-workspace/TableWorkspace";
import { ProjectInformationForm } from "../components/projects/ProjectInformationForm";
import { translateMonth, translateUi } from "../i18n/ui-translate";
import { setCurrentLanguage } from "../i18n/lang-store";
import { buildChartData } from "../domain/chart-data";
import { fieldScopeLabel, formulaErrorLabel, inputModeLabel } from "../domain/field-labels";
import { formatMonthApplication, formatMonthRange } from "../utils/month-range";
import { periodLabel } from "../formula/ast-utils";
import { attachServerCalculations, calculationKey } from "../services/calculation-cache";
import { CalculationReader } from "../services/calculation-reader";
import { scalar, valueResult } from "../domain/calculation-result";
import type { KkvState } from "../domain/types";

const showToast = vi.fn();
vi.mock("../context/toast-context", () => ({ useToast: () => ({ showToast }) }));

describe("Song ngữ Việt – Nhật (I18nProvider, LocalizationConfigTab & ExportSummaryDialog)", () => {
  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    window.localStorage.clear();
    showToast.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("chuyển đổi VI ↔ JA dịch toàn bộ nhãn cấu hình/UI nhưng giữ nguyên dữ liệu người dùng nhập và giữ cache tính toán", async () => {
    const baseState = createSeedState();
    const firstProject = baseState.projects[0];
    const firstMonthly = baseState.fieldDefinitions.find((f) => f.scope === "monthly")!;
    const firstCol = baseState.monthlyColumns[0];

    // Gắn sẵn kết quả tính toán từ máy chủ vào state gốc để đảm bảo bản chiếu localizeState không làm mất cache
    attachServerCalculations(baseState, {
      [calculationKey(firstProject.id, firstMonthly.id, baseState.selectedYear, 1, firstCol.id)]:
        valueResult(scalar(1234.5), "Number"),
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [
        {
          entityType: "FieldDefinition",
          entityId: firstMonthly.id,
          property: "label",
          language: "ja",
          value: "カスタム月次指標",
        },
      ],
    });
    vi.stubGlobal("fetch", fetchMock);

    let capturedLocalized: KkvState | null = null;
    let capturedMonth1 = "";
    let capturedNavTitle = "";
    let switchLang: (lang: "vi" | "ja") => void = () => {};

    function Probe() {
      const { language, setLanguage, t, monthLabel } = useI18n();
      const localized = useLocalizedState(baseState);
      capturedLocalized = localized;
      capturedMonth1 = monthLabel(1);
      capturedNavTitle = t("nav.table");
      switchLang = setLanguage;
      return <div data-lang={language}>{capturedNavTitle}</div>;
    }

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          <I18nProvider>
            <Probe />
          </I18nProvider>,
        ),
      );

      // Mặc định tiếng Việt: giữ nguyên tham chiếu state (O(1))
      expect(capturedLocalized).toBe(baseState);
      expect(capturedMonth1).toBe("T1");
      expect(capturedNavTitle).toBe("Bảng tổng hợp");

      // Chuyển sang tiếng Nhật
      await act(async () => switchLang("ja"));
      expect(window.localStorage.getItem("kkv:language")).toBe("ja");
      expect(capturedMonth1).toBe("1月度");
      expect(capturedNavTitle).toBe("改善集計表");

      const loc = capturedLocalized!;
      expect(loc).not.toBe(baseState);
      expect(loc.periods[0].label).toBe("1月度");
      expect(loc.monthlyColumns.find((c) => c.role === "plan")?.label).toBe("計画");
      expect(loc.monthlyColumns.find((c) => c.role === "actual")?.label).toBe("実績");
      expect(loc.fieldDefinitions.find((f) => f.id === firstMonthly.id)?.label).toBe(
        "カスタム月次指標",
      );

      // Ranh giới quan trọng: dữ liệu nghiệp vụ do người dùng nhập KHÔNG bị thay đổi
      const locProject = loc.projects.find((p) => p.id === firstProject.id)!;
      expect(locProject.name).toBe(firstProject.name);
      expect(locProject.targetName).toBe(firstProject.targetName);
      expect(locProject.owner).toBe(firstProject.owner);
      expect(locProject.description).toBe(firstProject.description);

      // Cache tính toán máy chủ phải vẫn đọc được từ bản chiếu tiếng Nhật
      const reader = new CalculationReader(loc);
      const calc = reader.calculate(
        firstProject.id,
        firstMonthly.id,
        baseState.selectedYear,
        1,
        firstCol.id,
      );
      expect(calc.value.kind === "scalar" ? calc.value.value : null).toBe(1234.5);
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("LocalizationConfigTab cho phép chỉnh bản dịch tiếng Nhật và lưu qua PUT /api/localization", async () => {
    const baseState = createSeedState();
    const fetchMock = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body));
        return {
          ok: true,
          status: 200,
          json: async () =>
            body.entries.map((e: Record<string, string>) => ({ ...e, language: "ja" })),
        };
      }
      return { ok: true, status: 200, json: async () => [] };
    });
    vi.stubGlobal("fetch", fetchMock);

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          <I18nProvider>
            <LocalizationConfigTab state={baseState} />
          </I18nProvider>,
        ),
      );

      // Tìm ô nhập của hàng đầu tiên trong bảng bản dịch
      const tableInputs = host.querySelectorAll<HTMLInputElement>("tbody input");
      expect(tableInputs.length).toBeGreaterThan(0);

      const nativeSetter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!;
      await act(async () => {
        nativeSetter.call(tableInputs[0], "テスト日本語ラベル");
        tableInputs[0].dispatchEvent(new Event("input", { bubbles: true }));
      });

      const saveBtn = [...host.querySelectorAll("button")].find((b) =>
        b.textContent?.includes("Lưu bản dịch (1)"),
      );
      expect(saveBtn).toBeTruthy();
      await act(async () => saveBtn!.click());

      const putCall = fetchMock.mock.calls.find(
        (call) => call[0] === "/api/localization" && call[1]?.method === "PUT",
      );
      expect(putCall).toBeTruthy();
      const payload = JSON.parse(String(putCall![1].body));
      expect(payload.language).toBe("ja");
      expect(payload.entries[0].value).toBe("テスト日本語ラベル");
      expect(showToast).toHaveBeenCalledWith("Đã lưu bản dịch tiếng Nhật.");
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("ExportSummaryDialog hiển thị đủ 3 chế độ ngôn ngữ Excel và truyền language đã chọn vào onConfirm", async () => {
    window.localStorage.setItem("kkv:language", "ja");
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [] });
    vi.stubGlobal("fetch", fetchMock);

    const onConfirm = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          <I18nProvider>
            <ExportSummaryDialog
              open
              year={2026}
              exportedCount={3}
              totalCount={3}
              isFiltered={false}
              exporting={false}
              onClose={vi.fn()}
              onConfirm={onConfirm}
            />
          </I18nProvider>,
        ),
      );

      // Khi app đang ở tiếng Nhật, radio "ja" phải được chọn sẵn
      const radios = [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
      const jaRadio = radios.find((r) => r.value === "ja");
      const viJaRadio = radios.find((r) => r.value === "vi-ja");
      expect(jaRadio?.checked).toBe(true);
      expect(viJaRadio).toBeTruthy();

      // Đổi sang Song ngữ Việt – Nhật (vi-ja) rồi xác nhận
      await act(async () => viJaRadio!.click());
      const confirmBtn = [...document.querySelectorAll("button")].find((b) =>
        b.textContent?.includes(".zip"),
      );
      expect(confirmBtn).toBeTruthy();
      await act(async () => confirmBtn!.click());

      expect(onConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          language: "vi-ja",
          mode: "zip",
          includeCharts: true,
          includeDocuments: true,
        }),
      );
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("chuyển sang tiếng Nhật dịch đầy đủ nút bấm, modal, form thông tin dự án, khoảng tháng và nhãn lỗi công thức", async () => {
    window.localStorage.setItem("kkv:language", "ja");
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [] });
    vi.stubGlobal("fetch", fetchMock);

    const baseState = createSeedState();
    const project = baseState.projects[0];
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          <I18nProvider>
            <DiscardChangesDialog open onContinue={vi.fn()} onDiscard={vi.fn()} />
            <TableWorkspace title="集計データ">
              <div />
            </TableWorkspace>
            <ProjectInformationForm state={baseState} project={project} readOnly />
          </I18nProvider>,
        ),
      );

      // Modal nút & tiêu đề tiếng Nhật
      expect(document.body.textContent).toContain("未保存の変更を破棄しますか？");
      expect(document.body.textContent).toContain("編集を続ける");
      expect(document.body.textContent).toContain("変更を破棄");

      // Section headers & nhãn thông tin dự án tiếng Nhật, giữ nguyên tên dự án người dùng nhập
      expect(host.textContent).toContain("分類・担当情報");
      expect(host.textContent).toContain("対象製品・設備");
      expect(host.textContent).toContain("改善内容");
      expect(host.textContent).toContain("プロジェクト名");
      expect(host.textContent).toContain(project.name);

      // Helpers domain + dynamic patterns
      expect(fieldScopeLabel("monthly")).toBe("月次データ");
      expect(inputModeLabel("formula")).toBe("数式で自動計算");
      expect(formulaErrorLabel("DivideByZero")).toBe("0で除算できません");
      expect(formatMonthRange([1, 2, 3])).toBe("1月度〜3月度");
      expect(formatMonthApplication([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).toBe("全月に適用");
      expect(periodLabel({ kind: "ytd" })).toBe("年初来累計（YTD）");
      expect(translateUi("Cấu hình hàng (5)")).toBe("行設定 (5)");
      expect(translateUi("Đã xóa (2)")).toBe("削除済み (2)");
      expect(translateUi("Lưu mẫu")).toBe("テンプレートを保存");
      expect(translateUi("Tạo chỉ tiêu riêng")).toBe("独自項目を作成");
      expect(translateUi("Sửa công thức mẫu")).toBe("テンプレート数式を編集");
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("ProjectTablePage giữ nguyên toàn bộ dữ liệu tháng (từ server calculation cache) khi chuyển VI ↔ JA", async () => {
    const seed = createSeedState();
    const project = seed.projects[0];
    const monthlyField = seed.fieldDefinitions.find((f) => f.scope === "monthly")!;
    const actualCol = seed.monthlyColumns.find((c) => c.role === "actual") ?? seed.monthlyColumns[0];

    // Giả lập đúng hành vi backend: view=table trả monthlyValues = [], toàn bộ số liệu tháng đến từ /api/calculations/batch
    const workspaceDoc = {
      scope: { year: seed.selectedYear, view: "table" },
      projects: seed.projects,
      availableYears: [seed.selectedYear],
      configuration: {
        version: "cfg-v1",
        projectCatalogItems: seed.projectCatalogItems,
        projectInformationFields: seed.projectInformationFields,
        monthlyColumns: seed.monthlyColumns,
        fieldDefinitions: seed.fieldDefinitions,
        projectFieldTemplates: seed.projectFieldTemplates,
        projectMonthlyLayouts: seed.projectMonthlyLayouts,
        projectFieldConfigs: seed.projectFieldConfigs,
        projectMonthlyFieldConfigs: seed.projectMonthlyFieldConfigs,
        summaryProjectColumns: seed.summaryProjectColumns,
        columnGroups: seed.columnGroups,
        monthlySummaryMetrics: seed.monthlySummaryMetrics,
        summaryColumns: seed.summaryColumns,
        summaryRows: seed.summaryRows,
        summaryFormulas: seed.summaryFormulas,
        chartDefinitions: seed.chartDefinitions,
      },
      data: {
        version: "data-v1",
        fieldValues: seed.fieldValues,
        monthlyValues: [],
        calendarValues: seed.calendarValues,
        projectFormulaOverrides: seed.projectFormulaOverrides,
        formulaOverrides: seed.formulaOverrides,
      },
    };

    const batchKey = calculationKey(project.id, monthlyField.id, seed.selectedYear, 1, actualCol.id);
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.startsWith("/api/localization")) {
        return { ok: true, status: 200, json: async () => [] };
      }
      if (url.startsWith("/api/workspaces?")) {
        return { ok: true, status: 200, json: async () => workspaceDoc };
      }
      if (url === "/api/calculations/batch") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            results: {
              [batchKey]: valueResult(scalar(98765), "Number"),
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    let setLang: (l: "vi" | "ja") => void = () => {};
    function Switcher() {
      const { setLanguage } = useI18n();
      setLang = setLanguage;
      return null;
    }

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          <MemoryRouter initialEntries={["/projects"]}>
            <I18nProvider>
              <Switcher />
              <KkvProvider>
                <WorkspaceBoundary>
                  <ProjectTablePage onOpenProject={vi.fn()} onManageProjects={vi.fn()} />
                </WorkspaceBoundary>
              </KkvProvider>
            </I18nProvider>
          </MemoryRouter>,
        ),
      );
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50));
      });

      // Ở chế độ VI: dữ liệu tháng 98.765 phải hiển thị
      expect(host.textContent).toContain("98.765");

      // Chuyển sang tiếng Nhật: tiêu đề thành 1月度 nhưng dữ liệu tháng 98.765 PHẢI CÒN NGUYÊN
      await act(async () => setLang("ja"));
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50));
      });
      expect(host.textContent).toContain("1月度");
      expect(host.textContent).toContain("98.765");

      // Chuyển ngược lại VI và kiểm tra vẫn còn nguyên dữ liệu tháng
      await act(async () => setLang("vi"));
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50));
      });
      expect(host.textContent).toContain("T1");
      expect(host.textContent).toContain("98.765");
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }

    // Khởi động mới trực tiếp ở chế độ tiếng Nhật (F5 khi đang ở 日本語): vẫn tải và hiển thị đầy đủ dữ liệu tháng
    window.localStorage.setItem("kkv:language", "ja");
    const hostJa = document.createElement("div");
    document.body.append(hostJa);
    const rootJa = createRoot(hostJa);
    try {
      await act(async () =>
        rootJa.render(
          <MemoryRouter initialEntries={["/projects"]}>
            <I18nProvider>
              <KkvProvider>
                <WorkspaceBoundary>
                  <ProjectTablePage onOpenProject={vi.fn()} onManageProjects={vi.fn()} />
                </WorkspaceBoundary>
              </KkvProvider>
            </I18nProvider>
          </MemoryRouter>,
        ),
      );
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50));
      });
      expect(hostJa.textContent).toContain("1月度");
      expect(hostJa.textContent).toContain("98.765");
    } finally {
      await act(async () => rootJa.unmount());
      hostJa.remove();
    }
  });

  it("buildChartData hiển thị nhãn trục tháng theo ngôn ngữ hiện tại (1月度 / T1)", () => {
    const baseState = createSeedState();
    const chartDef = baseState.chartDefinitions.find((c) => c.categoryAxis === "month");
    expect(chartDef).toBeTruthy();

    setCurrentLanguage("vi");
    const viData = buildChartData(baseState, chartDef!, baseState.projects);
    expect(viData.categories[0]?.label).toBe("T1");

    setCurrentLanguage("ja");
    const jaData = buildChartData(baseState, chartDef!, baseState.projects);
    expect(jaData.categories[0]?.label).toBe("1月度");
    setCurrentLanguage("vi");
  });
});
