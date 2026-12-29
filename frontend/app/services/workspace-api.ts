import type { KkvState, Project } from "../domain/types";
import type { ExcelExportLanguage } from "../i18n/messages";
import { translateUi } from "../i18n/ui-translate";
import type { ConfigurationDocument } from "./configuration-api";
import type { ProjectDataDocument } from "./project-data-api";

export type WorkspaceView =
  "list" | "project" | "structure" | "formula" | "summary" | "table" | "charts";
export interface WorkspaceScope {
  year: number;
  view: WorkspaceView;
  projectId?: string;
}
export interface WorkspaceDocument {
  scope: WorkspaceScope;
  projects: Project[];
  availableYears: number[];
  configuration: ConfigurationDocument;
  data: ProjectDataDocument;
  monthlySummaryMetricProjectCounts?: Record<string, number>;
}
export interface WorkspaceChange {
  collection: keyof KkvState;
  key: string;
  before: unknown;
  value: unknown;
}
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export const workspaceKey = (scope: WorkspaceScope) =>
  `${scope.year}:${scope.view}:${scope.projectId ?? ""}`;
async function request<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      headers: { "Content-Type": "application/json", ...options?.headers },
    });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiError(translateUi("Không kết nối được máy chủ. Bản nháp được giữ trong phiên này."), 0);
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new ApiError(
      body.detail ||
        Object.values(body.errors ?? {})
          .flat()
          .join(" ") ||
        translateUi(`Yêu cầu thất bại (${response.status}).`),
      response.status,
    );
  return body;
}
export interface SummaryTableExportOptions {
  mode?: "xlsx" | "zip";
  includeDocuments?: boolean;
  includeCharts?: boolean;
  hideParametersSheet?: boolean;
  language?: ExcelExportLanguage;
}

export interface SummaryTableExportResponse {
  blob: Blob;
  fileName: string;
}

function parseContentDispositionFileName(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const utf8Match = /filename\*=UTF-8''([^;\n]+)/i.exec(header);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      return utf8Match[1].trim();
    }
  }
  const plainMatch = /filename="?([^";\n]+)"?/i.exec(header);
  return plainMatch?.[1]?.trim() || fallback;
}

export const workspaceApi = {
  load: (scope: WorkspaceScope, signal?: AbortSignal) =>
    request<WorkspaceDocument>(
      `/api/workspaces?${new URLSearchParams({ year: String(scope.year), view: scope.view, ...(scope.projectId ? { projectId: scope.projectId } : {}) })}`,
      { signal },
    ),
  save: (scope: WorkspaceScope, changes: WorkspaceChange[]) =>
    request<WorkspaceDocument>("/api/workspaces", {
      method: "PATCH",
      body: JSON.stringify({ scope, changes }),
    }),
  convert: (scope: WorkspaceScope, projectId: string, body: unknown) =>
    request<WorkspaceDocument>("/api/workspaces/template", {
      method: "POST",
      body: JSON.stringify({ scope, projectId, request: body }),
    }),
  templateFormulaImpact: (
    templateId: string,
    fieldId: string,
    columnId: string | undefined,
    signal: AbortSignal,
  ) =>
    request<{ projectCount: number }>(
      `/api/workspaces/template-formula-impact?${new URLSearchParams({ templateId, fieldId, ...(columnId ? { columnId } : {}) })}`,
      { signal },
    ),
  previews: (body: unknown, signal: AbortSignal) =>
    request<import("../domain/calculation-result").CalculationResult[]>(
      "/api/calculations/evaluate",
      { method: "POST", body: JSON.stringify(body), signal },
    ),
  exportSummaryTable: async (
    year: number,
    filteredProjectIds?: readonly string[],
    options?: SummaryTableExportOptions,
  ): Promise<SummaryTableExportResponse> => {
    const mode = options?.mode ?? "xlsx";
    const language = options?.language ?? "vi";
    let response: Response;
    try {
      response = await fetch("/api/workspaces/export-table", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          year,
          filteredProjectIds: filteredProjectIds ? [...filteredProjectIds] : null,
          mode,
          includeDocuments: options?.includeDocuments ?? true,
          includeCharts: options?.includeCharts ?? true,
          hideParametersSheet: options?.hideParametersSheet ?? false,
          language,
        }),
      });
    } catch (error) {
      if ((error as Error).name === "AbortError") throw error;
      throw new ApiError(translateUi("Không kết nối được máy chủ để xuất báo cáo."), 0);
    }
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new ApiError(
        body.detail || translateUi(`Xuất báo cáo thất bại (${response.status}).`),
        response.status,
      );
    }
    const langSuffix = language === "ja" ? "-JP" : language === "vi-ja" ? "-VI-JP" : "";
    const fallbackName =
      mode === "zip"
        ? `KKV-Bao-Cao-Day-Du-${year}${langSuffix}.zip`
        : `KKV-Bang-Tong-Hop-${year}${langSuffix}.xlsx`;
    const fileName = parseContentDispositionFileName(
      response.headers.get("content-disposition"),
      fallbackName,
    );
    return { blob: await response.blob(), fileName };
  },
};
