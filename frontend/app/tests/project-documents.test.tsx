// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ProjectDocuments } from "../components/projects/ProjectDocuments";
import { ProjectDocumentPreview } from "../components/projects/ProjectDocumentPreview";
import {
  workbookType,
  type ProjectDocument,
  type WorkbookPreview,
} from "../services/project-documents-api";

vi.mock("../context/toast-context", () => ({ useToast: () => ({ showToast: vi.fn() }) }));

it("uploads evidence with the exact target and detaches only its link", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const target = { fieldId: "cycle", columnId: "actual", month: 5, label: "Cycle · Thực tế · T5" };
  const file: ProjectDocument = {
    id: "proof",
    projectId: "project-a",
    fileName: "proof.pdf",
    contentType: "application/pdf",
    createdAt: "2026-12-24T00:00:00Z",
    size: 12,
    links: [
      { id: "match", fieldId: "cycle", month: 5, columnId: "actual" },
      { id: "other-month", fieldId: "cycle", month: 6, columnId: "actual" },
    ],
  };
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => file });
  vi.stubGlobal("fetch", fetchMock);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const refresh = vi.fn();
  const savePendingChanges = vi.fn().mockResolvedValue(undefined);
  try {
    await act(async () =>
      root.render(
        <ProjectDocuments
          projectId="project-a"
          visible={false}
          library={{ items: [file], loading: false, error: "", refresh }}
          target={target}
          onCloseTarget={vi.fn()}
          targetLabel={() => target.label}
          savePendingChanges={savePendingChanges}
        />,
      ),
    );
    const dialog = document.querySelector('[role="dialog"]')!;
    const input = dialog.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", {
      value: [new File(["%PDF-test"], "new-proof.pdf", { type: "application/pdf" })],
    });
    await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
    expect(savePendingChanges).toHaveBeenCalledOnce();
    const [uploadPath, upload] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(uploadPath).toBe("/api/projects/project-a/documents");
    const data = upload.body as FormData;
    expect([data.get("fieldId"), data.get("columnId"), data.get("month")]).toEqual([
      "cycle",
      "actual",
      "5",
    ]);
    expect((data.get("file") as File).name).toBe("new-proof.pdf");
    const unlink = [...dialog.querySelectorAll("button")].find(
      (button) => button.textContent === "Gỡ liên kết",
    )!;
    await act(async () => unlink.click());
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/projects/project-a/documents/proof/links/match",
      { method: "DELETE" },
    );
    expect(refresh).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

it("preserves merged cells and their displayed formula in the Excel preview", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const documentFile: ProjectDocument = {
    id: "book",
    projectId: "project-a",
    fileName: "proof.xlsx",
    contentType: workbookType,
    size: 100,
    createdAt: "2026-12-24T00:00:00Z",
    links: [],
  };
  const view: WorkbookPreview = {
    sheets: ["Tổng hợp"],
    sheet: "Tổng hợp",
    row: 1,
    column: 1,
    endRow: 2,
    endColumn: 3,
    lastRow: 2,
    lastColumn: 3,
    rowDimensions: [
      { index: 1, size: 32 },
      { index: 2, size: 24 },
    ],
    columnDimensions: [
      { index: 1, size: 90 },
      { index: 3, size: 150 },
    ],
    rows: [[{ address: "A1", value: "35,00", formula: "=5*7", rowSpan: 2, columnSpan: 2 }], []],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => view }),
  );
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () =>
      root.render(<ProjectDocumentPreview document={documentFile} onClose={vi.fn()} />),
    );
    const table = document.querySelector<HTMLTableElement>('table[aria-label="Sheet Tổng hợp"]')!;
    const cell = table.querySelector<HTMLTableCellElement>("tbody td")!;
    expect(cell.rowSpan).toBe(2);
    expect(cell.colSpan).toBe(2);
    expect(table.querySelector("tbody tr:nth-child(2) td")).toBeNull();
    expect(table.querySelector("thead")?.textContent).toBe("AC");
    expect(cell.textContent).toBe("35,00");
    await act(async () => cell.querySelector("button")!.click());
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("A1 · =5*7");
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
