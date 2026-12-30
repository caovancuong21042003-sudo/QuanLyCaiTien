import { useEffect, useState } from "react";
import { useKkv } from "../context/kkv-context";
import type { CalculationResult } from "../domain/calculation-result";
import type { CalculationQuery } from "./calculations-api";

export function useBackendPreview(
  ast: unknown,
  contexts: CalculationQuery[],
  formulaOptions?: Record<string, unknown>,
) {
  const { previews, state } = useKkv();
  const key = JSON.stringify({ ast, contexts, formulaOptions: formulaOptions ?? null });
  const [response, setResponse] = useState<{
    key: string;
    results: CalculationResult[];
    error: string;
    loading: boolean;
  }>({ key: "", results: [], error: "", loading: false });
  useEffect(() => {
    if (!ast || !contexts.length) return;
    setResponse({ key, results: [], error: "", loading: true });
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const request = JSON.parse(key);
      void previews(
        request.ast,
        request.contexts,
        controller.signal,
        request.formulaOptions ?? undefined,
      ).then(
        (results) => {
          if (!controller.signal.aborted) setResponse({ key, results, error: "", loading: false });
        },
        (error) => {
          if (!controller.signal.aborted)
            setResponse({ key, results: [], error: error.message, loading: false });
        },
      );
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, previews, state]);
  return response.key === key
    ? response
    : { results: [], error: "", loading: Boolean(ast && contexts.length) };
}
