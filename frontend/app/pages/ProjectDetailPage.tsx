import { projectOptionLabel } from "../domain/project-information";
import { ProjectInformationForm } from "../components/projects/ProjectInformationForm";
import { ProjectOverviewSection } from "../components/projects/ProjectOverviewSection";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Menu,
  MenuItem,
  Grid,
  IconButton,
  Paper,
  Stack,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import AddRounded from "@mui/icons-material/AddRounded";
import DoneRounded from "@mui/icons-material/DoneRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined";
import FunctionsRounded from "@mui/icons-material/FunctionsRounded";
import SettingsRounded from "@mui/icons-material/SettingsRounded";
import { useKkv } from "../context/kkv-context";
import { useI18n, useLocalizedState } from "../i18n/i18n-context";
import {
  calendarValue,
  defaultMonthlyColumnId,
  effectiveMonthlySummaryMetricId,
  projectFieldsForProject,
  projectTemplateForProject,
  monthlyFieldsForProject,
  monthlyFieldAllowsColumn,
  monthlyFieldColumns,
  monthlyFieldHasFormula,
  projectMonthlyFieldConfig,
  isNumericValue,
  numericValueNotes,
  projectsForYear,
  resolveSummaryColumnFormula,
} from "../domain/metadata";
import type { MonthlyValue, NumericValue, ProjectFieldDefinition } from "../domain/types";
import { isLibraryField, isProjectOwnedField } from "../domain/field-ownership";
import { DynamicProjectFields } from "../components/dynamic-fields/DynamicProjectFields";
import { TableWorkspace } from "../components/table-workspace/TableWorkspace";
import { CalculationReader as FormulaEngine } from "../services/calculation-reader";
import {
  buildFormulaHoverContent,
  useFormulaHoverCard,
} from "../components/formula-hover/useFormulaHoverCard";
import { formulaErrorLabel } from "../domain/field-labels";
import { FieldValueDisplay } from "../components/dynamic-fields/FieldValueDisplay";
import { TypedFieldInput } from "../components/dynamic-fields/TypedFieldInput";
import { fieldInputWidth } from "../domain/field-behavior";
import { ProjectFieldManagerDrawer } from "../components/projects/ProjectFieldManagerDrawer";
import { MonthlyFieldManagerDialog } from "../components/projects/MonthlyFieldManagerDialog";
import { astToBusinessExpression } from "../formula/ast-utils";
import { formatMonthRange } from "../utils/month-range";
import { FormulaConfigPage, type FormulaQuickEditorContext } from "./FormulaConfigPage";
import {
  SummaryFormulaEditor,
  type SummaryFormulaTarget,
} from "../components/summary-config/SummaryConfigTab";
import { ProjectChartsPanel } from "../components/charts/ProjectChartsPanel";
import { projectChartsVisible } from "../domain/ui-features";
import {
  ProjectDocumentButton,
  ProjectDocuments,
  type DocumentAttachmentTarget,
} from "../components/projects/ProjectDocuments";
import { useProjectDocuments } from "../components/projects/useProjectDocuments";
import {
  projectDocumentTargetKey,
  type ProjectDocumentLink,
  type ProjectDocumentTarget,
} from "../services/project-documents-api";

import { useToast } from "../context/toast-context";
import {
  parseMonthlyClipboardValue,
  readMonthlyClipboard,
  writeMonthlyClipboard,
} from "../domain/monthly-clipboard";
import { translateMonth, translateUi } from "../i18n/ui-translate";

type MonthlyEdit = Pick<MonthlyValue, "fieldId" | "month" | "columnId" | "value">;
type FormulaCell = Pick<FormulaQuickEditorContext, "fieldId" | "columnId" | "month">;

export type ProjectDetailSection = "overview" | "info" | "monthly" | "charts" | "documents";

