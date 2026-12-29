import { describe, expect, it } from "vitest";
import { createSeedState } from "../../test-data/seed";
import { effectiveProjectSummaryColumn, projectFieldsForProject } from "../domain/metadata";
import { PROJECT_FIELD_BLUEPRINTS } from "../../test-data/project-field-blueprints";

describe("dữ liệu mẫu theo schema kế thừa", () => {
  it("chỉ có bốn dự án minh họa rõ ba kiểu cấu hình", () => {
    const state = createSeedState();
    expect(state.projects).toHaveLength(4);
    expect(state.projects.filter((project) => project.templateId === "quality")).toHaveLength(2);
    expect(state.projects.filter((project) => project.templateId === "cycle")).toHaveLength(1);
    expect(state.projects.filter((project) => !project.templateId)).toHaveLength(1);
  });

  it("chỉ lưu một bộ định nghĩa thông tin dự án dùng chung", () => {
    const state = createSeedState();
    const projectFields = state.fieldDefinitions.filter(
      (field) => field.scope === "project" && field.ownerType === "library",
    );

    expect(projectFields.map((field) => field.id)).toEqual(
      PROJECT_FIELD_BLUEPRINTS.map((field) => field.id),
    );
    expect(projectFields.every((field) => field.ownerType === "library")).toBe(true);
  });

  it("cấu hình dự án chỉ chứa phần khác với mẫu", () => {
    const state = createSeedState();

    expect(state.projectFieldConfigs.every((config) => Object.keys(config).length > 2)).toBe(true);
    expect(state.projectMonthlyFieldConfigs.every((config) => Object.keys(config).length > 2)).toBe(
      true,
    );
  });

  it("dự án tự cấu hình chỉ nhìn thấy các trường riêng của chính nó", () => {
    const state = createSeedState();
    const project = state.projects.find((item) => item.id === "project-4")!;
    const fields = projectFieldsForProject(state, project.id);

    expect(fields.map((field) => field.label)).toEqual([
      "Mức tiêu thụ hiện tại",
      "Mức tiêu thụ mục tiêu",
      "Đơn giá điện",
    ]);
  });

  it("cột tổng hợp là vị trí hiển thị riêng, không phải bản sao field", () => {
    const state = createSeedState();
    const project = state.projects[0];
    const mapped = projectFieldsForProject(state, project.id)
      .map((field) => effectiveProjectSummaryColumn(state, project.id, field.id))
      .filter(Boolean);

    expect(state.summaryProjectColumns.length).toBe(PROJECT_FIELD_BLUEPRINTS.length);
    expect(mapped.length).toBeGreaterThan(0);
  });

  it("seed không lưu mô tả kỹ thuật kiểu Excel dòng", () => {
    const state = createSeedState();
    expect(JSON.stringify(state)).not.toContain("Excel dòng");
  });
});
