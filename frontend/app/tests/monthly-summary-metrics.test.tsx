// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { createSeedState } from "../../test-data/seed";
import { MonthlySummaryMetricsTab } from "../components/project-field-config/MonthlySummaryMetricsTab";
import { SummaryConfigTab } from "../components/summary-config/SummaryConfigTab";
import { createChartDefinition } from "../domain/chart-definition";

it("shows server counts and keeps a retired metric's saved formula available", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const state = createSeedState();
  const saved = state.summaryFormulas.find(
    (formula) => formula.targetKind === "column" && formula.metricId === "savingUsd",
  )!;
  const column = state.summaryColumns.find((item) => item.id === saved.summaryId)!;
  state.summaryColumns = [column];
  state.summaryFormulas = [saved];
  const retired = state.monthlySummaryMetrics.find((metric) => metric.id === saved.metricId)!;
  retired.enabled = false;
  const untouched = {
    ...retired,
    id: "retired-unused",
    code: "unused",
    label: "Chỉ tiêu đã ngừng và chưa có công thức",
  };
  state.monthlySummaryMetrics.push(untouched);
  const projectCounts = { [retired.id]: 73 };
  const updateState = vi.fn();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () =>
      root.render(
        <MonthlySummaryMetricsTab
          state={state}
          projectCounts={projectCounts}
          updateState={updateState}
        />,
      ),
    );
    expect(host.textContent).toContain("73 dự án đang ánh xạ");
    expect(host.textContent).toContain("Cho phép chọn mới");

    await act(async () =>
      root.render(
        <SummaryConfigTab state={state} projectCounts={projectCounts} updateState={updateState} />,
      ),
    );
    const savedRow = [...host.querySelectorAll("tr")].find((row) =>
      row.textContent?.includes("73 dự án đã ánh xạ"),
    )!;
    expect(savedRow.textContent).toContain("Ngừng chọn mới");
    const savedCell = [...savedRow.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Đã cấu hình"),
    );
    expect(savedCell?.disabled).toBe(false);
    expect(savedRow.querySelector("button:disabled")?.textContent).toBe("Ngừng chọn mới");
    expect(host.textContent).not.toContain(untouched.label);
    expect(createChartDefinition(state, "summary").series[0].metricId).not.toBe(retired.id);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
