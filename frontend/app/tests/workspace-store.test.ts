import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WorkspaceStore } from "../services/workspace-store";
import {
  workspaceApi,
  type WorkspaceDocument,
  type WorkspaceScope,
} from "../services/workspace-api";
import { createInitialState } from "../domain/initial-state";
import { configurationData } from "../services/configuration-api";
import { projectData } from "../services/project-data-api";
import { applyChanges, workspaceChanges } from "../services/workspace-changes";
import { loadCalculations } from "../services/calculations-api";
import { createSeedState } from "../../test-data/seed";

vi.mock("../services/workspace-api", async (original) => ({
  ...(await original<typeof import("../services/workspace-api")>()),
  workspaceApi: { load: vi.fn(), save: vi.fn(), convert: vi.fn(), previews: vi.fn() },
}));
vi.mock("../services/calculations-api", async (original) => ({
  ...(await original<typeof import("../services/calculations-api")>()),
  loadCalculations: vi.fn().mockResolvedValue({}),
}));
const scope: WorkspaceScope = { year: 2026, view: "structure" };
function document(s = scope): WorkspaceDocument {
  const state = createInitialState(s.year);
  state.calendarValues = [{ fieldId: "calendar", year: s.year, month: 1, value: 20 }];
  return {
    scope: s,
    projects: [],
    availableYears: [2026],
    configuration: { ...configurationData(state), version: "c1" },
    data: { ...projectData(state), version: "d1" },
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
let store: WorkspaceStore;
let server: WorkspaceDocument;
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  store = new WorkspaceStore();
  server = document();
  vi.mocked(workspaceApi.load).mockImplementation(async (s) => ({
    ...structuredClone(server),
    scope: s,
  }));
  vi.mocked(workspaceApi.save).mockImplementation(async (s, changes) => {
    const base = {
      ...createInitialState(s.year),
      ...server.configuration,
      ...server.data,
      projects: server.projects,
    };
    const saved = applyChanges(base, changes);
    server = {
      ...server,
      scope: s,
      projects: saved.projects,
      configuration: { ...configurationData(saved), version: "c2" },
      data: { ...projectData(saved), version: "d2" },
    };
    return structuredClone(server);
  });
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});
const edit = (value: number) =>
  store.update(scope, (state) => ({
    ...state,
    calendarValues: [{ ...state.calendarValues[0], value }],
  }));

