import type { KkvState } from "../domain/types";

export const configurationKeys = [
  "projectCatalogItems",
  "projectInformationFields",
  "chartDefinitions",
  "summaryProjectColumns",
  "columnGroups",
  "monthlySummaryMetrics",
  "summaryColumns",
  "summaryRows",
  "summaryFormulas",
  "monthlyColumns",
  "fieldDefinitions",
  "projectFieldTemplates",
  "projectMonthlyLayouts",
  "projectFieldConfigs",
  "projectMonthlyFieldConfigs",
] as const;
export type ConfigurationData = Pick<KkvState, (typeof configurationKeys)[number]>;
export type ConfigurationDocument = ConfigurationData & {
  version: string;
  summaryInitialized?: boolean;
  chartsInitialized?: boolean;
};
export function configurationData(state: KkvState): ConfigurationData {
  return Object.fromEntries(configurationKeys.map((key) => [key, state[key]])) as ConfigurationData;
}
