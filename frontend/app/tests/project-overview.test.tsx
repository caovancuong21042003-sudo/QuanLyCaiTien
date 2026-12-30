// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { createSeedState } from "../../test-data/seed";
import type { KkvState } from "../domain/types";
import { ProjectDetailPage, type ProjectDetailSection } from "../pages/ProjectDetailPage";
import { projectDocumentsApi } from "../services/project-documents-api";

let initialState: KkvState;

vi.mock("../context/toast-context", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("../context/kkv-context", () => ({
  useKkv() {
    const [state, setState] = useState(initialState);
    return {
      state,
      saving: false,
      dirty: false,
      syncError: undefined,
      updateState: (update: (current: KkvState) => KkvState) => setState(update),
      saveProject: async () => undefined,
      saveChanges: async () => undefined,
    };
  },
}));

async function mountOverview(initialSection: ProjectDetailSection = "overview") {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.spyOn(projectDocumentsApi, "list").mockResolvedValue([]);
  initialState = createSeedState();
  const project = initialState.projects[0];

  function Harness() {
    const [section, setSection] = useState<ProjectDetailSection>(initialSection);
    return (
      <ProjectDetailPage
        projectId={project.id}
        section={section}
        onBack={() => undefined}
        onSelectProject={() => undefined}
        onSectionChange={setSection}
      />
    );
  }

  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<Harness />));
  return {
    project,
    host,
    cleanup: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

describe("ProjectOverviewSection (Phương án A)", () => {
  it("hiển thị Tổng quan gồm thông tin, KPI, chỉ tiêu dự án, bảng 12 tháng và tài liệu trên 1 trang", async () => {
    const { project, host, cleanup } = await mountOverview("overview");
    try {
      const tabs = [...host.querySelectorAll('[role="tab"]')];
      const overviewTab = tabs.find((el) => el.textContent === "Tổng quan");
      expect(overviewTab?.getAttribute("aria-selected")).toBe("true");
      expect(tabs.some((el) => el.textContent === "Thông tin dự án")).toBe(true);
      expect(tabs.some((el) => el.textContent === "Dữ liệu 12 tháng")).toBe(true);
      expect(tabs.some((el) => el.textContent === "Tài liệu")).toBe(true);

      const text = host.textContent ?? "";
      expect(text).toContain(project.name);
      expect(text).toContain("Tỷ lệ đạt kế hoạch");
      expect(text).toContain("Chỉ tiêu dự án");
      expect(text).toContain("T1");
      expect(text).toContain("T12");
      expect(text).toContain("Tài liệu đính kèm (0)");
    } finally {
      await cleanup();
    }
  });

  it("chuyển nhanh sang tab Dữ liệu 12 tháng ở chế độ chỉnh sửa khi bấm Sửa dữ liệu 12 tháng", async () => {
    const { host, cleanup } = await mountOverview("overview");
    try {
      const editMonthlyBtn = [...host.querySelectorAll("button")].find(
        (b) => b.textContent === "Sửa dữ liệu 12 tháng",
      );
      expect(editMonthlyBtn).toBeTruthy();
      await act(async () => editMonthlyBtn!.click());

      const monthlyTab = [...host.querySelectorAll('[role="tab"]')].find(
        (el) => el.textContent === "Dữ liệu 12 tháng",
      );
      expect(monthlyTab?.getAttribute("aria-selected")).toBe("true");
      expect(
        [...host.querySelectorAll("button")].some((b) => b.textContent === "Xong"),
      ).toBe(true);
    } finally {
      await cleanup();
    }
  });

  it("chuyển nhanh sang tab Thông tin dự án ở chế độ chỉnh sửa khi bấm Sửa thông tin", async () => {
    const { host, cleanup } = await mountOverview("overview");
    try {
      const editInfoBtn = [...host.querySelectorAll("button")].find(
        (b) => b.textContent === "Sửa thông tin",
      );
      expect(editInfoBtn).toBeTruthy();
      await act(async () => editInfoBtn!.click());

      const infoTab = [...host.querySelectorAll('[role="tab"]')].find(
        (el) => el.textContent === "Thông tin dự án",
      );
      expect(infoTab?.getAttribute("aria-selected")).toBe("true");
      expect(
        [...host.querySelectorAll("button")].some((b) => b.textContent === "Xong"),
      ).toBe(true);
    } finally {
      await cleanup();
    }
  });

  it("chuyển nhanh sang tab Tài liệu khi bấm Quản lý tài liệu", async () => {
    const { host, cleanup } = await mountOverview("overview");
    try {
      const docsBtn = [...host.querySelectorAll("button")].find(
        (b) => b.textContent === "Quản lý tài liệu",
      );
      expect(docsBtn).toBeTruthy();
      await act(async () => docsBtn!.click());

      const docsTab = [...host.querySelectorAll('[role="tab"]')].find(
        (el) => el.textContent === "Tài liệu",
      );
      expect(docsTab?.getAttribute("aria-selected")).toBe("true");
    } finally {
      await cleanup();
    }
  });
});