export function ProjectDetailPage({
  projectId,
  section,
  onBack,
  onSelectProject,
  onSectionChange,
}: {
  projectId: string;
  section: ProjectDetailSection;
  onBack: () => void;
  onSelectProject: (projectId: string) => void;
  onSectionChange: (section: ProjectDetailSection) => void;
}) {
  const { state, saving, dirty, syncError, updateState, saveProject, saveChanges } = useKkv();
  const displayState = useLocalizedState(state);
  const { t, monthLabel } = useI18n();
  const [editing, setEditing] = useState(false);
  const [managingFields, setManagingFields] = useState(false);
  const [managingMonthlyFields, setManagingMonthlyFields] = useState(false);
  const [selectedMonthlyFieldCode, setSelectedMonthlyFieldCode] = useState<string>();
  const [quickFormulaCell, setQuickFormulaCell] = useState<FormulaCell>();
  const [quickSummaryFormula, setQuickSummaryFormula] = useState<SummaryFormulaTarget>();
  const [documentTarget, setDocumentTarget] = useState<DocumentAttachmentTarget>();
  const tab = section === "charts" && !projectChartsVisible ? "overview" : section;
  const projects = projectsForYear(displayState);
  const project = projects.find((item) => item.id === projectId) ?? projects[0];
  const rawProject =
    projectsForYear(state).find((item) => item.id === project?.id) ?? project;
  const documentLibrary = useProjectDocuments(project?.id, project?.version);
  const documentCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const document of documentLibrary.items) {
      for (const link of document.links) {
        const key = projectDocumentTargetKey(link);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    return counts;
  }, [documentLibrary.items]);
  const engine = useMemo(() => new FormulaEngine(displayState), [displayState]);
  if (!project)
    return (
      <Stack spacing={2}>
        <Box>
          <Typography variant="h4">{t("projects.title")}</Typography>
          <Typography color="text.secondary">
            {t("app.yearPrefix", { year: state.selectedYear })}
          </Typography>
        </Box>
        <Card variant="outlined">
          <CardContent>
            <Typography variant="h6">
              {t("table.emptyYearTitle", { year: state.selectedYear })}
            </Typography>
            <Typography color="text.secondary">{t("projects.emptyYearDesc")}</Typography>
          </CardContent>
        </Card>
      </Stack>
    );
  const fields = monthlyFieldsForProject(displayState, project.id);
  const detailProjectFields = projectFieldsForProject(displayState, project.id);
  const attachmentCount = (target: ProjectDocumentTarget) =>
    documentCounts.get(projectDocumentTargetKey(target)) ?? 0;
  const fieldAttachment = (fieldId: string, label: string) => (
    <ProjectDocumentButton
      count={attachmentCount({ fieldId })}
      label={label}
      onClick={() => setDocumentTarget({ fieldId, label })}
    />
  );
  const documentLinkLabel = (link: ProjectDocumentLink) => {
    const field =
      fields.find((item) => item.id === link.fieldId) ??
      detailProjectFields.find((item) => item.id === link.fieldId) ??
      displayState.fieldDefinitions.find((item) => item.id === link.fieldId);
    const column = displayState.monthlyColumns.find((item) => item.id === link.columnId);
    return [
      field?.label ?? translateUi("Chỉ tiêu đã ẩn hoặc xóa"),
      column?.label,
      link.month && monthLabel(link.month),
    ]
      .filter(Boolean)
      .join(" · ");
  };
  const evaluationMonth = state.periods.at(-1)?.month ?? 12;
  const actualColumn = defaultMonthlyColumnId(state);
  const values = Object.fromEntries(
    detailProjectFields.map((field) => {
      const result = engine.calculate(
        project.id,
        field.id,
        state.selectedYear,
        evaluationMonth,
        field.formula?.columnId ?? actualColumn,
      );
      return [field.id, result.value.kind === "scalar" ? result.value.value : null] as const;
    }),
  );
  const projectFormulaExpressions = Object.fromEntries(
    detailProjectFields.map((field) => [
      field.id,
      engine.formulaExpression(
        project.id,
        field.id,
        state.selectedYear,
        evaluationMonth,
        field.formula?.columnId ?? actualColumn,
      ),
    ]),
  );
  const valueNotes = Object.fromEntries(
    detailProjectFields.map((field) => {
      const stored = state.fieldValues.find(
        (item) => item.projectId === project.id && item.fieldId === field.id,
      )?.value;
      return [field.id, numericValueNotes(stored)] as const;
    }),
  );
  const updateProject = (patch: Partial<typeof project>) => {
    void saveProject(project.id, patch).catch(() => undefined);
  };
  const updateValue = (code: string, value: unknown) =>
    updateState((current) => {
      const exists = current.fieldValues.some(
        (item) => item.projectId === project.id && item.fieldId === code,
      );
      return {
        ...current,
        fieldValues: exists
          ? current.fieldValues.map((item) =>
              item.projectId === project.id && item.fieldId === code
                ? {
                    ...item,
                    value: isNumericValue(item.value)
                      ? { ...item.value, numericValue: value as number | null }
                      : value,
                  }
                : item,
            )
          : [...current.fieldValues, { projectId: project.id, fieldId: code, value }],
      };
    });
  const updateValueNotes = (
    code: string,
    patch: Pick<NumericValue, "leftNote"> | Pick<NumericValue, "rightNote">,
  ) =>
    updateState((current) => {
      const existing = current.fieldValues.find(
        (item) => item.projectId === project.id && item.fieldId === code,
      );
      const numericValue = isNumericValue(existing?.value)
        ? existing.value.numericValue
        : typeof existing?.value === "number"
          ? existing.value
          : null;
      const nextValue: NumericValue = {
        ...(isNumericValue(existing?.value) ? existing.value : {}),
        numericValue,
        ...patch,
      };
      return {
        ...current,
        fieldValues: existing
          ? current.fieldValues.map((item) =>
              item === existing ? { ...item, value: nextValue } : item,
            )
          : [...current.fieldValues, { projectId: project.id, fieldId: code, value: nextValue }],
      };
    });
  const updateMonthly = (edits: MonthlyEdit[]) =>
    updateState((current) => {
      const key = (item: MonthlyValue) =>
        JSON.stringify([item.projectId, item.year, item.fieldId, item.month, item.columnId]);
      const values = new Map(current.monthlyValues.map((item) => [key(item), item]));
      for (const edit of edits) {
        const item = { ...edit, projectId: project.id, year: current.selectedYear };
        if (edit.value == null) values.delete(key(item));
        else values.set(key(item), item);
      }
      return { ...current, monthlyValues: [...values.values()] };
    });

  const setMonthlyFieldVisibility = (fieldId: string, visible: boolean) =>
    updateState((current) => {
      const field = current.fieldDefinitions.find(
        (item) =>
          item.id === fieldId &&
          item.scope === "monthly" &&
          (isLibraryField(item) || isProjectOwnedField(item, project.id)),
      );
      if (!field) return current;
      const existing = projectMonthlyFieldConfig(current, project.id, fieldId);
      const saved = {
        ...existing,
        projectId: project.id,
        fieldId,
        visible,
      };
      return {
        ...current,
        projectMonthlyFieldConfigs: [
          ...current.projectMonthlyFieldConfigs.filter(
            (config) => !(config.projectId === project.id && config.fieldId === fieldId),
          ),
          saved,
        ],
      };
    });

  const openMonthlyFieldManager = (fieldId?: string) => {
    setSelectedMonthlyFieldCode(fieldId);
    setManagingMonthlyFields(true);
  };
  const configureMonthlyFormula = (fieldId: string, columnId?: string, month?: number) => {
    setQuickFormulaCell({ fieldId, columnId, month });
  };
  const configureProjectFormula = (fieldId: string) => {
    setQuickFormulaCell({ fieldId });
  };

  const calculated = (field: ProjectFieldDefinition, month: number, columnId: string) =>
    engine.calculate(project.id, field.id, state.selectedYear, month, columnId);
  const summaryResult = (
    field: ProjectFieldDefinition,
    summaryColumnId: string,
    columnId: string,
  ) => {
    const summaryColumn = state.summaryColumns.find(
      (column) => column.id === summaryColumnId && column.enabled,
    );
    if (!summaryColumn) return null;
    if (summaryColumn.singleColumn) {
      const boundCol = summaryColumn.columnIds[0];
      const fieldCols = monthlyFieldColumns(state, project.id, field.id);
      const displayOnThisRow =
        columnId === boundCol ||
        (!fieldCols.some((c) => c.id === boundCol) && fieldCols[0]?.id === columnId);
      if (!displayOnThisRow || !boundCol) return null;
      const metricId = effectiveMonthlySummaryMetricId(state, project.id, field.id);
      if (!metricId) return null;
      return engine.calculateSummaryColumn(
        project.id,
        summaryColumnId,
        metricId,
        state.selectedYear,
        boundCol,
      );
    }
    if (!monthlyFieldAllowsColumn(state, project.id, field.id, columnId)) return null;
    if (!summaryColumn.columnIds.includes(columnId)) return null;
    const metricId = effectiveMonthlySummaryMetricId(state, project.id, field.id);
    if (!metricId) return null;
    return engine.calculateSummaryColumn(
      project.id,
      summaryColumnId,
      metricId,
      state.selectedYear,
      columnId,
    );
  };
  const summaryFormulaExpression = (
    field: ProjectFieldDefinition,
    summaryColumnId: string,
    columnId: string,
  ) => {
    const summaryColumn = state.summaryColumns.find(
      (column) => column.id === summaryColumnId && column.enabled,
    );
    if (!summaryColumn) return undefined;
    const targetCol = summaryColumn.singleColumn ? summaryColumn.columnIds[0] : columnId;
    if (!targetCol || !summaryColumn.columnIds.includes(targetCol)) return undefined;
    if (summaryColumn.singleColumn) {
      const fieldCols = monthlyFieldColumns(state, project.id, field.id);
      const displayOnThisRow =
        columnId === targetCol ||
        (!fieldCols.some((c) => c.id === targetCol) && fieldCols[0]?.id === columnId);
      if (!displayOnThisRow) return undefined;
    }
    const metricId = effectiveMonthlySummaryMetricId(state, project.id, field.id);
    if (!metricId) return undefined;
    const definition = resolveSummaryColumnFormula(
      state.summaryFormulas,
      summaryColumnId,
      metricId,
      targetCol,
      project.id,
    );
    if (!definition) return undefined;
    const base = astToBusinessExpression(
      definition.formula.ast,
      displayState,
      project.id,
      targetCol,
    );
    return definition.projectId ? `${base} (${translateUi("Công thức riêng")})` : base;
  };
  const summaryFormulaIsOverride = (
    field: ProjectFieldDefinition,
    summaryColumnId: string,
    columnId: string,
  ) => {
    const summaryColumn = state.summaryColumns.find(
      (column) => column.id === summaryColumnId && column.enabled,
    );
    const targetCol = summaryColumn?.singleColumn ? summaryColumn.columnIds[0] : columnId;
    if (!targetCol) return false;
    const metricId = effectiveMonthlySummaryMetricId(state, project.id, field.id);
    if (!metricId) return false;
    return state.summaryFormulas.some(
      (formula) =>
        formula.targetKind === "column" &&
        formula.summaryId === summaryColumnId &&
        formula.metricId === metricId &&
        formula.columnId === targetCol &&
        formula.projectId === project.id,
    );
  };
  const configureSummaryFormula = (summaryColumnId: string, metricId: string, columnId: string) => {
    setQuickSummaryFormula({
      targetKind: "column",
      summaryId: summaryColumnId,
      metricId,
      columnId,
      projectId: project.id,
    });
  };
  const resetSummaryFormula = (summaryColumnId: string, metricId: string, columnId: string) => {
    updateState((current) => ({
      ...current,
      summaryFormulas: current.summaryFormulas.filter(
        (formula) =>
          !(
            formula.targetKind === "column" &&
            formula.summaryId === summaryColumnId &&
            formula.metricId === metricId &&
            formula.columnId === columnId &&
            formula.projectId === project.id
          ),
      ),
    }));
  };

  return (
    <Stack spacing={2}>
      <Stack
        direction={{ xs: "column", md: "row" }}
        sx={{ justifyContent: "space-between", alignItems: { md: "center" }, gap: 1 }}
      >
        <Stack direction="row" sx={{ gap: 1, alignItems: "flex-start", minWidth: 0, flex: 1 }}>
          <Button startIcon={<ArrowBackRounded />} onClick={onBack}>
            {t("detail.backToList")}
          </Button>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="overline" color="text.secondary">
              {t("projects.title")}
            </Typography>
            <Typography variant="h5" sx={{ fontWeight: 750, overflowWrap: "anywhere" }}>
              {project.name}
            </Typography>
            <Typography color="text.secondary">
              {[project.department, project.targetName].filter(Boolean).join(" · ")}
            </Typography>
          </Box>
        </Stack>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1}
          sx={{ alignItems: { sm: "center" }, width: { xs: "100%", md: "auto" } }}
        >
          <Autocomplete
            size="small"
            options={projects}
            value={project}
            getOptionLabel={(option) => option.name}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            filterOptions={(options, params) => {
              const normalize = (v: string) =>
                v
                  .normalize("NFD")
                  .replace(/[\u0300-\u036f]/g, "")
                  .replace(/[đĐ]/g, "d")
                  .toLocaleLowerCase("vi")
                  .trim();
              const query = normalize(params.inputValue);
              return query
                ? options.filter((item) =>
                    normalize(
                      [
                        item.name,
                        item.department,
                        item.targetName,
                        item.targetCode,
                        item.owner,
                        item.strategicMeasure,
                        projectOptionLabel(item),
                      ]
                        .filter(Boolean)
                        .join(" "),
                    ).includes(query),
                  )
                : options;
            }}
            onChange={(_, selected) => {
              if (!selected || selected.id === project.id) return;
              setEditing(false);
              onSelectProject(selected.id);
            }}
            renderOption={(props, option) => {
              const tpl = projectTemplateForProject(state, option.id);
              const subtitle = [
                option.department,
                option.targetName,
                option.targetCode,
                option.owner,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <li {...props} key={option.id}>
                  <Stack
                    direction="row"
                    spacing={1}
                    sx={{
                      width: "100%",
                      alignItems: "center",
                      justifyContent: "space-between",
                      minWidth: 0,
                      py: 0.25,
                    }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 700, lineHeight: 1.35 }}>
                        {option.name}
                      </Typography>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: "block", lineHeight: 1.35 }}
                      >
                        {subtitle || t("detail.noDepartment")}
                      </Typography>
                    </Box>
                    {tpl && (
                      <Chip
                        size="small"
                        variant="outlined"
                        label={tpl.label}
                        sx={{ height: 20, fontSize: 11, flexShrink: 0 }}
                      />
                    )}
                  </Stack>
                </li>
              );
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                label={t("detail.viewingProjectCount", { count: projects.length })}
                placeholder={t("detail.searchProjectPlaceholder")}
              />
            )}
            sx={{ width: { xs: "100%", sm: 390 } }}
          />
          {(tab === "info" || tab === "monthly") && (
            <>
              {(editing || saving || dirty || syncError) && (
                <Chip
                  size="small"
                  variant="outlined"
                  color={
                    syncError
                      ? "error"
                      : saving
                        ? "info"
                        : dirty
                          ? "warning"
                          : "success"
                  }
                  icon={
                    saving ? (
                      <CircularProgress size={12} color="inherit" sx={{ ml: 0.75 }} />
                    ) : !syncError && !dirty ? (
                      <DoneRounded fontSize="small" />
                    ) : undefined
                  }
                  label={
                    syncError
                      ? t("detail.saveError")
                      : saving
                        ? t("common.saving")
                        : dirty
                          ? t("detail.pendingSave")
                          : t("common.saved")
                  }
                  sx={{ whiteSpace: "nowrap" }}
                />
              )}
              {editing ? (
                <Button
                  variant="contained"
                  startIcon={<DoneRounded />}
                  onClick={() => setEditing(false)}
                >
                  {t("detail.done")}
                </Button>
              ) : (
                <Button
                  variant="contained"
                  startIcon={<EditRounded />}
                  onClick={() => setEditing(true)}
                  sx={{ whiteSpace: "nowrap" }}
                >
                  {t("detail.edit")}
                </Button>
              )}
            </>
          )}
        </Stack>
      </Stack>
      <Paper variant="outlined">
        <Tabs
          value={tab}
          onChange={(_, nextSection: ProjectDetailSection) => {
            if (nextSection === "charts" || nextSection === "overview" || nextSection === "documents") {
              setEditing(false);
            }
            onSectionChange(nextSection);
          }}
          variant="scrollable"
          scrollButtons="auto"
        >
          <Tab value="overview" label={t("detail.tabOverview")} />
          <Tab value="info" label={t("detail.tabInfo")} />
          <Tab value="monthly" label={t("detail.tabMonthly")} />
          {projectChartsVisible && <Tab value="charts" label={t("detail.tabCharts")} />}
          <Tab value="documents" label={t("detail.tabDocuments")} />
        </Tabs>
      </Paper>

      {tab === "overview" && (
        <ProjectOverviewSection
          project={project}
          state={displayState}
          values={values}
          valueNotes={valueNotes}
          formulaExpressions={projectFormulaExpressions}
          summaryResult={summaryResult}
          documentLibrary={documentLibrary}
          documentLinkLabel={documentLinkLabel}
          attachmentAction={fieldAttachment}
          onEditInfo={() => {
            setEditing(true);
            onSectionChange("info");
          }}
          onEditMonthly={() => {
            setEditing(true);
            onSectionChange("monthly");
          }}
          onOpenDocumentsTab={() => {
            setEditing(false);
            onSectionChange("documents");
          }}
          monthlyTable={
            <MonthlyDataTable
              editing={false}
              state={displayState}
              projectId={project.id}
              fields={fields}
              calculated={calculated}
              formulaExpression={(field, month, columnId) =>
                engine.formulaExpression(project.id, field.id, state.selectedYear, month, columnId)
              }
              summaryResult={summaryResult}
              summaryFormulaExpression={summaryFormulaExpression}
              summaryFormulaIsOverride={summaryFormulaIsOverride}
              onConfigureSummaryFormula={configureSummaryFormula}
              onResetSummaryFormula={resetSummaryFormula}
              updateMonthly={updateMonthly}
              onManageFields={openMonthlyFieldManager}
              onStartEditingAndManage={() => {
                setEditing(true);
                onSectionChange("monthly");
                openMonthlyFieldManager();
              }}
              onConfigureFormula={configureMonthlyFormula}
              onRemoveField={(fieldId) => setMonthlyFieldVisibility(fieldId, false)}
              attachmentCount={attachmentCount}
              onOpenDocuments={setDocumentTarget}
              height={fields.length > 3 ? "min(560px, calc(100vh - 260px))" : "auto"}
              extraActions={
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<EditRounded fontSize="small" />}
                  onClick={() => {
                    setEditing(true);
                    onSectionChange("monthly");
                  }}
                  sx={{ whiteSpace: "nowrap" }}
                >
                  {translateUi("Sửa dữ liệu 12 tháng")}
                </Button>
              }
            />
          }
        />
      )}

      {tab === "info" && (
        <ProjectInformation
          editing={editing}
          project={editing ? rawProject : project}
          state={editing ? state : displayState}
          values={values}
          valueNotes={valueNotes}
          formulaExpressions={projectFormulaExpressions}
          updateProject={updateProject}
          updateValue={updateValue}
          updateValueNotes={updateValueNotes}
          onManageFields={() => setManagingFields(true)}
          onConfigureFormula={configureProjectFormula}
          attachmentAction={fieldAttachment}
        />
      )}
      {tab === "monthly" && (
        <MonthlyDataTable
          editing={editing}
          state={displayState}
          projectId={project.id}
          fields={fields}
          calculated={calculated}
          formulaExpression={(field, month, columnId) =>
            engine.formulaExpression(project.id, field.id, state.selectedYear, month, columnId)
          }
          summaryResult={summaryResult}
          summaryFormulaExpression={summaryFormulaExpression}
          summaryFormulaIsOverride={summaryFormulaIsOverride}
          onConfigureSummaryFormula={configureSummaryFormula}
          onResetSummaryFormula={resetSummaryFormula}
          updateMonthly={updateMonthly}
          onManageFields={openMonthlyFieldManager}
          onStartEditingAndManage={() => {
            setEditing(true);
            openMonthlyFieldManager();
          }}
          onConfigureFormula={configureMonthlyFormula}
          onRemoveField={(fieldId) => setMonthlyFieldVisibility(fieldId, false)}
          attachmentCount={attachmentCount}
          onOpenDocuments={setDocumentTarget}
        />
      )}
      {projectChartsVisible && tab === "charts" && (
        <ProjectChartsPanel state={displayState} project={project} updateState={updateState} />
      )}
      <ProjectDocuments
        key={project.id}
        projectId={project.id}
        visible={tab === "documents"}
        library={documentLibrary}
        target={documentTarget}
        onCloseTarget={() => setDocumentTarget(undefined)}
        targetLabel={documentLinkLabel}
        savePendingChanges={saveChanges}
      />
      <ProjectFieldManagerDrawer
        open={managingFields}
        state={state}
        projectId={project.id}
        updateState={updateState}
        onClose={() => setManagingFields(false)}
        onAdded={() => setEditing(true)}
        onConfigureFormula={configureProjectFormula}
      />
      <MonthlyFieldManagerDialog
        open={managingMonthlyFields}
        state={state}
        projectId={project.id}
        initialFieldId={selectedMonthlyFieldCode}
        updateState={updateState}
        onClose={() => setManagingMonthlyFields(false)}
        onConfigureFormula={configureMonthlyFormula}
      />
      {quickFormulaCell && (
        <FormulaConfigPage
          quickEditor={{
            projectId: project.id,
            ...quickFormulaCell,
            onClose: () => setQuickFormulaCell(undefined),
          }}
        />
      )}
      {quickSummaryFormula && (
        <SummaryFormulaEditor
          state={state}
          target={quickSummaryFormula}
          updateState={updateState}
          onClose={() => setQuickSummaryFormula(undefined)}
        />
      )}
    </Stack>
  );
}

