import { useCallback, useEffect, useRef, useState } from "react";
import { projectDocumentsApi, type ProjectDocument } from "../../services/project-documents-api";

interface DocumentList {
  projectId?: string;
  items: ProjectDocument[];
  loading: boolean;
  error: string;
}

const empty: DocumentList = { items: [], loading: false, error: "" };

export function useProjectDocuments(projectId?: string, revision?: string) {
  const [result, setResult] = useState<DocumentList>(empty);
  const pending = useRef<AbortController | null>(null);
  const refresh = useCallback(() => {
    pending.current?.abort();
    if (!projectId) return;
    const controller = new AbortController();
    pending.current = controller;
    setResult((current) => ({
      projectId,
      items: current.projectId === projectId ? current.items : [],
      loading: true,
      error: "",
    }));
    void projectDocumentsApi.list(projectId, controller.signal).then(
      (items) => {
        if (!controller.signal.aborted) setResult({ projectId, items, loading: false, error: "" });
      },
      (error: Error) => {
        if (!controller.signal.aborted)
          setResult((current) => ({ ...current, loading: false, error: error.message }));
      },
    );
  }, [projectId]);
  useEffect(() => {
    refresh();
    return () => pending.current?.abort();
  }, [refresh, revision]);

  return {
    ...(result.projectId === projectId ? result : empty),
    refresh,
  };
}
