// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it, vi } from "vitest";
import {
  KkvProvider,
  WorkspaceBoundary,
  useKkv,
  usePageState,
  useWorkspaceUI,
} from "../context/kkv-context";
import { createInitialState } from "../domain/initial-state";
import { configurationData } from "../services/configuration-api";
import { projectData } from "../services/project-data-api";
import { workspaceApi } from "../services/workspace-api";
vi.mock("../services/workspace-api", async (original) => ({
  ...(await original<typeof import("../services/workspace-api")>()),
  workspaceApi: { load: vi.fn(), save: vi.fn() },
}));
vi.mock("../services/calculations-api", async (original) => ({
  ...(await original<typeof import("../services/calculations-api")>()),
  loadCalculations: vi.fn().mockResolvedValue({}),
}));

it("sidebar navigation retains UI selections, scopes requests and keeps failed drafts", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers();
  const year = new Date().getFullYear();
  vi.mocked(workspaceApi.load).mockImplementation(async (scope) => {
    const s = createInitialState(scope.year);
    s.calendarValues = [{ fieldId: "days", year: scope.year, month: 1, value: 20 }];
    return {
      scope,
      projects: [],
      availableYears: [year],
      configuration: { ...configurationData(s), version: "c1" },
      data: { ...projectData(s), version: "d1" },
    };
  });
  vi.mocked(workspaceApi.save).mockRejectedValue(new Error("offline"));
  let context!: ReturnType<typeof useKkv>;
  let ui!: ReturnType<typeof useWorkspaceUI>;
  let select!: (value: number) => void;
  function Page() {
    context = useKkv();
    ui = useWorkspaceUI();
    const [tab, setTab] = usePageState("structure:tab", 0);
    select = setTab;
    return <span data-tab={tab}>{context.state.calendarValues[0]?.value as number}</span>;
  }
  const router = createMemoryRouter(
    [
      {
        path: "*",
        element: (
          <KkvProvider>
            <WorkspaceBoundary>
              <Page />
            </WorkspaceBoundary>
          </KkvProvider>
        ),
      },
    ],
    { initialEntries: ["/structure"] },
  );
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<RouterProvider router={router} />));
    await act(async () => {
      select(3);
      context.updateState((s) => ({
        ...s,
        calendarValues: [{ ...s.calendarValues[0], value: 25 }],
      }));
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(host.textContent).toContain("offline");
    await act(async () => {
      await router.navigate("/charts");
    });
    expect(vi.mocked(workspaceApi.load).mock.calls.at(-1)?.[0].view).toBe("charts");
    await act(async () => {
      await router.navigate("/structure");
    });
    expect(host.querySelector("[data-tab]")?.getAttribute("data-tab")).toBe("3");
    expect(context.state.calendarValues[0].value).toBe(25);
    await act(async () => ui.selectYear(year + 1));
    expect(vi.mocked(workspaceApi.load).mock.calls.at(-1)?.[0].year).toBe(year + 1);
    expect(host.querySelector("[data-tab]")?.getAttribute("data-tab")).toBe("0");
  } finally {
    await act(async () => root.unmount());
    router.dispose();
    host.remove();
    vi.clearAllTimers();
    vi.useRealTimers();
  }
});
