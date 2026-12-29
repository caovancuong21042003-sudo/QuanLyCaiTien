import { ApiError } from "./workspace-api";
import { translateUi } from "../i18n/ui-translate";

export interface LocalizedTextEntry {
  entityType: string;
  entityId: string;
  property: string;
  language: string;
  value: string;
}

export interface LocalizedTextUpsert {
  entityType: string;
  entityId: string;
  property: string;
  value: string;
}

async function requestJson<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      headers: { "Content-Type": "application/json", ...options?.headers },
    });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiError(translateUi("Không kết nối được máy chủ bản dịch."), 0);
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(
      body.detail || translateUi(`Yêu cầu bản dịch thất bại (${response.status}).`),
      response.status,
    );
  }
  return body;
}

export const localizationApi = {
  list: (language = "ja", signal?: AbortSignal) =>
    requestJson<LocalizedTextEntry[]>(
      `/api/localization?${new URLSearchParams({ language })}`,
      { signal },
    ),
  save: (language: string, entries: LocalizedTextUpsert[]) =>
    requestJson<LocalizedTextEntry[]>("/api/localization", {
      method: "PUT",
      body: JSON.stringify({ language, entries }),
    }),
};
