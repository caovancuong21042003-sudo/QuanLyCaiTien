// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSeedState } from "../../test-data/seed";
import type { KkvState, Project, ProjectFieldDefinition } from "../domain/types";
import { ProjectManagementPage } from "../pages/ProjectManagementPage";
import { ProjectTablePage } from "../pages/ProjectTablePage";
import { CreateProjectDialog } from "../components/projects/CreateProjectDialog";
import { MonthlyFieldManagerDialog } from "../components/projects/MonthlyFieldManagerDialog";

let mockState: KkvState;
const deleteProjectMock = vi.fn().mockResolvedValue(undefined);
const reloadProjectsMock = vi.fn().mockResolvedValue(undefined);
const createProjectMock = vi.fn();
const showToastMock = vi.fn();
const useCalculationScopeMock = vi.fn();

vi.mock("../context/toast-context", () => ({ useToast: () => ({ showToast: showToastMock }) }));
vi.mock("../components/rich-text/RichTextEditor", () => ({
  RichTextEditor: ({ value, onChange }: { value: unknown; onChange: (next: unknown) => void }) => (
    <textarea
      aria-label="Nội dung cải tiến"
      defaultValue={typeof value === "string" ? value : ""}
      onChange={(event) => onChange({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: event.target.value }] }] })}
    />
  ),
}));
vi.mock("../context/kkv-context", () => ({
  useKkv() {
    const [state, setState] = useState(mockState);
    return {
      state,
      updateState: (updater: (current: KkvState) => KkvState) => setState(updater),
      deleteProject: deleteProjectMock,
      reloadProjects: reloadProjectsMock,
      createProject: createProjectMock,
    };
  },
  usePageState<T>(_key: string, initial: T) {
    return useState<T>(initial);
  },
  useCalculationScope: (...args: unknown[]) => useCalculationScopeMock(...args),
}));

