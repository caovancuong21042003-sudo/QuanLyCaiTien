import { translateUi } from "../i18n/ui-translate";
export interface ProjectDocumentTarget {
  fieldId: string;
  month?: number;
  columnId?: string;
}

export interface ProjectDocumentLink {
  id: string;
  fieldId: string;
  month?: number | null;
  columnId?: string | null;
}

export interface ProjectDocument {
  id: string;
  projectId: string;
  fileName: string;
  contentType: string;
  size: number;
  createdAt: string;
  links: ProjectDocumentLink[];
}

export interface WorkbookPreviewCell {
  address: string;
  value: string;
  formula?: string | null;
  rowSpan?: number;
  columnSpan?: number;
  style?: WorkbookPreviewStyle;
}

interface WorkbookPreviewBorder {
  color: string;
  style: "solid" | "dashed" | "dotted" | "double";
  width: number;
}

export interface WorkbookPreviewStyle {
  fill: string | null;
  color: string | null;
  font: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  align: "left" | "right" | "center" | "justify";
  verticalAlign: "start" | "center" | "end";
  wrap: boolean;
  indent: number;
  top: WorkbookPreviewBorder | null;
  right: WorkbookPreviewBorder | null;
  bottom: WorkbookPreviewBorder | null;
  left: WorkbookPreviewBorder | null;
}

interface WorkbookPreviewDimension {
  index: number;
  size: number;
}

export interface WorkbookPreview {
  sheets: string[];
  sheet: string;
  row: number;
  column: number;
  lastRow: number;
  lastColumn: number;
  endRow?: number;
  endColumn?: number;
  rowPageSize?: number;
  columnPageSize?: number;
  showGridLines?: boolean;
  rowDimensions?: WorkbookPreviewDimension[];
  columnDimensions?: WorkbookPreviewDimension[];
  rows: WorkbookPreviewCell[][];
}

export interface WordPreviewRun {
  text?: string | null;
  bold: boolean;
  italic: boolean;
  imageId?: string | null;
}

export interface WordPreviewBlock {
  kind: "paragraph" | "heading" | "subheading" | "table";
  runs?: WordPreviewRun[] | null;
  rows?: WordPreviewBlock[][][] | null;
}

export const workbookType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const wordType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const maxDocumentSize = 20 * 1024 * 1024;

function collection(projectId: string) {
  return "/api/projects/" + encodeURIComponent(projectId) + "/documents";
}

function documentPath(document: ProjectDocument) {
  return collection(document.projectId) + "/" + encodeURIComponent(document.id);
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const validation = Object.values(body.errors ?? {})
      .flat()
      .join(" ");
    throw new Error(
      body.detail || validation || translateUi(`Không thể xử lý tài liệu (${response.status}).`),
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export function projectDocumentTargetKey(target: {
  fieldId: string;
  month?: number | null;
  columnId?: string | null;
}) {
  return JSON.stringify([target.fieldId, target.month ?? null, target.columnId ?? null]);
}

export function canPreviewProjectDocument(document: ProjectDocument) {
  return (
    document.contentType.startsWith("image/") ||
    ["application/pdf", workbookType, wordType].includes(document.contentType)
  );
}

export const projectDocumentsApi = {
  list: (projectId: string, signal?: AbortSignal) =>
    request<ProjectDocument[]>(collection(projectId), { signal }),
  upload: (projectId: string, file: File, target?: ProjectDocumentTarget) => {
    const form = new FormData();
    form.append("file", file);
    if (target) {
      form.append("fieldId", target.fieldId);
      if (target.month !== undefined) form.append("month", String(target.month));
      if (target.columnId) form.append("columnId", target.columnId);
    }
    return request<ProjectDocument>(collection(projectId), { method: "POST", body: form });
  },
  attach: (document: ProjectDocument, target: ProjectDocumentTarget) =>
    request<ProjectDocument>(documentPath(document) + "/links", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(target),
    }),
  detach: (document: ProjectDocument, linkId: string) =>
    request<ProjectDocument>(documentPath(document) + "/links/" + encodeURIComponent(linkId), {
      method: "DELETE",
    }),
  remove: (document: ProjectDocument) =>
    request<void>(documentPath(document), { method: "DELETE" }),
  content: (document: ProjectDocument, download = false) =>
    documentPath(document) + "/content" + (download ? "?download=true" : ""),
  workbook: (
    document: ProjectDocument,
    sheet: string,
    row: number,
    column: number,
    signal: AbortSignal,
  ) => {
    const query = new URLSearchParams({ row: String(row), column: String(column) });
    if (sheet) query.set("sheet", sheet);
    return request<WorkbookPreview>(documentPath(document) + "/workbook?" + query, { signal });
  },
  word: (document: ProjectDocument, signal: AbortSignal) =>
    request<WordPreviewBlock[]>(documentPath(document) + "/word", { signal }),
  wordImage: (document: ProjectDocument, imageId: string) =>
    documentPath(document) + "/word-images/" + encodeURIComponent(imageId),
};
