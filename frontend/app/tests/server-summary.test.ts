import { afterEach, describe, expect, it, vi } from "vitest";
import { createSeedState } from "../../test-data/seed";
import { scalar, valueResult } from "../domain/calculation-result";
import { projectFieldsForSummaryColumn } from "../domain/metadata";
import { FormulaEngine } from "../formula/formula-engine";
import { attachServerCalculations, serverCalculationsFor } from "../services/calculation-cache";
import { calculationQueries, loadCalculations } from "../services/calculations-api";

afterEach(() => vi.unstubAllGlobals());

describe("kết quả tổng hợp backend", () => {
  it("tách cache theo tập dự án, kể cả bộ lọc rỗng và không lọc", () => {
    const state = createSeedState();
    const key = "summary-row-month|summary-row-total|savingUsd|2026|1|actual";
    attachServerCalculations(state, { [key]: valueResult(scalar(900)) });
    attachServerCalculations(state, { [key]: valueResult(scalar(123)) }, [
      "project-1",
      "project-2",
    ]);
    attachServerCalculations(state, { [key]: valueResult(scalar(0)) }, []);
    expect(serverCalculationsFor(state, ["project-2", "project-1"])?.[key].value).toEqual(
      scalar(123),
    );
    const run = (ids?: string[]) =>
      new FormulaEngine(state, { filteredProjectIds: ids }).calculateSummaryRowAtMonth(
        "project-1",
        "summary-row-total",
        "savingUsd",
        2026,
        1,
        "actual",
      );
    expect(run().value).toEqual(scalar(900));
    expect(run(["project-1", "project-2"]).value).toEqual(scalar(123));
    expect(run([]).value).toEqual(scalar(0));
    expect(serverCalculationsFor({ ...state })).toBeUndefined();
  });

  it("dùng kết quả backend ở cột tổng hợp và ô giao dòng/cột", () => {
    const state = createSeedState();
    const column = "summary-column|project-1|summary-column-year|savingUsd|2026|actual";
    const intersection =
      "summary-row-column|summary-row-total|summary-column-year|savingUsd|2026|actual";
    attachServerCalculations(
      state,
      { [column]: valueResult(scalar(777)), [intersection]: valueResult(scalar(999)) },
      ["project-1"],
    );
    const engine = new FormulaEngine(state, { filteredProjectIds: ["project-1"] });
    expect(
      engine.calculateSummaryColumn("project-1", "summary-column-year", "savingUsd", 2026, "actual")
        .value,
    ).toEqual(scalar(777));
    expect(
      engine.calculateSummaryRowAtSummaryColumn(
        "project-1",
        "summary-row-total",
        "savingUsd",
        2026,
        "summary-column-year",
        "actual",
      ).value,
    ).toEqual(scalar(999));
  });

  it("gửi đủ ô tổng hợp và giữ nguyên bộ lọc rỗng trong mọi batch", async () => {
    const state = createSeedState();
    const requests: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, options) => {
        requests.push(JSON.parse(options.body));
        return { ok: true, json: async () => ({ results: {} }) };
      }),
    );
    const signal = new AbortController().signal;
    await loadCalculations(state, "config-v1", "data-v1", signal, []);
    expect(requests.length).toBeGreaterThan(1);
    expect(
      requests.every(
        (request) =>
          request.configurationVersion === "config-v1" &&
          request.dataVersion === "data-v1" &&
          Array.isArray(request.filteredProjectIds) &&
          request.filteredProjectIds.length === 0,
      ),
    ).toBe(true);
    const kinds = new Set(calculationQueries(state).map((q) => q.kind));
    expect(kinds.has("summaryColumn")).toBe(true);
    expect(kinds.has("summaryRow")).toBe(true);
    expect(kinds.has("summaryIntersection")).toBe(true);
  });

  it("báo xung đột snapshot thay vì nhận kết quả của phiên bản khác", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, json: async () => ({ detail: "Dữ liệu đã thay đổi" }) })),
    );
    await expect(
      loadCalculations(createSeedState(), "old", "old", new AbortController().signal),
    ).rejects.toThrow("Dữ liệu đã thay đổi");
  });

  it("giữ nhiều field trong một cột chỉ tiêu dự án", () => {
    const state = createSeedState();
    const source = state.fieldDefinitions.find((field) => field.scope === "project")!;
    const projectId = state.projects[0].id;
    const columnId = state.summaryProjectColumns[0].id;
    for (const id of ["private-a", "private-b"]) {
      state.fieldDefinitions.push({ ...source, id, ownerType: "project", ownerId: projectId });
      state.projectFieldConfigs.push({
        projectId,
        fieldId: id,
        visible: true,
        summaryProjectColumnId: columnId,
      });
    }
    expect(
      projectFieldsForSummaryColumn(state, projectId, columnId).map((field) => field.id),
    ).toEqual(expect.arrayContaining(["private-a", "private-b"]));
  });
});
