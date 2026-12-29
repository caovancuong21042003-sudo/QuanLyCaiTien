import type { KkvState } from "../domain/types";
import { configurationKeys } from "./configuration-api";
import type { WorkspaceChange } from "./workspace-api";

export const businessCollections = [
  "projects",
  ...configurationKeys,
  "fieldValues",
  "monthlyValues",
  "calendarValues",
  "projectFormulaOverrides",
  "formulaOverrides",
] as const;
type Entity = Record<string, unknown>;
export function entityKey(collection: string, entity: Entity): string {
  const parts =
    collection === "fieldValues" ||
    collection === "projectFieldConfigs" ||
    collection === "projectMonthlyFieldConfigs"
      ? ["projectId", "fieldId"]
      : collection === "monthlyValues"
        ? ["projectId", "fieldId", "year", "month", "columnId"]
        : collection === "calendarValues"
          ? ["fieldId", "year", "month"]
          : collection === "projectMonthlyLayouts"
            ? ["projectId"]
            : ["id"];
  return parts.map((key) => String(entity[key] ?? "")).join("|");
}
export function equalData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) || Array.isArray(b))
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, index) => equalData(item, b[index]))
    );
  const left = Object.keys(a)
    .filter((key) => (a as Entity)[key] !== undefined)
    .sort();
  const right = Object.keys(b)
    .filter((key) => (b as Entity)[key] !== undefined)
    .sort();
  return (
    left.length === right.length &&
    left.every(
      (key, index) => key === right[index] && equalData((a as Entity)[key], (b as Entity)[key]),
    )
  );
}
export function workspaceChanges(before: KkvState, after: KkvState): WorkspaceChange[] {
  const result: WorkspaceChange[] = [];
  for (const collection of businessCollections) {
    const old = new Map(
      (before[collection] as unknown as Entity[]).map((entity) => [
        entityKey(collection, entity),
        entity,
      ]),
    );
    const next = new Map(
      (after[collection] as unknown as Entity[]).map((entity) => [
        entityKey(collection, entity),
        entity,
      ]),
    );
    for (const key of new Set([...old.keys(), ...next.keys()]))
      if (!equalData(old.get(key), next.get(key)))
        result.push({
          collection,
          key,
          before: old.get(key) ?? null,
          value: next.get(key) ?? null,
        });
  }
  return result;
}
export function applyChanges(state: KkvState, changes: WorkspaceChange[]): KkvState {
  const result = { ...state };
  for (const change of changes) {
    const items = (result[change.collection] as unknown as Entity[]).filter(
      (entity) => entityKey(change.collection, entity) !== change.key,
    );
    if (change.value != null) items.push(change.value as Entity);
    Object.assign(result, { [change.collection]: items });
  }
  return result;
}
