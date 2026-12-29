import type { KkvState } from "../domain/types";

export type ProjectData = Pick<
  KkvState,
  | "fieldValues"
  | "monthlyValues"
  | "calendarValues"
  | "projectFormulaOverrides"
  | "formulaOverrides"
>;
export type ProjectDataDocument = ProjectData & { version: string };
export const projectData = (state: KkvState): ProjectData => ({
  fieldValues: state.fieldValues,
  monthlyValues: state.monthlyValues,
  calendarValues: state.calendarValues,
  projectFormulaOverrides: state.projectFormulaOverrides,
  formulaOverrides: state.formulaOverrides,
});