function ProjectInformation({
  editing,
  project,
  state,
  values,
  valueNotes,
  formulaExpressions,
  updateProject,
  updateValue,
  updateValueNotes,
  onManageFields,
  onConfigureFormula,
  attachmentAction,
}: {
  editing: boolean;
  project: ReturnType<typeof useKkv>["state"]["projects"][number];
  state: ReturnType<typeof useKkv>["state"];
  values: Record<string, unknown>;
  valueNotes: Record<string, Pick<NumericValue, "leftNote" | "rightNote">>;
  formulaExpressions: Record<string, string | undefined>;
  updateProject: (patch: Partial<typeof project>) => void;
  updateValue: (code: string, value: unknown) => void;
  updateValueNotes: (
    code: string,
    patch: Pick<NumericValue, "leftNote"> | Pick<NumericValue, "rightNote">,
  ) => void;
  onManageFields: () => void;
  onConfigureFormula: (fieldId: string) => void;
  attachmentAction: (fieldId: string, label: string) => ReactNode;
}) {
  const { t } = useI18n();
  const detailProjectFields = projectFieldsForProject(state, project.id);
  if (!editing)
    return (
      <ProjectInformationView
        project={project}
        state={state}
        values={values}
        valueNotes={valueNotes}
        formulaExpressions={formulaExpressions}
        onManageFields={onManageFields}
        attachmentAction={attachmentAction}
      />
    );

  return (
    <Stack spacing={2}>
      <ProjectInformationForm state={state} project={project} onChange={updateProject} />
      <Card variant="outlined">
        <CardContent>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            sx={{ justifyContent: "space-between", alignItems: { sm: "center" }, gap: 1, mb: 2 }}
          >
            <Typography variant="h6">{t("detail.projectFieldsHeading")}</Typography>
            <Button
              size="small"
              variant="outlined"
              startIcon={<AddRounded />}
              onClick={onManageFields}
            >
              {t("detail.manageFields")}
            </Button>
          </Stack>
          <DynamicProjectFields
            fields={detailProjectFields}
            values={values}
            valueNotes={valueNotes}
            formulaExpressions={formulaExpressions}
            onChange={updateValue}
            onNotesChange={updateValueNotes}
            onConfigureFormula={onConfigureFormula}
            attachmentAction={attachmentAction}
          />
        </CardContent>
      </Card>
    </Stack>
  );
}

