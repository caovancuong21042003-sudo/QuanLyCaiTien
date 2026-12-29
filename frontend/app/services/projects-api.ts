import type { Project } from "../domain/types";
import { translateUi } from "../i18n/ui-translate";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/projects${path}`, {
      ...options,
      headers: { "Content-Type": "application/json", ...options?.headers },
    });
  } catch {
    throw new Error(translateUi("Không kết nối được máy chủ. Hãy kiểm tra backend rồi thử lại."));
  }
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    const errors = Object.values(problem.errors ?? {})
      .flat()
      .join(" ");
    throw new Error(
      problem.detail || errors || translateUi(`Không thể lưu hoặc tải dự án (${response.status}).`),
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

const body = (project: Project) => JSON.stringify(project);

export const projectsApi = {
  list: () => request<Project[]>(""),
  create: (project: Project) => request<Project>("", { method: "POST", body: body(project) }),
  update: (project: Project) =>
    request<Project>(`/${encodeURIComponent(project.id)}`, {
      method: "PUT",
      body: body(project),
    }),
  delete: (project: Project) =>
    request<void>(`/${encodeURIComponent(project.id)}`, {
      method: "DELETE",
      headers: { "If-Match": `"${project.version ?? ""}"` },
    }),
};