it("deduplicates reads and only requests the active scope", async () => {
  await Promise.all([store.ensure(scope), store.ensure(scope)]);
  await store.ensure(scope);
  expect(workspaceApi.load).toHaveBeenCalledExactlyOnceWith(scope, expect.any(AbortSignal));
  expect(loadCalculations).not.toHaveBeenCalled();
  expect(store.getSnapshot(scope).state.monthlyValues).toEqual([]);
});
it("patches changed entities and sends config plus inputs atomically", async () => {
  await store.ensure(scope);
  edit(21);
  store.update(scope, (s) => ({
    ...s,
    monthlyColumns: [{ id: "actual", code: "actual", label: "Actual", sortOrder: 1 }],
  }));
  await store.flush(scope);
  const changes = vi.mocked(workspaceApi.save).mock.calls[0][1];
  expect(changes.map((c) => c.collection).sort()).toEqual(["calendarValues", "monthlyColumns"]);
  expect(changes.find((c) => c.collection === "calendarValues")?.before).toMatchObject({
    value: 20,
  });
  expect(store.getSnapshot(scope).dirty).toBe(false);
});
it("rebases typing during a slow save onto the acknowledged response", async () => {
  await store.ensure(scope);
  edit(21);
  const pending = deferred<WorkspaceDocument>();
  vi.mocked(workspaceApi.save).mockImplementationOnce(() => pending.promise);
  const saving = store.flush(scope);
  await Promise.resolve();
  await Promise.resolve();
  edit(22);
  const acknowledged = document();
  acknowledged.data.calendarValues[0].value = 21;
  pending.resolve(acknowledged);
  await saving;
  expect(workspaceApi.save).toHaveBeenCalledTimes(2);
  expect(vi.mocked(workspaceApi.save).mock.calls[1][1][0]).toMatchObject({
    before: { value: 21 },
    value: { value: 22 },
  });
  expect(store.getSnapshot(scope).state.calendarValues[0].value).toBe(22);
  expect(store.getSnapshot(scope).dirty).toBe(false);
});
it("does not overwrite an edit with a late reload", async () => {
  await store.ensure(scope);
  const pending = deferred<WorkspaceDocument>();
  vi.mocked(workspaceApi.load).mockReturnValueOnce(pending.promise);
  const reload = store.ensure(scope, true);
  edit(30);
  pending.resolve(document());
  await reload;
  expect(store.getSnapshot(scope).state.calendarValues[0].value).toBe(30);
  expect(store.getSnapshot(scope).dirty).toBe(true);
});
it("retains drafts across page changes and offline failures, then retries", async () => {
  await store.ensure(scope);
  edit(31);
  vi.mocked(workspaceApi.save).mockRejectedValueOnce(new Error("offline"));
  await expect(store.flush(scope)).rejects.toThrow("offline");
  await store.ensure({ year: 2026, view: "charts" });
  await store.ensure(scope, true);
  expect(store.getSnapshot(scope)).toMatchObject({ dirty: true, error: "offline" });
  expect(store.getSnapshot(scope).state.calendarValues[0].value).toBe(31);
  await store.retry(scope);
  expect(store.getSnapshot(scope)).toMatchObject({ dirty: false, error: "" });
});
it("a conflict preserves the draft until the user explicitly discards it", async () => {
  await store.ensure(scope);
  edit(35);
  vi.mocked(workspaceApi.save).mockRejectedValueOnce(new Error("conflict"));
  await expect(store.flush(scope)).rejects.toThrow();
  server.data.calendarValues[0].value = 40;
  store.revalidateActive();
  expect(store.getSnapshot(scope).state.calendarValues[0].value).toBe(35);
  await store.discard(scope);
  expect(store.getSnapshot(scope).state.calendarValues[0].value).toBe(40);
});
it("invalidates related caches after save and reloads active pages", async () => {
  const other: WorkspaceScope = { year: 2026, view: "charts" };
  await store.ensure(scope);
  await store.ensure(other);
  const unsubscribe = store.subscribe(other, () => {});
  edit(45);
  await store.flush(scope);
  await Promise.resolve();
  expect(vi.mocked(workspaceApi.load).mock.calls.filter(([s]) => s.view === "charts")).toHaveLength(
    2,
  );
  unsubscribe();
});
it("revalidates after cache expiry but never reloads a dirty page", async () => {
  await store.ensure(scope);
  await vi.advanceTimersByTimeAsync(31000);
  await store.ensure(scope);
  expect(workspaceApi.load).toHaveBeenCalledTimes(2);
  edit(50);
  await store.ensure(scope, true);
  expect(workspaceApi.load).toHaveBeenCalledTimes(2);
});
it("does not invent demo data on an empty server", async () => {
  server.data.calendarValues = [];
  await store.ensure(scope);
  expect(store.getSnapshot(scope).state.projects).toEqual([]);
  expect(store.getSnapshot(scope).state.chartDefinitions).toEqual([]);
  expect(workspaceApi.save).not.toHaveBeenCalled();
});
it("keeps project metadata edits on failure and retries them with the same patch flow", async () => {
  server.projects = [
    {
      id: "p",
      name: "Project",
      categoryId: null,
      strategicMeasureId: null,
      improvementItemId: null,
      departmentId: null,
      category: "",
      targetCode: "",
      year: 2026,
      improvementItem: "Project",
      owner: "Old",
      strategicMeasure: "",
      department: "",
      targetName: "",
      startMonth: 1,
      description: { type: "doc", content: [] },
    },
  ];
  await store.ensure(scope);
  vi.mocked(workspaceApi.save).mockRejectedValueOnce(new Error("offline"));
  await expect(store.saveProject(scope, "p", { owner: "New" })).rejects.toThrow("offline");
  expect(store.getSnapshot(scope).state.projects[0].owner).toBe("New");
  expect(store.getSnapshot(scope).dirty).toBe(true);
  await store.retry(scope);
  expect(vi.mocked(workspaceApi.save).mock.calls.at(-1)?.[1][0]).toMatchObject({
    collection: "projects",
    before: { owner: "Old" },
    value: { owner: "New" },
  });
  expect(store.getSnapshot(scope).dirty).toBe(false);
});
it("distinguishes explicit null from omitted mappings without spurious undefined edits", () => {
  const before = createInitialState();
  const after = structuredClone(before);
  after.projectFieldConfigs = [{ projectId: "p", fieldId: "f", summaryProjectColumnId: null }];
  expect(workspaceChanges(before, after)[0].value).toMatchObject({ summaryProjectColumnId: null });
  expect(
    workspaceChanges(after, {
      ...after,
      projectFieldConfigs: [{ ...after.projectFieldConfigs[0], visible: undefined }],
    }),
  ).toEqual([]);
});
it("retains incomplete required metadata and resumes saving automatically after correction", async () => {
  const seed = createSeedState();
  server = {
    ...server,
    projects: seed.projects,
    configuration: { ...configurationData(seed), version: "c1" },
  };
  await store.ensure(scope);
  const project = seed.projects[0];
  await expect(store.saveProject(scope, project.id, { name: "" })).rejects.toThrow("Tên dự án");
  expect(workspaceApi.save).not.toHaveBeenCalled();
  expect(store.getSnapshot(scope).dirty).toBe(true);
  await store.saveProject(scope, project.id, { name: "Tên dự án mới" });
  expect(workspaceApi.save).toHaveBeenCalledTimes(1);
  expect(store.getSnapshot(scope)).toMatchObject({ dirty: false, error: "" });
  expect(store.getSnapshot(scope).state.projects.find((p) => p.id === project.id)?.name).toBe(
    "Tên dự án mới",
  );
});
it("marks inactive cached scopes stale on revalidateActive and ignores non-dirty load errors in overview", async () => {
  const tableScope: WorkspaceScope = { year: 2026, view: "table" };
  await store.ensure(tableScope);
  expect(store.getSnapshot(tableScope).stale).toBe(false);
  store.revalidateActive();
  expect(store.getSnapshot(tableScope).stale).toBe(true);

  vi.mocked(workspaceApi.load).mockRejectedValueOnce(new Error("Dự án không tồn tại"));
  const badScope: WorkspaceScope = { year: 2026, view: "project", projectId: "missing" };
  await store.ensure(badScope);
  expect(store.getSnapshot(badScope).error).toBe("Dự án không tồn tại");
  expect(store.getOverview().errors).toBe(0);
});
it("recalculates when an edit is reverted back to baseline before flush", async () => {
  const tableScope: WorkspaceScope = { year: 2026, view: "table" };
  await store.ensure(tableScope);
  const stop = store.register(tableScope, undefined, [
    { projectId: "p1", fieldId: "f1", year: 2026, month: 1, columnId: "actual" },
  ]);
  await Promise.resolve();
  vi.mocked(loadCalculations).mockClear();
  store.update(tableScope, (state) => ({
    ...state,
    calendarValues: [{ ...state.calendarValues[0], value: 99 }],
  }));
  store.update(tableScope, (state) => ({
    ...state,
    calendarValues: [{ ...state.calendarValues[0], value: 20 }],
  }));
  await Promise.resolve();
  expect(store.getSnapshot(tableScope).dirty).toBe(false);
  expect(loadCalculations).toHaveBeenCalledTimes(1);
  stop();
});