function ProjectInformationView({
  project,
  state,
  values,
  valueNotes,
  formulaExpressions,
  onManageFields,
  attachmentAction,
}: {
  project: ReturnType<typeof useKkv>["state"]["projects"][number];
  state: ReturnType<typeof useKkv>["state"];
  values: Record<string, unknown>;
  valueNotes: Record<string, Pick<NumericValue, "leftNote" | "rightNote">>;
  formulaExpressions: Record<string, string | undefined>;
  onManageFields: () => void;
  attachmentAction: (fieldId: string, label: string) => ReactNode;
}) {
  const { t } = useI18n();
  const { formulaHoverProps, formulaHoverCard } = useFormulaHoverCard();
  const engine = useMemo(() => new FormulaEngine(state), [state]);
  const evaluationMonth = state.periods.at(-1)?.month ?? 12;
  const actualColumn = defaultMonthlyColumnId(state);

  return (
    <>
      <Stack spacing={2}>
        <ProjectInformationForm state={state} project={project} readOnly />
        <Card variant="outlined">
          <CardContent>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              sx={{ justifyContent: "space-between", alignItems: { sm: "center" }, gap: 1, mb: 2 }}
            >
              <Typography
                component="h2"
                variant="h6"
                sx={{ fontSize: "1.25rem", color: "text.primary", fontWeight: 750 }}
              >
                {t("detail.projectFieldsViewHeading")}
              </Typography>
              <Button
                size="small"
                variant="outlined"
                startIcon={<AddRounded />}
                onClick={onManageFields}
              >
                {t("detail.manageFields")}
              </Button>
            </Stack>
            <Grid container spacing={2}>
              {projectFieldsForProject(state, project.id).map((field) => {
                const expression = formulaExpressions[field.id];
                const result = engine.calculate(
                  project.id,
                  field.id,
                  state.selectedYear,
                  evaluationMonth,
                  field.formula?.columnId ?? actualColumn,
                );
                return (
                  <DetailItem
                    key={field.id}
                    label={field.label}
                    action={attachmentAction(field.id, field.label)}
                    value={
                      result.state === "Error" ? (
                        <Typography variant="body2" color="error">
                          {formulaErrorLabel(result.errorCode)}
                        </Typography>
                      ) : (
                        <FieldValueDisplay
                          field={field}
                          value={values[field.id]}
                          notes={valueNotes[field.id]}
                          strong
                        />
                      )
                    }
                    wide={field.displayMode === "richText"}
                    valueProps={formulaHoverProps(() =>
                      buildFormulaHoverContent({
                        formula: expression,
                        result,
                        state,
                        projectId: project.id,
                        resultField: field,
                      }),
                    )}
                    formula={Boolean(expression)}
                  />
                );
              })}
            </Grid>
          </CardContent>
        </Card>
      </Stack>
      {formulaHoverCard}
    </>
  );
}

function DetailItem({
  label,
  value,
  action,
  wide = false,
  valueProps,
  formula = false,
}: {
  label: string;
  value: ReactNode;
  action?: ReactNode;
  wide?: boolean;
  valueProps?: Record<string, unknown>;
  formula?: boolean;
}) {
  useI18n();
  return (
    <Grid size={{ xs: 12, sm: 6, md: wide ? 6 : 3 }}>
      <Box
        sx={{
          height: "100%",
          minHeight: 72,
          px: 1.5,
          py: 1.25,
          bgcolor: "grey.50",
          borderRadius: 1.5,
          border: 1,
          borderColor: "divider",
        }}
      >
        <Stack
          direction="row"
          sx={{ justifyContent: "space-between", alignItems: "center", gap: 0.5 }}
        >
          <Typography
            variant="body2"
            color="text.primary"
            sx={{ minWidth: 0, fontWeight: 700, overflowWrap: "anywhere" }}
          >
            {label}
          </Typography>
          {action}
        </Stack>
        <Box
          {...valueProps}
          sx={{
            mt: 0.5,
            typography: "body1",
            "& .MuiTypography-body2": { fontSize: "inherit" },
            fontWeight: 650,
            overflowWrap: "anywhere",
            cursor: formula ? "help" : undefined,
          }}
        >
          {value == null || value === "" ? "—" : value}
        </Box>
      </Box>
    </Grid>
  );
}

