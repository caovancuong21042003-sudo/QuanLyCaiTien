import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type SetStateAction,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router";
import {
  Alert,
  Backdrop,
  Box,
  Button,
  CircularProgress,
  LinearProgress,
  Stack,
  Typography,
} from "@mui/material";
import { DiscardChangesDialog } from "../components/DiscardChangesDialog";
import { useI18n } from "../i18n/i18n-context";
import { WorkspaceStore } from "../services/workspace-store";
import { workspaceKey, type WorkspaceScope } from "../services/workspace-api";
import { workspaceChanges } from "../services/workspace-changes";
import type { KkvState, Project } from "../domain/types";
import type { CalculationQuery } from "../services/calculations-api";
import { calculationScopeKey } from "../services/calculation-cache";

interface WorkspaceUI {
  store: WorkspaceStore;
  year: number;
  years: number[];
  selectYear: (year: number) => void;
  pageState: Record<string, unknown>;
  setPageState: Dispatch<SetStateAction<Record<string, unknown>>>;
}
const Context = createContext<WorkspaceUI | null>(null);
const ScopeContext = createContext<WorkspaceScope | null>(null);
export function KkvProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => new WorkspaceStore());
  const [year, setYear] = useState(new Date().getFullYear());
  const [years, setYears] = useState<number[]>([year]);
  const [pageState, setPageState] = useState<Record<string, unknown>>({});
  const selectYear = useCallback((value: number) => {
    setYear(value);
    setYears((old) => [...new Set([...old, value])].sort((a, b) => a - b));
  }, []);
  useEffect(() => {
    const channel =
      typeof BroadcastChannel !== "undefined"
        ? new BroadcastChannel("kkv-workspace-updates")
        : undefined;
    store.onCommitted = () => channel?.postMessage("changed");
    if (channel) channel.onmessage = () => store.revalidateActive();
    const refresh = () => {
      if (document.visibilityState !== "hidden") store.revalidateActive();
    };
    const guard = (event: BeforeUnloadEvent) => {
      const status = store.getOverview();
      if (status.dirty || status.busy) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("beforeunload", guard);
    return () => {
      channel?.close();
      store.onCommitted = undefined;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("beforeunload", guard);
    };
  }, [store]);
  const value = useMemo(
    () => ({ store, year, years, selectYear, pageState, setPageState }),
    [store, year, years, selectYear, pageState],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useWorkspaceUI() {
  const value = useContext(Context);
  if (!value) throw new Error("Thiếu KkvProvider.");
  return value;
}
function useActiveScope(): WorkspaceScope {
  const { year } = useWorkspaceUI();
  const location = useLocation();
  const override = useContext(ScopeContext);
  return useMemo(() => {
    if (override) return override;
    const project = /^\/(?:project-management|projects)\/([^/]+)/.exec(location.pathname);
    const view = project
      ? "project"
      : location.pathname === "/projects"
        ? "table"
        : location.pathname === "/charts"
          ? "charts"
          : location.pathname === "/summaries"
            ? "summary"
            : location.pathname === "/structure" || location.pathname === "/formulas"
              ? "structure"
              : "list";
    let decodedProjectId: string | undefined;
    if (project) {
      try {
        decodedProjectId = decodeURIComponent(project[1]);
      } catch {
        decodedProjectId = project[1];
      }
    }
    return { year, view, ...(decodedProjectId ? { projectId: decodedProjectId } : {}) };
  }, [override, year, location.pathname]);
}
function useResource(scope: WorkspaceScope) {
  const { store } = useWorkspaceUI();
  const key = workspaceKey(scope);
  const subscribe = useCallback(
    (listener: () => void) => store.subscribe(scope, listener),
    [store, key],
  );
  const get = useCallback(() => store.getSnapshot(scope), [store, key]);
  const snapshot = useSyncExternalStore(subscribe, get, get);
  useEffect(() => {
    void store.ensure(scope);
  }, [store, key]);
  useEffect(() => {
    if (
      !snapshot.loading &&
      !snapshot.error &&
      (!snapshot.ready || snapshot.stale) &&
      !snapshot.dirty
    )
      void store.ensure(scope);
  }, [
    store,
    key,
    snapshot.loading,
    snapshot.ready,
    snapshot.stale,
    snapshot.dirty,
    snapshot.error,
  ]);
  return snapshot;
}
export function WorkspaceBoundary({ children }: { children: ReactNode }) {
  const { tx } = useI18n();
  const scope = useActiveScope();
  const { store } = useWorkspaceUI();
  const navigate = useNavigate();
  const resource = useResource(scope);
  const status = useSyncExternalStore(store.subscribeAll, store.getOverview, store.getOverview);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);
  return (
    <>
      <Backdrop open={status.busy} sx={{ zIndex: 2400, color: "white" }}>
        <Stack spacing={2} alignItems="center">
          <CircularProgress color="inherit" />
          <Typography>{tx("Đang tạo mẫu và chuyển dự án…")}</Typography>
        </Stack>
      </Backdrop>
      {(resource.loading || resource.saving || resource.calculating) && (
        <LinearProgress
          aria-label={tx("Đang đồng bộ dữ liệu")}
          sx={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 2300 }}
        />
      )}
      {resource.error && (
        <Alert
          severity="error"
          action={
            <Stack direction="row">
              {scope.view === "project" && !resource.ready && (
                <Button onClick={() => navigate("/project-management", { replace: true })}>
                  {tx("Về danh sách dự án")}
                </Button>
              )}
              <Button onClick={() => void store.retry(scope).catch(() => {})}>{tx("Thử lại")}</Button>
              <Button
                onClick={() => {
                  if (!resource.dirty) void store.discard(scope);
                  else setDiscardDialogOpen(true);
                }}
              >
                {tx("Tải bản máy chủ")}
              </Button>
            </Stack>
          }
        >
          {tx("Chưa đồng bộ:")} {tx(resource.error)}
        </Alert>
      )}
      {!!status.errors && !resource.error && (
        <Alert severity="warning">
          {tx(
            "Có bản nháp chưa lưu ở trang khác. Bản nháp vẫn được giữ trong phiên; quay lại trang đó để thử lưu hoặc tải bản máy chủ.",
          )}
        </Alert>
      )}
      {resource.calculationError && (
        <Alert
          severity="warning"
          action={
            <Button onClick={() => void store.retryCalculations(scope)}>{tx("Thử tính lại")}</Button>
          }
        >
          {tx("Chưa tải được kết quả tính:")} {tx(resource.calculationError)}
        </Alert>
      )}
      {resource.ready ? (
        children
      ) : !resource.error ? (
        <Box sx={{ p: 3 }}>{tx("Đang tải dữ liệu của trang…")}</Box>
      ) : null}
      <DiscardChangesDialog
        open={discardDialogOpen}
        title="Bỏ bản nháp và tải bản máy chủ?"
        message="Các thay đổi chưa đồng bộ trên trang này sẽ bị hủy và thay bằng dữ liệu mới nhất trên máy chủ."
        discardLabel="Bỏ bản nháp và tải lại"
        onContinue={() => setDiscardDialogOpen(false)}
        onDiscard={() => {
          setDiscardDialogOpen(false);
          void store.discard(scope);
        }}
      />
    </>
  );
}
export function ProjectWorkspaceBoundary({
  projectId,
  view = "formula",
  children,
}: {
  projectId: string;
  view?: "formula" | "project";
  children: ReactNode;
}) {
  const { year } = useWorkspaceUI();
  const scope = useMemo(() => ({ year, view, projectId }), [year, view, projectId]);
  return (
    <ScopeContext.Provider value={scope}>
      <WorkspaceBoundary>{children}</WorkspaceBoundary>
    </ScopeContext.Provider>
  );
}
export function useKkv() {
  const scope = useActiveScope();
  const { store, selectYear } = useWorkspaceUI();
  const resource = useResource(scope);
  const key = workspaceKey(scope);
  const updateState = useCallback(
    (updater: (state: KkvState) => KkvState) => {
      const current = store.getSnapshot(scope).state;
      const next = updater(current);
      if (next.selectedYear !== current.selectedYear) selectYear(next.selectedYear);
      if (workspaceChanges(current, next).length)
        store.update(scope, () => ({ ...next, selectedYear: scope.year }));
    },
    [store, key, selectYear],
  );
  return {
    state: resource.state,
    ready: resource.ready,
    saving: resource.saving,
    dirty: resource.dirty,
    syncError: resource.error,
    monthlySummaryMetricProjectCounts: resource.monthlySummaryMetricProjectCounts,
    updateState,
    saveChanges: useCallback(() => store.flush(scope), [store, key]),
    createProject: useCallback(
      (project: Project) => store.createProject(scope, project),
      [store, key],
    ),
    saveProject: useCallback(
      (id: string, patch: Partial<Project>) => store.saveProject(scope, id, patch),
      [store, key],
    ),
    deleteProject: useCallback((id: string) => store.deleteProject(scope, id), [store, key]),
    reloadProjects: useCallback(() => store.refreshActive(scope), [store, key]),
    getProjectState: useCallback((id: string) => store.projectState(scope.year, id), [store, key]),
    createTemplateFromProject: useCallback(
      (snapshot: KkvState, id: string, label: string, description: string) =>
        store.convert(scope, snapshot, id, label, description),
      [store, key],
    ),
    previews: useCallback(
      (
        ast: unknown,
        contexts: unknown[],
        signal: AbortSignal,
        formulaOptions?: Record<string, unknown>,
      ) => store.previews(scope, ast, contexts, signal, formulaOptions),
      [store, key],
    ),
  };
}
export function useCalculationScope(ids: readonly string[], queries?: CalculationQuery[]) {
  const scope = useActiveScope();
  const { store } = useWorkspaceUI();
  const key = workspaceKey(scope);
  const filter = calculationScopeKey(ids);
  const requested = JSON.stringify(queries ?? null);
  useEffect(
    () =>
      store.register(
        scope,
        JSON.parse(filter),
        requested === "null" ? undefined : JSON.parse(requested),
      ),
    [store, key, filter, requested],
  );
}
export function usePageState<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const { pageState, setPageState, year } = useWorkspaceUI();
  const namespace = `${year}:${key}`;
  const set = useCallback(
    (action: SetStateAction<T>) =>
      setPageState((old) => ({
        ...old,
        [namespace]:
          typeof action === "function"
            ? (action as (value: T) => T)((old[namespace] as T) ?? initial)
            : action,
      })),
    [setPageState, namespace],
  );
  return [(pageState[namespace] as T) ?? initial, set];
}
