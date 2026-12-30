import type { KkvState, Project } from "../domain/types";
import { createInitialState } from "../domain/initial-state";
import { validateProjectInformation } from "../domain/project-information";
import { applyChanges, workspaceChanges } from "./workspace-changes";
import {
  workspaceApi,
  ApiError,
  workspaceKey,
  type WorkspaceScope,
  type WorkspaceDocument,
} from "./workspace-api";
import { projectsApi } from "./projects-api";
import { calculationQueries, loadCalculations, type CalculationQuery } from "./calculations-api";
import {
  attachServerCalculations,
  calculationScopeKey,
  requireServerCalculations,
} from "./calculation-cache";
import { translateUi } from "../i18n/ui-translate";

export interface WorkspaceSnapshot {
  state: KkvState;
  ready: boolean;
  loading: boolean;
  saving: boolean;
  dirty: boolean;
  stale: boolean;
  error: string;
  calculationError: string;
  calculating: boolean;
  stamp: number;
  monthlySummaryMetricProjectCounts?: Readonly<Record<string, number>>;
}
interface Entry {
  scope: WorkspaceScope;
  snapshot: WorkspaceSnapshot;
  base?: WorkspaceDocument;
  baseline: KkvState;
  epoch: number;
  loadedAt: number;
  load?: Promise<void>;
  loadEpoch?: number;
  loadAbort?: AbortController;
  timer?: ReturnType<typeof setTimeout>;
  flush?: Promise<void>;
  calculations?: AbortController;
  retryOnEdit?: boolean;
  observers: Set<() => void>;
  requests: Map<string, { count: number; ids?: readonly string[]; queries?: CalculationQuery[] }>;
}
function stateFrom(document: WorkspaceDocument): KkvState {
  return requireServerCalculations({
    ...createInitialState(document.scope.year),
    ...document.configuration,
    ...document.data,
    projects: document.projects,
    availableYears: [...new Set([document.scope.year, ...document.availableYears])].sort(
      (a, b) => a - b,
    ),
  });
}
export class WorkspaceStore {
  onCommitted?: () => void;
  private entries = new Map<string, Entry>();
  private queue: Promise<unknown> = Promise.resolve();
  private source = new WeakMap<KkvState, Entry>();
  private listeners = new Set<() => void>();
  private overview = { dirty: 0, errors: 0, busy: false };
  subscribeAll = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getOverview = () => this.overview;
  private entry(scope: WorkspaceScope): Entry {
    const key = workspaceKey(scope);
    let entry = this.entries.get(key);
    if (!entry) {
      const state = requireServerCalculations(createInitialState(scope.year));
      entry = {
        scope,
        snapshot: {
          state,
          ready: false,
          loading: false,
          saving: false,
          dirty: false,
          stale: true,
          error: "",
          calculationError: "",
          calculating: false,
          stamp: 0,
        },
        baseline: state,
        epoch: 0,
        loadedAt: 0,
        observers: new Set(),
        requests: new Map(),
      };
      this.entries.set(key, entry);
      // Chỉ cache các trang đã ghé; giữ bản nháp nhưng giới hạn số snapshot sạch trong bộ nhớ.
      if (this.entries.size > 40)
        for (const [oldKey, old] of this.entries) {
          if (
            old !== entry &&
            !old.snapshot.dirty &&
            !old.load &&
            !old.flush &&
            !old.observers.size
          ) {
            old.calculations?.abort();
            this.entries.delete(oldKey);
            break;
          }
        }
    }
    return entry;
  }
  getSnapshot = (scope: WorkspaceScope) => this.entry(scope).snapshot;
  subscribe = (scope: WorkspaceScope, listener: () => void) => {
    const entry = this.entry(scope);
    entry.observers.add(listener);
    return () => {
      entry.observers.delete(listener);
    };
  };
  private publish(entry: Entry, patch: Partial<WorkspaceSnapshot> = {}) {
    entry.snapshot = {
      ...entry.snapshot,
      ...patch,
      monthlySummaryMetricProjectCounts: entry.base?.monthlySummaryMetricProjectCounts,
      stamp: entry.snapshot.stamp + 1,
    };
    this.source.set(entry.snapshot.state, entry);
    entry.observers.forEach((listener) => listener());
    this.overview = {
      ...this.overview,
      dirty: [...this.entries.values()].filter((e) => e.snapshot.dirty).length,
      errors: [...this.entries.values()].filter((e) => e.snapshot.dirty && e.snapshot.error).length,
    };
    this.listeners.forEach((listener) => listener());
  }
  private busy(value: boolean) {
    this.overview = { ...this.overview, busy: value };
    this.listeners.forEach((listener) => listener());
  }
  async ensure(scope: WorkspaceScope, force = false): Promise<void> {
    const entry = this.entry(scope);
    if (entry.load && entry.loadEpoch === entry.epoch) return entry.load;
    if (entry.snapshot.dirty || entry.snapshot.saving || this.overview.busy) return;
    if (
      !force &&
      entry.snapshot.ready &&
      !entry.snapshot.stale &&
      Date.now() - entry.loadedAt < 30000
    )
      return;
    entry.loadAbort?.abort();
    const controller = new AbortController();
    const epoch = entry.epoch;
    entry.loadEpoch = epoch;
    entry.loadAbort = controller;
    this.publish(entry, { loading: true, error: "" });
    const job = workspaceApi
      .load(scope, controller.signal)
      .then((document) => {
        // Một response cũ không được ghi đè thao tác vừa sửa hoặc kết quả vừa lưu.
        if (entry.epoch !== epoch || controller.signal.aborted) return;
        entry.base = document;
        entry.baseline = stateFrom(document);
        entry.loadedAt = Date.now();
        if (entry.load === job) {
          entry.load = undefined;
          entry.loadEpoch = undefined;
          entry.loadAbort = undefined;
        }
        this.publish(entry, {
          state: entry.baseline,
          ready: true,
          loading: false,
          stale: false,
          error: "",
          calculationError: "",
        });
        void this.calculate(entry);
      })
      .catch((error: Error) => {
        if (entry.epoch === epoch && !controller.signal.aborted)
          this.publish(entry, { error: error.message });
      })
      .finally(() => {
        if (entry.load === job) {
          entry.load = undefined;
          entry.loadEpoch = undefined;
          entry.loadAbort = undefined;
          this.publish(entry, { loading: false });
        }
      });
    entry.load = job;
    return job;
  }
  update(scope: WorkspaceScope, updater: (state: KkvState) => KkvState) {
    if (this.overview.busy) throw new Error(translateUi("Đang chuyển dự án sang mẫu. Hãy chờ hoàn tất."));
    const entry = this.entry(scope);
    if (!entry.base) throw new Error(translateUi("Dữ liệu chưa tải xong."));
    const next = updater(entry.snapshot.state);
    const dirty = workspaceChanges(entry.baseline, next).length > 0;
    entry.epoch++;
    entry.calculations?.abort();
    this.publish(entry, {
      state: requireServerCalculations(dirty ? next : entry.baseline),
      dirty,
      calculationError: "",
      calculating: false,
      ...(entry.retryOnEdit || !dirty ? { error: "" } : {}),
    });
    entry.retryOnEdit = false;
    clearTimeout(entry.timer);
    entry.timer = undefined;
    if (dirty && !entry.snapshot.error) {
      entry.timer = setTimeout(() => {
        void this.flush(scope).catch(() => {});
      }, 350);
    } else if (!dirty && !entry.snapshot.saving) {
      void this.calculate(entry);
    }
  }
  async flush(scope: WorkspaceScope): Promise<void> {
    const entry = this.entry(scope);
    if (entry.flush) return entry.flush;
    clearTimeout(entry.timer);
    entry.timer = undefined;
    if (!entry.snapshot.dirty) return;
    if (entry.snapshot.error) throw new Error(entry.snapshot.error);
    const job = this.queue
      .catch(() => {})
      .then(async () => {
        this.publish(entry, { saving: true });
        let lastCaptured = entry.snapshot.state;
        try {
          while (entry.base) {
            const captured = entry.snapshot.state;
            lastCaptured = captured;
            const changes = workspaceChanges(entry.baseline, captured);
            if (!changes.length) break;
            for (const change of changes)
              if (change.collection === "projects" && change.value) {
                const message = validateProjectInformation(captured, change.value as Project);
                if (message) throw new ApiError(message, 400);
              }
            const document = await workspaceApi.save(scope, changes);
            const pending = workspaceChanges(captured, entry.snapshot.state).map((change) => {
              // Gộp riêng từng trường dự án vừa sửa khi request đang bay để giữ version/danh mục mới từ máy chủ.
              if (change.collection !== "projects" || !change.before || !change.value)
                return change;
              const serverProject = document.projects.find((p) => p.id === change.key);
              if (!serverProject) return change;
              const beforeObj = change.before as Record<string, unknown>;
              const afterObj = change.value as Record<string, unknown>;
              const merged: Record<string, unknown> = { ...serverProject };
              for (const k of Object.keys(afterObj)) {
                if (k !== "version" && afterObj[k] !== beforeObj[k]) merged[k] = afterObj[k];
              }
              return { ...change, value: merged };
            });
            entry.epoch++;
            entry.base = document;
            entry.baseline = stateFrom(document);
            entry.loadedAt = Date.now();
            const state = requireServerCalculations(applyChanges(entry.baseline, pending));
            this.publish(entry, { state, dirty: pending.length > 0, stale: false, error: "" });
            this.invalidate(
              entry,
              changes.some(
                (c) =>
                  ![
                    "fieldValues",
                    "monthlyValues",
                    "calendarValues",
                    "formulaOverrides",
                    "projectFormulaOverrides",
                  ].includes(c.collection),
              ),
            );
          }
        } catch (error) {
          const isValidationError = (error as { status?: number }).status === 400;
          const editedDuringFlush =
            entry.snapshot.dirty &&
            workspaceChanges(lastCaptured, entry.snapshot.state).length > 0;
          entry.retryOnEdit = isValidationError;
          this.publish(entry, { error: (error as Error).message });
          if (isValidationError && editedDuringFlush) {
            clearTimeout(entry.timer);
            entry.timer = setTimeout(() => {
              entry.timer = undefined;
              this.publish(entry, { error: "" });
              void this.flush(scope).catch(() => {});
            }, 350);
          }
          throw error;
        } finally {
          this.publish(entry, { saving: false });
          if (!entry.snapshot.dirty) void this.calculate(entry);
        }
      });
    this.queue = job;
    entry.flush = job.finally(() => {
      entry.flush = undefined;
    });
    return entry.flush;
  }
  async retry(scope: WorkspaceScope) {
    const entry = this.entry(scope);
    this.publish(entry, { error: "" });
    if (entry.snapshot.dirty) await this.flush(scope);
    else await this.ensure(scope, true);
  }
  async discard(scope: WorkspaceScope) {
    const entry = this.entry(scope);
    if (entry.flush) await entry.flush.catch(() => {});
    clearTimeout(entry.timer);
    entry.timer = undefined;
    entry.epoch++;
    this.publish(entry, { dirty: false, error: "", stale: true });
    await this.ensure(scope, true);
  }
  private invalidate(origin?: Entry, global = true) {
    this.onCommitted?.();
    for (const entry of this.entries.values()) {
      if (entry === origin || (!global && origin && entry.scope.year !== origin.scope.year))
        continue;
      entry.epoch++;
      entry.calculations?.abort();
      this.publish(entry, { stale: true, calculating: false });
      if (entry.observers.size && !entry.snapshot.dirty) void this.ensure(entry.scope, true);
    }
  }
  async refresh(scope: WorkspaceScope) {
    await this.flush(scope);
    const entry = this.entry(scope);
    if (entry.snapshot.error) throw new Error(entry.snapshot.error);
    await this.ensure(scope, true);
    if (entry.snapshot.error) throw new Error(entry.snapshot.error);
  }
  async refreshActive(scope: WorkspaceScope) {
    const active = [...this.entries.values()].filter((e) => e.observers.size > 0);
    const targets = active.some((e) => workspaceKey(e.scope) === workspaceKey(scope))
      ? active.map((e) => e.scope)
      : [scope, ...active.map((e) => e.scope)];
    for (const target of targets) await this.refresh(target);
  }
  revalidateActive() {
    for (const entry of this.entries.values()) {
      if (entry.snapshot.dirty || entry.snapshot.saving) continue;
      if (entry.observers.size) {
        void this.ensure(entry.scope, true);
      } else if (!entry.snapshot.stale) {
        this.publish(entry, { stale: true });
      }
    }
  }
  private async flushAll() {
    for (const entry of this.entries.values())
      if (entry.snapshot.dirty) await this.flush(entry.scope);
  }
  private async mutate<T>(scope: WorkspaceScope, action: () => Promise<T>): Promise<T> {
    await this.flushAll();
    const job = this.queue.catch(() => {}).then(action);
    this.queue = job;
    const result = await job;
    this.invalidate();
    await this.ensure(scope, true);
    return result;
  }
  createProject = (scope: WorkspaceScope, project: Project) =>
    this.mutate(scope, () => projectsApi.create(project));
  async saveProject(scope: WorkspaceScope, id: string, patch: Partial<Project>) {
    if (!this.entry(scope).snapshot.state.projects.some((p) => p.id === id))
      throw new Error(translateUi("Dự án không còn tồn tại."));
    this.update(scope, (state) => ({
      ...state,
      projects: state.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
    await this.flush(scope);
  }
  deleteProject = (scope: WorkspaceScope, id: string) =>
    this.mutate(scope, async () => {
      const project = this.entry(scope).snapshot.state.projects.find((p) => p.id === id);
      if (project) await projectsApi.delete(project);
    });
  async projectState(year: number, id: string) {
    const scope: WorkspaceScope = { year, view: "project", projectId: id };
    await this.ensure(scope, true);
    const entry = this.entry(scope);
    if (entry.snapshot.error) throw new Error(entry.snapshot.error);
    return entry.snapshot.state;
  }
  async convert(
    scope: WorkspaceScope,
    snapshot: KkvState,
    id: string,
    label: string,
    description: string,
  ) {
    const source = this.source.get(snapshot);
    if (!source?.base) throw new Error(translateUi("Hãy mở lại bản xem trước từ dữ liệu máy chủ."));
    await this.flushAll();
    if (
      workspaceChanges(snapshot, source.snapshot.state).length ||
      snapshot.projects.find((p) => p.id === id)?.version !==
        source.snapshot.state.projects.find((p) => p.id === id)?.version
    )
      throw new Error(translateUi("Dữ liệu đã thay đổi. Hãy mở lại bản xem trước."));
    const job = this.queue
      .catch(() => {})
      .then(async () => {
        this.busy(true);
        try {
          if (
            workspaceChanges(snapshot, source.snapshot.state).length ||
            snapshot.projects.find((p) => p.id === id)?.version !==
              source.snapshot.state.projects.find((p) => p.id === id)?.version
          )
            throw new Error(translateUi("Dữ liệu đã thay đổi. Hãy mở lại bản xem trước."));
          const doc = source.base!;
          await workspaceApi.convert(source.scope, id, {
            label,
            description,
            projectVersion: source.snapshot.state.projects.find((p) => p.id === id)?.version,
            configurationVersion: doc.configuration.version,
            dataVersion: doc.data.version,
          });
        } finally {
          this.busy(false);
        }
      });
    this.queue = job;
    await job;
    this.invalidate();
    await this.ensure(scope, true);
  }
  register(scope: WorkspaceScope, ids?: readonly string[], queries?: CalculationQuery[]) {
    const entry = this.entry(scope);
    const key = calculationScopeKey(ids) + JSON.stringify(queries ?? null);
    const found = entry.requests.get(key);
    if (found) found.count++;
    else entry.requests.set(key, { count: 1, ids, queries });
    void this.calculate(entry);
    return () => {
      const current = entry.requests.get(key);
      if (!current) return;
      if (--current.count === 0) entry.requests.delete(key);
    };
  }
  private async calculate(entry: Entry) {
    if (
      !entry.base ||
      entry.snapshot.dirty ||
      entry.snapshot.saving ||
      entry.snapshot.stale ||
      entry.snapshot.loading ||
      this.overview.busy
    )
      return;
    const groups = new Map<string, { ids?: readonly string[]; queries: CalculationQuery[] }>();
    if (entry.scope.view === "project") {
      const state = entry.snapshot.state;
      groups.set("all", {
        queries: calculationQueries({
          ...state,
          projects: state.projects.filter((p) => p.id === entry.scope.projectId),
        }).filter(
          (q) => !q.kind || q.kind === "field" || q.kind === "metric" || q.kind === "summaryColumn",
        ),
      });
    }
    for (const request of entry.requests.values()) {
      const key = calculationScopeKey(request.ids);
      const group = groups.get(key) ?? { ids: request.ids, queries: [] };
      group.queries.push(...(request.queries ?? calculationQueries(entry.snapshot.state)));
      groups.set(key, group);
    }
    if (!groups.size) return;
    entry.calculations?.abort();
    const controller = new AbortController();
    entry.calculations = controller;
    const state = entry.snapshot.state;
    const document = entry.base;
    this.publish(entry, { calculating: true });
    try {
      const batches = await Promise.all(
        [...groups.values()].map(async (group) => {
          const queries = [...new Map(group.queries.map((q) => [JSON.stringify(q), q])).values()];
          return {
            ids: group.ids,
            results: await loadCalculations(
              state,
              document.configuration.version,
              document.data.version,
              controller.signal,
              group.ids,
              queries,
            ),
          };
        }),
      );
      if (controller.signal.aborted || entry.snapshot.state !== state) return;
      const next = requireServerCalculations({ ...state });
      for (const batch of batches) attachServerCalculations(next, batch.results, batch.ids);
      this.publish(entry, { state: next, calculationError: "" });
    } catch (error) {
      if (!controller.signal.aborted) {
        this.publish(entry, { calculationError: (error as Error).message });
        if ((error as { status?: number }).status === 409) {
          this.publish(entry, { stale: true });
        }
      }
    } finally {
      if (!controller.signal.aborted) this.publish(entry, { calculating: false });
    }
  }
  retryCalculations(scope: WorkspaceScope) {
    return this.calculate(this.entry(scope));
  }
  async previews(
    scope: WorkspaceScope,
    ast: unknown,
    contexts: unknown[],
    signal: AbortSignal,
    formulaOptions?: Record<string, unknown>,
  ) {
    await this.flush(scope);
    const entry = this.entry(scope);
    if (!entry.base || entry.snapshot.error)
      throw new Error(entry.snapshot.error || translateUi("Chưa tải xong dữ liệu."));
    return workspaceApi.previews(
      {
        contexts,
        ast,
        ...(formulaOptions ? { formulaOptions } : {}),
        projectVersions: Object.fromEntries(
          entry.snapshot.state.projects.map((project) => [project.id, project.version ?? ""]),
        ),
        configurationVersion: entry.base.configuration.version,
        dataVersion: entry.base.data.version,
      },
      signal,
    );
  }
}