const monthlyInputSelector =
  'input:not([type="hidden"]):not([aria-hidden="true"]), textarea, [role="combobox"]';
const isMonthlyInput = (target: EventTarget | null) =>
  target instanceof Element && Boolean(target.closest(monthlyInputSelector));

function MonthlyDataTable({
  editing,
  state,
  projectId,
  fields,
  calculated,
  formulaExpression,
  summaryResult,
  summaryFormulaExpression,
  summaryFormulaIsOverride,
  onConfigureSummaryFormula,
  onResetSummaryFormula,
  updateMonthly,
  onManageFields,
  onStartEditingAndManage,
  onConfigureFormula,
  onRemoveField,
  attachmentCount,
  onOpenDocuments,
  height = "calc(100vh - 250px)",
  extraActions,
}: {
  editing: boolean;
  state: ReturnType<typeof useKkv>["state"];
  projectId: string;
  fields: ProjectFieldDefinition[];
  calculated: (
    field: ProjectFieldDefinition,
    month: number,
    columnId: string,
  ) => ReturnType<FormulaEngine["calculate"]>;
  formulaExpression: (
    field: ProjectFieldDefinition,
    month: number,
    columnId: string,
  ) => string | undefined;
  summaryResult: (
    field: ProjectFieldDefinition,
    summaryColumnId: string,
    columnId: string,
  ) => ReturnType<FormulaEngine["calculateSummaryColumn"]> | null;
  summaryFormulaExpression: (
    field: ProjectFieldDefinition,
    summaryColumnId: string,
    columnId: string,
  ) => string | undefined;
  summaryFormulaIsOverride: (
    field: ProjectFieldDefinition,
    summaryColumnId: string,
    columnId: string,
  ) => boolean;
  onConfigureSummaryFormula: (summaryColumnId: string, metricId: string, columnId: string) => void;
  onResetSummaryFormula: (summaryColumnId: string, metricId: string, columnId: string) => void;
  updateMonthly: (edits: MonthlyEdit[]) => void;
  onManageFields: (fieldId?: string) => void;
  onStartEditingAndManage: () => void;
  onConfigureFormula: (fieldId: string, columnId?: string, month?: number) => void;
  onRemoveField: (fieldId: string) => void;
  attachmentCount: (target: ProjectDocumentTarget) => number;
  onOpenDocuments: (target: DocumentAttachmentTarget) => void;
  height?: string;
  extraActions?: ReactNode;
}) {
  const { formulaHoverProps, formulaHoverCard, suppressFormulaHover } = useFormulaHoverCard();
  const { showToast } = useToast();
  const [panMode, setPanMode] = useState(false);
  const selectingCells = editing && !panMode;
  type Cell = { row: number; col: number };
  const [selection, setSelection] = useState<{ start: Cell; end: Cell }>({
    start: { row: 0, col: 0 },
    end: { row: 0, col: 0 },
  });
  const [menu, setMenu] = useState<{ cell: Cell; left: number; top: number }>();
  const [summaryMenu, setSummaryMenu] = useState<{
    summaryColumnId: string;
    metricId: string;
    columnId: string;
    isOverride: boolean;
    left: number;
    top: number;
  }>();
  const [details, setDetails] = useState<{ cell: Cell; inputs: boolean }>();
  const tableRef = useRef<HTMLTableElement>(null);
  const dragStart = useRef<Cell | null>(null);
  const hasAnchor = useRef(false);
  const primaryCalendarField = useMemo(
    () => state.fieldDefinitions.find((item) => item.scope === "calendar" && !item.deletedAt),
    [state.fieldDefinitions],
  );
  const rows = fields.flatMap((field) =>
    monthlyFieldColumns(state, projectId, field.id).map((column) => ({ field, column })),
  );
  const rowOrder = JSON.stringify(rows.map(({ field, column }) => [field.id, column.id]));
  useEffect(() => {
    setSelection({ start: { row: 0, col: 0 }, end: { row: 0, col: 0 } });
    hasAnchor.current = false;
    dragStart.current = null;
    setMenu(undefined);
    setDetails(undefined);
  }, [rowOrder, editing]);
  useEffect(() => {
    setPanMode(false);
  }, [editing, projectId]);
  useEffect(() => {
    const clearDrag = () => {
      dragStart.current = null;
    };
    window.addEventListener("pointerup", clearDrag);
    window.addEventListener("pointercancel", clearDrag);
    return () => {
      window.removeEventListener("pointerup", clearDrag);
      window.removeEventListener("pointercancel", clearDrag);
    };
  }, []);
  const rowIndexes = new Map(
    rows.map(({ field, column }, index) => [JSON.stringify([field.id, column.id]), index]),
  );
  const active = rows[selection.end.row] ? selection.end : { row: 0, col: 0 };
  const top = Math.min(selection.start.row, active.row);
  const bottom = Math.min(Math.max(selection.start.row, active.row), rows.length - 1);
  const left = Math.min(selection.start.col, active.col);
  const right = Math.max(selection.start.col, active.col);

  const cellData = ({ row, col }: Cell) => {
    const { field, column } = rows[row];
    const month = state.periods[col].month;
    const expression = formulaExpression(field, month, column.id);
    return {
      field,
      column,
      month,
      expression,
      editable: editing && field.inputMode !== "fixed" && !expression,
    };
  };
  const storedValues = new Map(
    state.monthlyValues
      .filter((item) => item.projectId === projectId && item.year === state.selectedYear)
      .map((item) => [JSON.stringify([item.fieldId, item.columnId, item.month]), item.value]),
  );
  const editValue = (fieldId: string, columnId: string, month: number) =>
    storedValues.get(JSON.stringify([fieldId, columnId, month])) ?? null;

  const choose = (cell: Cell, extend = false) => {
    hasAnchor.current = true;
    setSelection((previous) => ({ start: extend ? previous.start : cell, end: cell }));
  };
  const focusCell = ({ row, col }: Cell, focusInput = false) =>
    requestAnimationFrame(() => {
      const cell = tableRef.current?.querySelector<HTMLElement>(
        '[data-monthly-cell="' + row + ":" + col + '"]',
      );
      const input = focusInput ? cell?.querySelector<HTMLElement>(monthlyInputSelector) : null;
      (input ?? cell)?.focus();
    });
  const openMenu = (cell: Cell, left: number, top: number) => {
    if (
      !editing ||
      cell.row < Math.min(selection.start.row, active.row) ||
      cell.row > bottom ||
      cell.col < Math.min(selection.start.col, active.col) ||
      cell.col > right
    )
      choose(cell);
    setMenu({ cell, left, top });
  };
  const applyMatrix = (matrix: string[][], start: Cell) => {
    const edits: MonthlyEdit[] = [];
    let skipped = 0;
    try {
      matrix.forEach((values, row) =>
        values.forEach((raw, col) => {
          const cell = { row: start.row + row, col: start.col + col };
          if (!rows[cell.row] || !state.periods[cell.col]) {
            skipped++;
            return;
          }
          const { field, column, month, editable } = cellData(cell);
          if (!editable) {
            skipped++;
            return;
          }
          try {
            edits.push({
              fieldId: field.id,
              columnId: column.id,
              month,
              value: parseMonthlyClipboardValue(raw, field),
            });
          } catch (error) {
            throw new Error(
              field.label + " · " + column.label + " · T" + month + ". " + (error as Error).message,
            );
          }
        }),
      );
    } catch (error) {
      showToast((error as Error).message, { severity: "error" });
      return;
    }
    if (edits.length) updateMonthly(edits);
    if (skipped)
      showToast(translateUi("Bỏ qua ") + skipped + translateUi(" ô chỉ đọc hoặc nằm ngoài bảng."), { severity: "warning" });
  };
  const fillRight = () => {
    const matrix = rows.slice(top, bottom + 1).map(({ field, column }) => {
      const month = state.periods[left].month;
      const result = calculated(field, month, column.id);
      const value =
        field.inputMode !== "fixed" && !formulaExpression(field, month, column.id)
          ? editValue(field.id, column.id, month)
          : result.value.kind === "scalar" && result.state !== "Error"
            ? result.value.value
            : null;
      return Array.from({ length: right - left }, () => (value == null ? "" : String(value)));
    });
    applyMatrix(matrix, { row: top, col: left + 1 });
  };
  const handleKeys = (
    event: KeyboardEvent<HTMLTableCellElement>,
    cell: Cell,
    showInput: boolean,
  ) => {
    if (!event.currentTarget.contains(event.target as Node)) return;
    const inEditor = isMonthlyInput(event.target);
    if (!inEditor && event.target !== event.currentTarget) return;
    const arrow = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    }[event.key];
    if (!inEditor && (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))) {
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      openMenu(cell, rect.left, rect.bottom);
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return;
    if (!editing && !arrow) return;
    if (!inEditor && ["Backspace", "Delete"].includes(event.key)) {
      event.preventDefault();
      applyMatrix(
        Array.from({ length: bottom - top + 1 }, () =>
          Array.from({ length: right - left + 1 }, () => ""),
        ),
        { row: top, col: left },
      );
      return;
    }
    if (!inEditor && (event.key === "F2" || event.key === "Enter") && showInput) {
      event.preventDefault();
      focusCell(cell, true);
      return;
    }
    if (inEditor && (event.target as HTMLElement).getAttribute("role") === "combobox") return;
    const columnCount = state.periods.length;
    let next: Cell | undefined;
    if (event.key === "Tab") {
      const index = cell.row * columnCount + cell.col + (event.shiftKey ? -1 : 1);
      if (index >= 0 && index < rows.length * columnCount)
        next = { row: Math.floor(index / columnCount), col: index % columnCount };
    } else if (event.key === "Enter") {
      next = { row: cell.row + (event.shiftKey ? -1 : 1), col: cell.col };
    } else if (!inEditor && arrow) next = { row: cell.row + arrow[0], col: cell.col + arrow[1] };
    if (!next) return;
    event.preventDefault();
    next.row = Math.max(0, Math.min(next.row, rows.length - 1));
    next.col = Math.max(0, Math.min(next.col, columnCount - 1));
    if (inEditor) (document.activeElement as HTMLElement | null)?.blur();
    choose(next, !inEditor && event.shiftKey && Boolean(arrow));
    focusCell(next, event.key === "Tab" || (inEditor && event.key === "Enter"));
  };
  const detailCell =
    details && rows[details.cell.row] && state.periods[details.cell.col]
      ? cellData(details.cell)
      : undefined;
  const detailResult =
    detailCell && calculated(detailCell.field, detailCell.month, detailCell.column.id);
  const detailContent =
    detailCell &&
    detailResult &&
    buildFormulaHoverContent({
      formula: detailCell.expression,
      result: detailResult,
      state,
      projectId,
      resultField: detailCell.field,
    });
  const menuCell =
    menu && rows[menu.cell.row] && state.periods[menu.cell.col] ? cellData(menu.cell) : undefined;
  const { t, monthLabel } = useI18n();
  const summaryColumns = [...state.summaryColumns]
    .filter((column) => column.enabled)
    .sort((first, second) => first.sortOrder - second.sortOrder);
  return (
    <>
      <TableWorkspace
        title={t("detail.tabMonthly")}
        subtitle={
          selectingCells ? t("detail.monthlyEditSubtitle") : t("detail.monthlyPanSubtitle")
        }
        height={height}
        panMode={
          editing
            ? {
                active: panMode,
                onToggle: () => {
                  dragStart.current = null;
                  setPanMode((active) => !active);
                },
              }
            : undefined
        }
        onPanStart={suppressFormulaHover}
        panCellSelector={selectingCells ? "[data-monthly-cell]" : undefined}
        actions={
          editing ? (
            <Button
              size="small"
              variant="outlined"
              startIcon={<SettingsRounded />}
              onClick={() => onManageFields()}
              sx={{ whiteSpace: "nowrap" }}
            >
              {t("detail.manageMonthlyRows")}
            </Button>
          ) : (
            extraActions
          )
        }
      >
        <Table
          ref={tableRef}
          stickyHeader
          size="small"
          sx={{
            minWidth: 1780 + summaryColumns.length * 132,
            "& td, & th": { borderRight: 1, borderColor: "divider", whiteSpace: "nowrap" },
            "& thead th": { bgcolor: "#EAF1F2", color: "#274247" },
          }}
        >
          <TableHead>
            <TableRow>
              <TableCell sx={{ position: "sticky", left: 0, zIndex: 6, minWidth: 220 }}>
                {t("detail.monthlyMetricCol")}
              </TableCell>
              <TableCell sx={{ position: "sticky", left: 220, zIndex: 6, minWidth: 112 }}>
                {t("detail.monthlyDataCol")}
              </TableCell>
              {state.periods.map((period) => (
                <TableCell key={period.month} align="center" sx={{ minWidth: 112 }}>
                  {monthLabel(period.month)}
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                    {String(
                      calendarValue(state, primaryCalendarField?.id ?? "workingDays", period.month) ??
                        "—",
                    )}{" "}
                    {primaryCalendarField?.suffix || t("detail.dayUnit")}
                  </Typography>
                </TableCell>
              ))}
              {summaryColumns.map((summaryColumn, index) => (
                <TableCell
                  key={summaryColumn.id}
                  align="center"
                  sx={{
                    minWidth: 132,
                    bgcolor: "#FFF4D8 !important",
                    borderLeft: index === 0 ? "2px solid" : undefined,
                    borderLeftColor: "warning.light",
                  }}
                >
                  {summaryColumn.label}
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                    {formatMonthRange(
                      summaryColumn.months,
                      state.periods.map((period) => period.month),
                    )}
                  </Typography>
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {fields.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={2 + state.periods.length + summaryColumns.length}
                  sx={{ py: 6, textAlign: "center" }}
                >
                  <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                    {t("detail.emptyMonthlyTitle")}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 2 }}>
                    {t("detail.emptyMonthlyDesc")}
                  </Typography>
                  <Button
                    variant="contained"
                    size="small"
                    startIcon={<AddRounded />}
                    onClick={editing ? () => onManageFields() : onStartEditingAndManage}
                  >
                    {editing ? t("detail.manageMonthlyRows") : t("detail.enableEditAndAddRow")}
                  </Button>
                </TableCell>
              </TableRow>
            )}
            {fields.flatMap((field) => {
              const columns = monthlyFieldColumns(state, projectId, field.id);
              const hasFormula = monthlyFieldHasFormula(state, projectId, field.id);
              return columns.map((column, columnIndex) => (
                <TableRow
                  key={`${field.id}-${column.id}`}
                  sx={{
                    "& > td": {
                      borderTop: columnIndex === 0 ? "2px solid" : undefined,
                      borderTopColor: "primary.light",
                    },
                    bgcolor: hasFormula ? "#F7FAFC" : "white",
                  }}
                >
                  {columnIndex === 0 && (
                    <TableCell
                      rowSpan={columns.length}
                      sx={{
                        position: "sticky",
                        left: 0,
                        zIndex: 3,
                        bgcolor: "white",
                        verticalAlign: "top",
                      }}
                    >
                      <Typography variant="caption" color="primary">
                        {t("detail.rowIndex", { index: field.rowIndex })}
                      </Typography>
                      <Typography variant="body2" sx={{ fontWeight: 750 }}>
                        {field.label}
                      </Typography>
                      {editing && (
                        <Stack direction="row" sx={{ gap: 0.25, mt: 0.5 }}>
                          <Tooltip title={translateUi("Sửa tên, hậu tố, cột và vị trí hàng")}>
                            <IconButton size="small" onClick={() => onManageFields(field.id)}>
                              <EditRounded fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title={translateUi("Cấu hình công thức cho hàng này")}>
                            <IconButton
                              size="small"
                              color="primary"
                              onClick={() => onConfigureFormula(field.id)}
                            >
                              <FunctionsRounded fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title={translateUi("Ẩn hàng khỏi dự án")}>
                            <IconButton size="small" onClick={() => onRemoveField(field.id)}>
                              <VisibilityOffOutlined fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                      )}
                      <Stack direction="row" sx={{ gap: 0.5, mt: 0.5 }}>
                        <Chip
                          size="small"
                          label={
                            hasFormula || field.inputMode === "formula"
                              ? translateUi("Tính tự động")
                              : field.inputMode === "fixed"
                                ? translateUi("Giá trị cố định")
                                : translateUi("Nhập liệu")
                          }
                          color={
                            hasFormula || field.inputMode === "formula" ? "secondary" : "default"
                          }
                          variant="outlined"
                        />
                        {field.suffix && (
                          <Chip size="small" label={field.suffix} variant="outlined" />
                        )}
                      </Stack>
                    </TableCell>
                  )}
                  <TableCell
                    sx={{
                      position: "sticky",
                      left: 220,
                      zIndex: 2,
                      bgcolor: column.role === "actual" ? "#E8F4F0" : "#EEF3FA",
                      color: column.role === "actual" ? "#1F6A57" : "#315A8A",
                      fontWeight: 700,
                    }}
                  >
                    {column.label}
                  </TableCell>
                  {state.periods.map((period, col) => {
                    const result = calculated(field, period.month, column.id);
                    const value = result.value.kind === "scalar" ? result.value.value : null;
                    const expression = formulaExpression(field, period.month, column.id);
                    const editable = editing && field.inputMode !== "fixed" && !expression;
                    const row = rowIndexes.get(JSON.stringify([field.id, column.id]))!;
                    const cell = { row, col };
                    const inSelectedRange =
                      editing &&
                      (top !== bottom || left !== right) &&
                      row >= top &&
                      row <= bottom &&
                      col >= left &&
                      col <= right;
                    const isActive = row === active.row && col === active.col;
                    const showInput = editable && !panMode;
                    const attachmentTarget = {
                      fieldId: field.id,
                      month: period.month,
                      columnId: column.id,
                      label: [field.label, column.label, translateMonth(period.month)].join(" · "),
                    };
                    const count = attachmentCount(attachmentTarget);
                    return (
                      <TableCell
                        key={period.month}
                        data-monthly-cell={row + ":" + col}
                        tabIndex={isActive ? 0 : -1}
                        aria-label={field.label + ", " + column.label + ", " + translateMonth(period.month)}
                        align={field.semanticType === "Number" ? "right" : "left"}
                        onKeyDown={(event) => handleKeys(event, cell, showInput)}
                        onFocus={(event) => {
                          if (!showInput || !event.currentTarget.contains(event.target)) return;
                          if (
                            isMonthlyInput(event.target) &&
                            (!isActive || top !== bottom || left !== right)
                          )
                            choose(cell);
                        }}
                        onPointerDown={(event) => {
                          if (!selectingCells || event.button !== 0) return;
                          dragStart.current = null;
                          if (!event.shiftKey) {
                            if (
                              isMonthlyInput(event.target) &&
                              (top !== bottom || left !== right)
                            )
                              choose(cell);
                            return;
                          }
                          event.stopPropagation();
                          event.preventDefault();
                          const anchor = hasAnchor.current ? selection.start : cell;
                          choose(cell, hasAnchor.current);
                          dragStart.current = anchor;
                          event.currentTarget.focus();
                        }}
                        onClick={(event) => {
                          if (!selectingCells || event.shiftKey || isMonthlyInput(event.target))
                            return;
                          choose(cell);
                          event.currentTarget.focus();
                        }}
                        onPointerEnter={(event) => {
                          if (selectingCells && dragStart.current && event.buttons === 1)
                            setSelection({ start: dragStart.current, end: cell });
                          else if (!event.buttons) dragStart.current = null;
                        }}
                        onPointerUp={(event) => {
                          if (dragStart.current) event.currentTarget.focus();
                          dragStart.current = null;
                        }}
                        onPointerCancel={() => {
                          dragStart.current = null;
                        }}
                        onContextMenu={(event) => {
                          event.preventDefault();
                          openMenu(cell, event.clientX, event.clientY);
                        }}
                        onCopy={(event) => {
                          if (!editing || isMonthlyInput(event.target)) return;
                          event.preventDefault();
                          const values = rows.slice(top, bottom + 1).map(({ field, column }) =>
                            state.periods.slice(left, right + 1).map(({ month }) => {
                              const result = calculated(field, month, column.id);
                              if (
                                field.inputMode === "fixed" ||
                                formulaExpression(field, month, column.id)
                              )
                                return result.value.kind === "scalar" ? result.value.value : null;
                              return editValue(field.id, column.id, month);
                            }),
                          );
                          event.clipboardData.setData("text/plain", writeMonthlyClipboard(values));
                        }}
                        onPaste={(event) => {
                          if (!editing || !event.clipboardData.types.includes("text/plain")) return;
                          const source = event.clipboardData.getData("text/plain");
                          const fromInput = isMonthlyInput(event.target);
                          const isMultiCell = /[\t\r\n]/.test(source);
                          const isFormattedNumber =
                            field.semanticType === "Number" &&
                            /[,.]/.test(source.trim()) &&
                            (source.includes(",") || /\.\d{3}/.test(source));
                          if (fromInput && !isMultiCell && !isFormattedNumber) return;
                          event.preventDefault();
                          if (fromInput && event.target instanceof HTMLElement) event.target.blur();
                          try {
                            applyMatrix(
                              readMonthlyClipboard(source),
                              fromInput ? cell : { row: top, col: left },
                            );
                          } catch (error) {
                            showToast((error as Error).message, { severity: "error" });
                          }
                        }}
                        sx={{
                          bgcolor: inSelectedRange
                            ? "action.selected"
                            : editable
                              ? "white"
                              : "#F6F8F9",
                          "&:focus": editing ? { outline: "none" } : undefined,
                          userSelect: editing && !showInput ? "none" : undefined,
                        }}
                      >
                        <Stack
                          direction="row"
                          sx={{
                            alignItems: "center",
                            justifyContent:
                              field.semanticType === "Number" ? "flex-end" : "flex-start",
                            gap: 0.25,
                          }}
                        >
                          {showInput ? (
                            <TypedFieldInput
                              field={field}
                              value={editValue(field.id, column.id, period.month)}
                              onCommit={(nextValue) =>
                                updateMonthly([
                                  {
                                    fieldId: field.id,
                                    month: period.month,
                                    columnId: column.id,
                                    value: nextValue,
                                  },
                                ])
                              }
                              ariaLabel={translateUi(`${field.label} ${column.label} tháng ${period.month}`)}
                              sx={{ width: fieldInputWidth(field) }}
                            />
                          ) : (
                            <Box
                              {...formulaHoverProps(() =>
                                buildFormulaHoverContent({
                                  formula: expression,
                                  result,
                                  state,
                                  projectId,
                                  resultField: field,
                                }),
                              )}
                              sx={expression && !panMode ? { cursor: "help" } : undefined}
                            >
                              {result.state === "Error" ? (
                                <Typography variant="body2" color="error">
                                  {formulaErrorLabel(result.errorCode)}
                                </Typography>
                              ) : (
                                <FieldValueDisplay
                                  field={field}
                                  value={
                                    editable ? editValue(field.id, column.id, period.month) : value
                                  }
                                />
                              )}
                            </Box>
                          )}
                          {count > 0 && (
                            <ProjectDocumentButton
                              count={count}
                              label={attachmentTarget.label}
                              onClick={() => onOpenDocuments(attachmentTarget)}
                            />
                          )}
                        </Stack>
                      </TableCell>
                    );
                  })}
                  {summaryColumns.map((summaryColumn, index) => {
                    const result = summaryResult(field, summaryColumn.id, column.id);
                    const value = result?.value.kind === "scalar" ? result.value.value : null;
                    const expression = summaryFormulaExpression(field, summaryColumn.id, column.id);
                    const isOverride = summaryFormulaIsOverride(field, summaryColumn.id, column.id);
                    const metricId = effectiveMonthlySummaryMetricId(state, projectId, field.id);
                    const unmappedMetric = !metricId;
                    const targetColId = summaryColumn.singleColumn
                      ? (summaryColumn.columnIds[0] ?? column.id)
                      : column.id;
                    const canOverride =
                      editing &&
                      Boolean(metricId) &&
                      (summaryColumn.singleColumn
                        ? Boolean(summaryColumn.columnIds[0])
                        : monthlyFieldAllowsColumn(state, projectId, field.id, column.id) &&
                          summaryColumn.columnIds.includes(column.id));
                    return (
                      <TableCell
                        key={summaryColumn.id}
                        align={field.semanticType === "Number" ? "right" : "left"}
                        onContextMenu={
                          canOverride && metricId
                            ? (event) => {
                                event.preventDefault();
                                setSummaryMenu({
                                  summaryColumnId: summaryColumn.id,
                                  metricId,
                                  columnId: targetColId,
                                  isOverride,
                                  left: event.clientX,
                                  top: event.clientY,
                                });
                              }
                            : undefined
                        }
                        sx={{
                          bgcolor: isOverride ? "#EAF6F4" : "#FFFBF0",
                          borderLeft: index === 0 ? "2px solid" : undefined,
                          borderLeftColor: "warning.light",
                          fontWeight: 700,
                        }}
                      >
                        {result?.state === "Error" ? (
                          <Typography variant="body2" color="error">
                            {formulaErrorLabel(result.errorCode)}
                          </Typography>
                        ) : unmappedMetric ? (
                          <Tooltip title={translateUi("Hàng này chưa ánh xạ chỉ tiêu bảng tổng hợp. Mở Thêm / quản lý hàng để gán chỉ tiêu nếu muốn tính cột tổng hợp.")}>
                            <Typography
                              component="span"
                              variant="body2"
                              color="text.disabled"
                              sx={{ cursor: "help" }}
                            >
                              —
                            </Typography>
                          </Tooltip>
                        ) : (
                          <Stack
                            direction="row"
                            spacing={0.5}
                            sx={{
                              alignItems: "center",
                              justifyContent:
                                field.semanticType === "Number" ? "flex-end" : "flex-start",
                            }}
                          >
                            {isOverride && (
                              <Chip
                                size="small"
                                color="primary"
                                variant="outlined"
                                label={translateUi("Riêng")}
                                sx={{ height: 18, fontSize: 10, "& .MuiChip-label": { px: 0.6 } }}
                              />
                            )}
                            <Box
                              {...(result && expression
                                ? formulaHoverProps(() =>
                                    buildFormulaHoverContent({
                                      formula: expression,
                                      result,
                                      state,
                                      projectId,
                                      resultField: field,
                                    }),
                                  )
                                : {})}
                              sx={expression ? { cursor: "help" } : undefined}
                            >
                              <FieldValueDisplay field={field} value={value} strong />
                            </Box>
                          </Stack>
                        )}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ));
            })}
          </TableBody>
        </Table>
      </TableWorkspace>
      {formulaHoverCard}
      <Menu
        open={Boolean(menu && menuCell)}
        anchorReference="anchorPosition"
        anchorPosition={menu ? { left: menu.left, top: menu.top } : undefined}
        onClose={() => setMenu(undefined)}
      >
        {menuCell && (
          <MenuItem
            onClick={() => {
              onOpenDocuments({
                fieldId: menuCell.field.id,
                month: menuCell.month,
                columnId: menuCell.column.id,
                label: [menuCell.field.label, menuCell.column.label, translateMonth(menuCell.month)].join(
                  " · ",
                ),
              });
              setMenu(undefined);
            }}
          >{translateUi("Đính kèm tài liệu")}</MenuItem>
        )}
        {menuCell?.expression && [
          <MenuItem
            key="formula"
            onClick={() => {
              if (menu) setDetails({ cell: menu.cell, inputs: false });
              setMenu(undefined);
            }}
          >{translateUi("Xem công thức")}</MenuItem>,
          <MenuItem
            key="inputs"
            onClick={() => {
              if (menu) setDetails({ cell: menu.cell, inputs: true });
              setMenu(undefined);
            }}
          >{translateUi("Xem dữ liệu tham gia")}</MenuItem>,
        ]}
        {editing && menuCell && (
          <MenuItem
            onClick={() => {
              onConfigureFormula(menuCell.field.id, menuCell.column.id, menuCell.month);
              setMenu(undefined);
            }}
          >{translateUi("Cấu hình công thức")}</MenuItem>
        )}
        {editing && right > left && (
          <MenuItem
            onClick={() => {
              fillRight();
              setMenu(undefined);
            }}
          >{translateUi("Điền giá trị sang phải")}</MenuItem>
        )}
      </Menu>
      <Menu
        open={Boolean(summaryMenu)}
        anchorReference="anchorPosition"
        anchorPosition={summaryMenu ? { left: summaryMenu.left, top: summaryMenu.top } : undefined}
        onClose={() => setSummaryMenu(undefined)}
      >
        {summaryMenu && (
          <MenuItem
            onClick={() => {
              onConfigureSummaryFormula(
                summaryMenu.summaryColumnId,
                summaryMenu.metricId,
                summaryMenu.columnId,
              );
              setSummaryMenu(undefined);
            }}
          >
            {summaryMenu.isOverride
              ? translateUi("Sửa công thức riêng của dự án")
              : translateUi("Cấu hình công thức riêng cho dự án này")}
          </MenuItem>
        )}
        {summaryMenu?.isOverride && (
          <MenuItem
            onClick={() => {
              onResetSummaryFormula(
                summaryMenu.summaryColumnId,
                summaryMenu.metricId,
                summaryMenu.columnId,
              );
              setSummaryMenu(undefined);
            }}
          >
            {translateUi("Quay lại công thức chung")}
          </MenuItem>
        )}
      </Menu>
      <Dialog
        open={Boolean(detailContent)}
        onClose={() => setDetails(undefined)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          {detailCell &&
            [detailCell.field.label, detailCell.column.label, translateMonth(detailCell.month)].join(" · ")}
        </DialogTitle>
        <DialogContent dividers>
          <Box
            sx={{
              p: 1.5,
              borderRadius: 1.5,
              bgcolor: "grey.50",
              border: 1,
              borderColor: "divider",
            }}
          >
            <Typography
              variant="overline"
              color="text.secondary"
              sx={{ display: "block", lineHeight: 1.4, mb: 0.5 }}
            >
              {translateUi("Công thức")}
            </Typography>
            <Typography sx={{ overflowWrap: "anywhere", fontWeight: 550 }}>
              {detailContent?.formula}
            </Typography>
          </Box>
          {detailContent?.result !== undefined && (
            <Stack
              direction="row"
              sx={{
                mt: 1.5,
                justifyContent: "space-between",
                alignItems: "center",
                px: 0.5,
              }}
            >
              <Typography variant="body2" color="text.secondary">
                {translateUi("Kết quả")}
              </Typography>
              <Typography variant="subtitle1" sx={{ fontWeight: 750, color: "primary.dark" }}>
                {detailContent.result}
              </Typography>
            </Stack>
          )}
          {details?.inputs && (
            <Stack spacing={1} sx={{ mt: 2 }}>
              <Typography variant="subtitle2">{translateUi("Dữ liệu tham gia")}</Typography>
              {detailContent?.inputs?.map((input) => (
                <Stack
                  key={input.key}
                  direction="row"
                  sx={{
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 1.5,
                    py: 0.75,
                    px: 1,
                    borderRadius: 1,
                    bgcolor: "grey.50",
                  }}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {input.label}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {input.context}
                    </Typography>
                  </Box>
                  <Typography variant="body2" sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                    {input.value}
                  </Typography>
                </Stack>
              ))}
              {!detailContent?.inputs?.length && (
                <Typography color="text.secondary">{translateUi("Không có dữ liệu tham chiếu.")}</Typography>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDetails(undefined)}>{translateUi("Đóng")}</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