describe("Quản lý dự án, Tạo dự án, Bảng tổng hợp và Quản lý hàng tháng", () => {
  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    deleteProjectMock.mockClear();
    reloadProjectsMock.mockClear();
    createProjectMock.mockClear();
    showToastMock.mockClear();
    useCalculationScopeMock.mockClear();
  });

  it("ProjectManagementPage lọc dự án, mở dự án bằng bàn phím và xác nhận xóa mềm", async () => {
    mockState = createSeedState();
    const firstProject = mockState.projects[0];
    const onOpenProject = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => root.render(<ProjectManagementPage onOpenProject={onOpenProject} />));
      expect(host.textContent).toContain(`${mockState.projects.length} dự án`);
      expect(host.textContent).toContain(firstProject.name);

      // Mở dự án bằng phím Enter trên hàng bảng
      const firstRow = host.querySelector<HTMLTableRowElement>("tbody tr")!;
      await act(async () => {
        firstRow.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      });
      expect(onOpenProject).toHaveBeenCalledWith(firstProject.id);

      // Lọc theo từ khóa không tồn tại -> hiện trạng thái rỗng + nút Xóa bộ lọc
      const searchInput = host.querySelector<HTMLInputElement>(
        'input[placeholder*="Tên dự án"]',
      )!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          searchInput,
          "khong-ton-tai-xyz",
        );
        searchInput.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(host.textContent).toContain("Không tìm thấy dự án phù hợp");
      const resetButton = [...host.querySelectorAll("button")].find(
        (button) => button.textContent === "Xóa bộ lọc",
      )!;
      await act(async () => resetButton.click());
      expect(host.textContent).toContain(firstProject.name);

      // Xóa mềm dự án -> mở dialog xác nhận rồi gọi deleteProject
      const deleteButton = host.querySelector<HTMLButtonElement>(
        `button[aria-label="Xóa dự án ${firstProject.name}"]`,
      )!;
      await act(async () => deleteButton.click());
      const dialog = document.querySelector('[role="dialog"]')!;
      expect(dialog.textContent).toContain("Xóa dự án?");
      expect(dialog.textContent).toContain(firstProject.name);
      const confirmDelete = [...dialog.querySelectorAll("button")].find(
        (button) => button.textContent === "Xóa dự án",
      )!;
      await act(async () => confirmDelete.click());
      expect(deleteProjectMock).toHaveBeenCalledWith(firstProject.id);
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("CreateProjectDialog kiểm tra trường bắt buộc, chọn mẫu và gửi đúng payload tạo dự án", async () => {
    mockState = createSeedState();
    const createdProject: Project = {
      ...mockState.projects[0],
      id: "created-proj-1",
      name: "Dự án giảm điện năng",
    };
    createProjectMock.mockResolvedValueOnce(createdProject);
    const onCreated = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(<CreateProjectDialog onClose={vi.fn()} onCreated={onCreated} />),
      );
      const dialog = document.querySelector('[role="dialog"]')!;
      // Khối chọn mẫu nằm trên đầu hộp thoại trước phần phân loại thông tin dự án
      expect(dialog.textContent!.indexOf("Chọn mẫu cấu hình bảng 12 tháng")).toBeLessThan(
        dialog.textContent!.indexOf("Phân loại và phụ trách"),
      );
      const submit = () =>
        [...dialog.querySelectorAll<HTMLButtonElement>("button")]
          .find((button) => button.textContent?.includes("Tạo dự án"))!
          .click();

      // 1. Chưa nhập tên dự án -> báo lỗi validation
      await act(async () => submit());
      expect(dialog.textContent).toContain("không được để trống");
      expect(createProjectMock).not.toHaveBeenCalled();

      // 2. Nhập tên dự án nhưng chưa chọn mẫu -> báo yêu cầu chọn mẫu
      const nameInput = dialog.querySelector<HTMLInputElement>("input[required]")!;
      await act(async () => {
        nameInput.focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          nameInput,
          "  Dự án giảm điện năng  ",
        );
        nameInput.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => {
        nameInput.blur();
      });
      await act(async () => submit());
      expect(dialog.textContent).toContain("Hãy chọn mẫu cấu hình cho bảng dữ liệu 12 tháng.");

      // 3. Đổi tên mẫu mặc định phải hiển thị đúng tên mới (không bị đè bởi nhãn fix cứng)
      expect(dialog.textContent).toContain(mockState.projectFieldTemplates[0].label);

      // 4. Chọn mẫu đầu tiên -> hiển thị phần Xem trước và cho phép tạo
      const firstRadio = dialog.querySelector<HTMLInputElement>('input[type="radio"]')!;
      await act(async () => firstRadio.click());
      expect(firstRadio.checked).toBe(true);
      expect(dialog.textContent).not.toContain("Xem trước ·");
      await act(async () => submit());

      expect(createProjectMock).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Dự án giảm điện năng",
          year: mockState.selectedYear,
          templateId: mockState.projectFieldTemplates[0].id,
        }),
      );
      expect(onCreated).toHaveBeenCalledWith(createdProject);
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("CreateProjectDialog hiển thị đúng tên mẫu sau khi admin đổi tên mẫu mặc định quality", async () => {
    const seed = createSeedState();
    seed.projectFieldTemplates = seed.projectFieldTemplates.map((t) =>
      t.id === "quality" ? { ...t, label: "Giảm lỗi nhà máy 2026" } : t,
    );
    mockState = seed;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(<CreateProjectDialog onClose={vi.fn()} onCreated={vi.fn()} />),
      );
      const dialog = document.querySelector('[role="dialog"]')!;
      expect(dialog.textContent).toContain("Giảm lỗi nhà máy 2026");
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("ProjectTablePage và ProjectManagementPage tôn trọng cấu hình ẩn trường thông tin dự án", async () => {
    const seed = createSeedState();
    seed.projectInformationFields = seed.projectInformationFields.map((field) =>
      field.id === "description" || field.id === "owner" ? { ...field, visible: false } : field,
    );
    mockState = seed;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(<ProjectTablePage onOpenProject={vi.fn()} onManageProjects={vi.fn()} />),
      );
      const tableHeaders = [...host.querySelectorAll("thead th")].map((th) => th.textContent);
      expect(tableHeaders.some((text) => text?.includes("Nội dung cải tiến"))).toBe(false);

      await act(async () => root.render(<ProjectManagementPage onOpenProject={vi.fn()} />));
      const mgmtHeaders = [...host.querySelectorAll("thead th")].map((th) => th.textContent);
      expect(mgmtHeaders.some((text) => text?.includes("Người phụ trách"))).toBe(false);
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("ProjectTablePage hiển thị dự án, dòng tổng hợp chân bảng, và trạng thái năm trống", async () => {
    mockState = createSeedState();
    const onOpenProject = vi.fn();
    const onManageProjects = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          <ProjectTablePage
            onOpenProject={onOpenProject}
            onManageProjects={onManageProjects}
          />,
        ),
      );
      expect(host.textContent).toContain("Bảng tổng hợp KKV");
      expect(host.textContent).toContain("Xuất Excel");
      expect(host.textContent).toContain(mockState.projects[0].name);
      expect(host.textContent).toContain("Tổng cộng");
      expect(host.textContent).toContain("Lũy kế");
      expect(useCalculationScopeMock).toHaveBeenCalledWith(
        mockState.projects.map((project) => project.id),
      );

      // Bấm nút Xuất Excel mở hộp thoại chọn định dạng (.zip / .xlsx) & tùy chọn
      const exportButton = [...host.querySelectorAll("button")].find((button) =>
        button.textContent?.includes("Xuất Excel"),
      )!;
      await act(async () => exportButton.click());
      expect(document.body.textContent).toContain(`Xuất báo cáo Excel tổng hợp KKV ${mockState.selectedYear}`);
      expect(document.body.textContent).toContain("Gói báo cáo đầy đủ (.zip)");
      expect(document.body.textContent).toContain("Chỉ 1 tệp Excel duy nhất (.xlsx)");
      const cancelExportBtn = [...document.body.querySelectorAll("button")].find(
        (button) => button.textContent === "Hủy",
      )!;
      await act(async () => cancelExportBtn.click());

      // Bấm tên dự án mở chi tiết
      const openButton = [...host.querySelectorAll("button")].find(
        (button) => button.textContent === mockState.projects[0].name,
      )!;
      await act(async () => openButton.click());
      expect(onOpenProject).toHaveBeenCalledWith(mockState.projects[0].id);

      // Trường hợp năm chưa có dự án
      await act(async () => root.unmount());
      mockState = { ...createSeedState(), projects: [] };
      const root2 = createRoot(host);
      try {
        await act(async () =>
          root2.render(
            <ProjectTablePage
              onOpenProject={onOpenProject}
              onManageProjects={onManageProjects}
            />,
          ),
        );
        expect(host.textContent).toContain(`Năm ${mockState.selectedYear} chưa có dự án`);
      } finally {
        await act(async () => root2.unmount());
      }
    } finally {
      host.remove();
    }
  });

  it(
    "MonthlyFieldManagerDialog chặn xóa hàng đang bị công thức phụ thuộc và cho phép xóa mềm rồi khôi phục hàng độc lập",
    { timeout: 15_000 },
    async () => {
      const seed = createSeedState();
      const project = seed.projects[0];
      const independentField: ProjectFieldDefinition = {
        id: "private-monthly-free",
        code: "privateMonthlyFree",
        label: "Hàng riêng độc lập",
        scope: "monthly",
        ownerType: "project",
        ownerId: project.id,
        columnType: "standalone",
        semanticType: "Number",
        displayMode: "number",
        inputMode: "manual",
        rowIndex: 9,
        sortOrder: 90,
      };
      const referencedField: ProjectFieldDefinition = {
        ...independentField,
        id: "private-monthly-used",
        code: "privateMonthlyUsed",
        label: "Hàng riêng đang bị tham chiếu",
        rowIndex: 10,
        sortOrder: 100,
      };
      const consumerField: ProjectFieldDefinition = {
        ...independentField,
        id: "private-monthly-consumer",
        code: "privateMonthlyConsumer",
        label: "Hàng phụ thuộc",
        inputMode: "formula",
        rowIndex: 11,
        sortOrder: 110,
        formula: {
          id: "f-consumer",
          ast: { kind: "fieldReference", fieldId: referencedField.id },
          internalExpression: `[ref:${referencedField.id}]`,
          businessExpression: "[Hàng riêng đang bị tham chiếu]",
        },
      };
      const initial: KkvState = {
        ...seed,
        fieldDefinitions: [
          ...seed.fieldDefinitions,
          independentField,
          referencedField,
          consumerField,
        ],
      };
      let latest = initial;

      function Probe() {
        const [state, setState] = useState(initial);
        latest = state;
        return (
          <MonthlyFieldManagerDialog
            open
            state={state}
            projectId={project.id}
            initialFieldId={referencedField.id}
            updateState={setState}
            onClose={vi.fn()}
            onConfigureFormula={vi.fn()}
          />
        );
      }

      const host = document.createElement("div");
      document.body.append(host);
      const root = createRoot(host);
      try {
        await act(async () => root.render(<Probe />));

        // 1. Thử xóa hàng đang bị công thức khác phụ thuộc -> nút xác nhận bị khóa
        const deleteBtn = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
          (button) => button.textContent === "Xóa hàng riêng",
        )!;
        await act(async () => deleteBtn.click());
        expect(document.body.textContent).toContain("Hàng phụ thuộc");
        const confirmDeleteBtn = [
          ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
        ].find((button) => button.textContent === "Chuyển vào Đã xóa");
        expect(confirmDeleteBtn?.disabled).toBe(true);

        // Đóng dialog xóa
        const cancelBtn = [
          ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
        ]
          .reverse()
          .find((button) => button.textContent === "Hủy")!;
        await act(async () => cancelBtn.click());

        // 2. Chọn hàng độc lập -> sửa số chữ số thập phân -> xóa mềm -> khôi phục từ tab Đã xóa
        const freeItem = [
          ...document.querySelectorAll<HTMLElement>('[role="dialog"] [role="button"]'),
        ].find((el) => el.textContent?.includes("Hàng riêng độc lập"))!;
        await act(async () => freeItem.click());
        const precisionInput = document.querySelector<HTMLInputElement>(
          '[role="dialog"] input[type="number"]',
        )!;
        expect(precisionInput).not.toBeNull();
        await act(async () => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
            precisionInput,
            "4",
          );
          precisionInput.dispatchEvent(new Event("input", { bubbles: true }));
        });
        expect(
          latest.fieldDefinitions.find((f) => f.id === independentField.id)?.displayPrecision,
        ).toBe(4);
        const deleteFreeBtn = [
          ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
        ].find((button) => button.textContent === "Xóa hàng riêng")!;
        await act(async () => deleteFreeBtn.click());
        const confirmFreeBtn = [
          ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
        ].find((button) => button.textContent === "Chuyển vào Đã xóa")!;
        expect(confirmFreeBtn.disabled).toBe(false);
        await act(async () => confirmFreeBtn.click());
        expect(
          latest.fieldDefinitions.find((f) => f.id === independentField.id)?.deletedAt,
        ).toBeTruthy();

        // Sang tab Đã xóa và khôi phục
        const deletedTab = [
          ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] [role="tab"]'),
        ].find((tab) => tab.textContent?.startsWith("Đã xóa"))!;
        await act(async () => deletedTab.click());
        const restoreBtn = [
          ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
        ].find((button) => button.textContent === "Khôi phục")!;
        await act(async () => restoreBtn.click());
        expect(
          latest.fieldDefinitions.find((f) => f.id === independentField.id)?.deletedAt,
        ).toBeUndefined();
      } finally {
        await act(async () => root.unmount());
        host.remove();
      }
    },
  );
});
