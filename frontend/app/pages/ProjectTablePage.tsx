import { ProjectFilters, useProjectFiltering } from "../components/projects/ProjectFilters";
import { projectInformationLabel } from "../domain/project-information";
import { useCalculationScope } from "../context/kkv-context";
import { useMemo, useState } from "react";
import {
  Box,
  Button,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded";
import AttachFileRounded from "@mui/icons-material/AttachFileRounded";
import { useKkv } from "../context/kkv-context";
import { useToast } from "../context/toast-context";
import { useI18n, useLocalizedState } from "../i18n/i18n-context";
import { workspaceApi, type SummaryTableExportOptions } from "../services/workspace-api";
import { ExportSummaryDialog } from "../components/projects/ExportSummaryDialog";
import { QuickProjectDocumentsDialog } from "../components/projects/QuickProjectDocumentsDialog";
import {
  buildProjectFieldColumns,
  calendarValue,
  defaultMonthlyColumnId,
  monthlyFieldsForProject,
  monthlyFieldAllowsColumn,
  effectiveMonthlySummaryMetricId,
  numericValueNotes,
  projectFieldsForSummaryColumn,
  resolveSummaryColumnFormula,
  richTextToPlainText,
  summaryMetricAsField,
} from "../domain/metadata";
import { CalculationReader as FormulaEngine } from "../services/calculation-reader";
import { TableWorkspace } from "../components/table-workspace/TableWorkspace";
import {
  buildFormulaHoverContent,
  useFormulaHoverCard,
} from "../components/formula-hover/useFormulaHoverCard";
import type {
  ProjectFieldDefinition,
  SummaryColumnDefinition,
  SummaryProjectColumnDefinition,
} from "../domain/types";
import { formulaErrorLabel } from "../domain/field-labels";
import { FieldValueDisplay } from "../components/dynamic-fields/FieldValueDisplay";
import { astToBusinessExpression } from "../formula/ast-utils";
import { translateUi } from "../i18n/ui-translate";

interface ProjectTableModel {
  rows: number[];
  monthlyFields: ProjectFieldDefinition[];
  monthlyFieldsByRow: Map<number, ProjectFieldDefinition[]>;
  monthlyFieldsByRowAndColumn: Map<string, ProjectFieldDefinition[]>;
  projectFieldsByColumnId: Map<string, ProjectFieldDefinition[]>;
}

const rowColors = ["#FFFFFF", "#FAFCFC", "#F5F9F9"];
const projectNameWidth = 320;
const strategicMeasureWidth = 190;
const departmentWidth = 150;
const targetNameWidth = 240;
const descriptionWidth = 280;
const projectFieldWidth = 156;
const monthlyMetricWidth = 210;
const frozenProjectWidth = projectNameWidth;
const primaryHeaderHeight = 46;

export function ProjectTablePage({
  onOpenProject,
  onManageProjects,
}: {
  onOpenProject: (projectId: string) => void;
  onManageProjects: () => void;
}) {
  const { state: rawState } = useKkv();
  const state = useLocalizedState(rawState);
  const { t, monthLabel } = useI18n();
  const { showToast } = useToast();
  const [exporting, setExporting] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [collapseInfoColumns, setCollapseInfoColumns] = useState(false);
  const [quickDocsProjectId, setQuickDocsProjectId] = useState<string | null>(null);
  const { formulaHoverProps, formulaHoverCard, suppressFormulaHover } = useFormulaHoverCard();
  const filtering = useProjectFiltering(state, "table");
  const { allProjects, projects, hasFilters: hasActiveFilters } = filtering;
  const filteredProjectIds = useMemo(() => projects.map((project) => project.id), [projects]);
  const exportExcel = async (options: Required<SummaryTableExportOptions>) => {
    if (exporting) return;
    setExporting(true);
    try {
      const { blob, fileName } = await workspaceApi.exportSummaryTable(
        state.selectedYear,
        hasActiveFilters ? filteredProjectIds : undefined,
        options,
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setExportDialogOpen(false);
      showToast(
        options.mode === "zip" ? t("table.exportZipSuccess") : t("table.exportXlsxSuccess"),
      );
    } catch (error) {
      showToast((error as Error).message, { severity: "error" });
    } finally {
      setExporting(false);
    }
  };
  useCalculationScope(filteredProjectIds);
  const engine = useMemo(
    () => new FormulaEngine(state, { filteredProjectIds }),
    [filteredProjectIds, state],
  );
  const visibleInfoRoles = useMemo(() => {
    if (collapseInfoColumns) {
      return {
        strategicMeasureId: false,
        departmentId: false,
        targetName: false,
        description: false,
      };
    }
    const visible = new Set(
      state.projectInformationFields.filter((f) => f.visible).map((f) => f.id),
    );
    return {
      strategicMeasureId: visible.has("strategicMeasureId"),
      departmentId: visible.has("departmentId"),
      targetName: visible.has("targetName"),
      description: visible.has("description"),
    };
  }, [collapseInfoColumns, state.projectInformationFields]);
  const primaryCalendarField = useMemo(
    () => state.fieldDefinitions.find((item) => item.scope === "calendar" && !item.deletedAt),
    [state.fieldDefinitions],
  );
  const summaryProjectColumns = useMemo(
    () =>
      collapseInfoColumns ? [] : state.summaryProjectColumns.filter((column) => column.enabled),
    [collapseInfoColumns, state.summaryProjectColumns],
  );
  const projectFieldColumns = useMemo(
    () => buildProjectFieldColumns(summaryProjectColumns, state.columnGroups),
    [state.columnGroups, summaryProjectColumns],
  );
  const orderedProjectColumns = useMemo(
    () =>
      projectFieldColumns.flatMap((column) =>
        column.kind === "field" ? [column.field] : column.children,
      ),
    [projectFieldColumns],
  );
  const sortedMonthlyColumns = useMemo(
    () => [...state.monthlyColumns].sort((a, b) => a.sortOrder - b.sortOrder),
    [state.monthlyColumns],
  );
  const summaryColumnsById = useMemo(
    () =>
      new Map(
        state.summaryColumns.map((summary) => [
          summary.id,
          sortedMonthlyColumns.filter((column) => summary.columnIds.includes(column.id)),
        ]),
      ),
    [sortedMonthlyColumns, state.summaryColumns],
  );
  const columnsForSummary = (summary: SummaryColumnDefinition) =>
    summaryColumnsById.get(summary.id) ?? [];
  const summaryColumns = useMemo(
    () =>
      state.summaryColumns
        .filter((item) => item.enabled && (summaryColumnsById.get(item.id)?.length ?? 0) > 0)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [state.summaryColumns, summaryColumnsById],
  );
  const summaryRows = useMemo(
    () =>
      state.summaryRows.filter((item) => item.enabled).sort((a, b) => a.sortOrder - b.sortOrder),
    [state.summaryRows],
  );
  const valueNotesByProjectField = useMemo(
    () =>
      new Map(
        state.fieldValues.map((item) => [
          `${item.projectId}|${item.fieldId}`,
          numericValueNotes(item.value),
        ]),
      ),
    [state.fieldValues],
  );
  const projectTableModels = useMemo(() => {
    const models = new Map<string, ProjectTableModel>();
    allProjects.forEach((project) => {
      const monthlyFields = monthlyFieldsForProject(state, project.id);
      const projectFieldsByColumnId = new Map<string, ProjectFieldDefinition[]>();
      orderedProjectColumns.forEach((column) => {
        const fields = projectFieldsForSummaryColumn(state, project.id, column.id);
        projectFieldsByColumnId.set(column.id, fields);
      });

      const monthlyFieldsByRow = new Map<number, ProjectFieldDefinition[]>();
      const monthlyFieldsByRowAndColumn = new Map<string, ProjectFieldDefinition[]>();
      monthlyFields.forEach((field) => {
        const rowFields = monthlyFieldsByRow.get(field.rowIndex) ?? [];
        rowFields.push(field);
        monthlyFieldsByRow.set(field.rowIndex, rowFields);
        state.monthlyColumns.forEach((column) => {
          if (!monthlyFieldAllowsColumn(state, project.id, field.id, column.id)) return;
          const key = `${field.rowIndex}|${column.id}`;
          const columnFields = monthlyFieldsByRowAndColumn.get(key) ?? [];
          columnFields.push(field);
          monthlyFieldsByRowAndColumn.set(key, columnFields);
        });
      });

      const rows = [...new Set(monthlyFields.map((field) => field.rowIndex))].sort((a, b) => a - b);

      models.set(project.id, {
        rows: rows.length ? rows : [1],
        monthlyFields,
        monthlyFieldsByRow,
        monthlyFieldsByRowAndColumn,
        projectFieldsByColumnId,
      });
    });
    return models;
  }, [allProjects, orderedProjectColumns, state]);
  const notesFor = (projectId: string, fieldId: string) =>
    valueNotesByProjectField.get(`${projectId}|${fieldId}`);
  const projectFieldCell = (
    projectId: string,
    summaryColumn: SummaryProjectColumnDefinition,
    field: ProjectFieldDefinition,
  ) => {
    const evaluationMonth = state.periods.at(-1)?.month ?? 12;
    const evaluationColumn = field.formula?.columnId ?? defaultMonthlyColumnId(state);
    const expression = engine.formulaExpression(
      projectId,
      field.id,
      state.selectedYear,
      evaluationMonth,
      evaluationColumn,
    );
    const result = engine.calculate(
      projectId,
      field.id,
      state.selectedYear,
      evaluationMonth,
      evaluationColumn,
    );
    const value = result.value.kind === "scalar" ? result.value.value : null;
    return (
      <Stack
        spacing={0.25}
        {...formulaHoverProps(() =>
          buildFormulaHoverContent({
            formula: expression,
            result,
            state,
            projectId,
            resultField: field,
          }),
        )}
        sx={expression ? { cursor: "help" } : undefined}
      >
        {result.state === "Error" ? (
          <Typography variant="body2" color="error">
            {formulaErrorLabel(result.errorCode)}
          </Typography>
        ) : (
          <FieldValueDisplay
            field={field}
            value={value}
            notes={notesFor(projectId, field.id)}
            compactRichText
          />
        )}
        {field.label !== summaryColumn.label ? (
          <Typography
            variant="caption"
            color="text.secondary"
            title={translateUi(`Trường riêng của dự án: ${field.label}`)}
            sx={{ display: "block", whiteSpace: "normal", lineHeight: 1.25 }}
          >
            {field.label}
          </Typography>
        ) : null}
      </Stack>
    );
  };
  const projectCell = (projectId: string, column: SummaryProjectColumnDefinition) => {
    const fields = projectTableModels.get(projectId)?.projectFieldsByColumnId.get(column.id) ?? [];
    if (!fields.length)
      return (
        <Typography variant="caption" color="text.disabled">
          {t("common.unassigned")}
        </Typography>
      );
    return (
      <Stack spacing={1}>
        {fields.map((field) => (
          <Box key={field.id}>{projectFieldCell(projectId, column, field)}</Box>
        ))}
      </Stack>
    );
  };
  const metricsForRow = (projectId: string, rowIndex: number, columnId?: string) => {
    const model = projectTableModels.get(projectId);
    if (!model) return [];
    return columnId
      ? (model.monthlyFieldsByRowAndColumn.get(`${rowIndex}|${columnId}`) ?? [])
      : (model.monthlyFieldsByRow.get(rowIndex) ?? []);
  };
  const rowsForProject = (projectId: string) => projectTableModels.get(projectId)?.rows ?? [1];
  const calculatedValue = (projectId: string, fieldId: string, month: number, columnId: string) =>
    engine.calculate(projectId, fieldId, state.selectedYear, month, columnId);
  const monthCell = (projectId: string, month: number, columnId: string, rowIndex: number) => (
    <Stack spacing={0.75}>
      {metricsForRow(projectId, rowIndex, columnId).map((field) => {
        const result = calculatedValue(projectId, field.id, month, columnId);
        const value = result.value.kind === "scalar" ? result.value.value : null;
        const expression = engine.formulaExpression(
          projectId,
          field.id,
          state.selectedYear,
          month,
          columnId,
        );
        return (
          <Box
            key={field.id}
            {...formulaHoverProps(() =>
              buildFormulaHoverContent({
                formula: expression,
                result,
                state,
                projectId,
                resultField: field,
              }),
            )}
            sx={expression ? { cursor: "help" } : undefined}
          >
            {result.state === "Error" ? (
              <Typography variant="body2" color="error">
                {formulaErrorLabel(result.errorCode)}
              </Typography>
            ) : (
              <FieldValueDisplay field={field} value={value} />
            )}
          </Box>
        );
      })}
    </Stack>
  );
  const summaryCell = (
    projectId: string,
    summary: SummaryColumnDefinition,
    columnId: string,
    rowIndex: number,
  ) => (
    <Stack spacing={0.75}>
      {(summary.singleColumn
        ? (projectTableModels.get(projectId)?.monthlyFieldsByRow.get(rowIndex) ?? [])
        : metricsForRow(projectId, rowIndex, columnId)
      ).map((field) => {
        const metricId = effectiveMonthlySummaryMetricId(state, projectId, field.id);
        if (!metricId) return <Box key={field.id} sx={{ minHeight: 20 }} />;
        const definition = resolveSummaryColumnFormula(
          state.summaryFormulas,
          summary.id,
          metricId,
          columnId,
          projectId,
        );
        if (!definition) return <Box key={field.id} sx={{ minHeight: 20 }} />;
        const result = engine.calculateSummaryColumn(
          projectId,
          summary.id,
          metricId,
          state.selectedYear,
          columnId,
        );
        const value = result.value.kind === "scalar" ? result.value.value : null;
        const baseExpression = astToBusinessExpression(
          definition.formula.ast,
          state,
          projectId,
          columnId,
        );
        const expression = definition.projectId
          ? `${baseExpression} (${translateUi("Công thức riêng")})`
          : baseExpression;
        return (
          <Box
            key={field.id}
            {...formulaHoverProps(() =>
              buildFormulaHoverContent({
                formula: expression,
                result,
                state,
                projectId,
                resultField: field,
              }),
            )}
            sx={{ cursor: "help" }}
          >
            {result.state === "Error" ? (
              <Typography variant="body2" color="error">
                {formulaErrorLabel(result.errorCode)}
              </Typography>
            ) : (
              <FieldValueDisplay field={field} value={value} strong />
            )}
          </Box>
        );
      })}
    </Stack>
  );

  const monthlyFooterCell = (summaryRowId: string, month: number, columnId: string) => (
    <Stack spacing={0.4}>
      {state.summaryFormulas
        .filter(
          (item) =>
            item.targetKind === "row" &&
            item.summaryId === summaryRowId &&
            item.columnId === columnId,
        )
        .map((definition) => {
          const metric = state.monthlySummaryMetrics.find(
            (item) => item.id === definition.metricId,
          );
          if (!metric) return null;
          const field = summaryMetricAsField(metric);
          const result = engine.calculateSummaryRowAtMonth(
            projects[0]?.id ?? "",
            summaryRowId,
            definition.metricId,
            state.selectedYear,
            month,
            columnId,
          );
          const value = result.value.kind === "scalar" ? result.value.value : null;
          const expression = astToBusinessExpression(
            definition.formula.ast,
            state,
            undefined,
            columnId,
            month,
          );
          return (
            <Box
              key={definition.id}
              {...formulaHoverProps(() =>
                buildFormulaHoverContent({
                  formula: expression,
                  result,
                  state,
                  resultField: field,
                }),
              )}
              sx={{ cursor: "help" }}
            >
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "flex-end",
                  alignItems: "baseline",
                  columnGap: 0.5,
                  rowGap: 0.15,
                  flexWrap: "wrap",
                }}
              >
                <Typography component="span" variant="caption" color="text.secondary">
                  {field.label}
                </Typography>
                {result.state === "Error" ? (
                  <Typography component="span" variant="body2" color="error">
                    {formulaErrorLabel(result.errorCode)}
                  </Typography>
                ) : (
                  <Box component="span" sx={{ whiteSpace: "nowrap" }}>
                    <FieldValueDisplay field={field} value={value} strong />
                  </Box>
                )}
              </Box>
            </Box>
          );
        })}
    </Stack>
  );

  const summaryFooterCell = (
    summaryRowId: string,
    summary: SummaryColumnDefinition,
    columnId: string,
  ) => (
    <Stack spacing={0.4}>
      {state.summaryFormulas
        .filter(
          (item) =>
            item.targetKind === "row" &&
            item.summaryId === summaryRowId &&
            item.columnId === columnId,
        )
        .map((definition) => {
          const metric = state.monthlySummaryMetrics.find(
            (item) => item.id === definition.metricId,
          );
          if (!metric) return null;
          const field = summaryMetricAsField(metric);
          const result = engine.calculateSummaryRowAtSummaryColumn(
            projects[0]?.id ?? "",
            summaryRowId,
            definition.metricId,
            state.selectedYear,
            summary.id,
            columnId,
          );
          const value = result.value.kind === "scalar" ? result.value.value : null;
          const summaryColLabel = translateUi(`Cột ${summary.label}`);
          const hasRelativeMonthStep = (node: unknown): boolean => {
            if (!node || typeof node !== "object") return false;
            const n = node as Record<string, unknown>;
            const period = n.period as { kind?: string } | undefined;
            if (period?.kind === "previous" || period?.kind === "next" || period?.kind === "offset")
              return true;
            if (hasRelativeMonthStep(n.left) || hasRelativeMonthStep(n.right) || hasRelativeMonthStep(n.operand))
              return true;
            if (Array.isArray(n.args) && n.args.some(hasRelativeMonthStep)) return true;
            return false;
          };
          const expression = hasRelativeMonthStep(definition.formula.ast)
            ? astToBusinessExpression(
                definition.formula.ast,
                state,
                undefined,
                columnId,
                summary.months.length
                  ? Math.max(...summary.months)
                  : (state.periods.at(-1)?.month ?? 12),
              )
            : astToBusinessExpression(definition.formula.ast, state, undefined, columnId)
                .replaceAll(translateUi("Từ đầu năm đến hiện tại"), summaryColLabel)
                .replaceAll(translateUi("Từ đầu năm đến tháng này"), summaryColLabel)
                .replaceAll(translateUi("Tháng hiện tại"), summaryColLabel)
                .replaceAll("Từ đầu năm đến hiện tại", summaryColLabel)
                .replaceAll("Từ đầu năm đến tháng này", summaryColLabel)
                .replaceAll("Tháng hiện tại", summaryColLabel);
          return (
            <Box
              key={`${definition.id}-${summary.id}`}
              {...formulaHoverProps(() =>
                buildFormulaHoverContent({
                  formula: expression,
                  result,
                  state,
                  resultField: field,
                }),
              )}
              sx={{ cursor: "help" }}
            >
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "flex-end",
                  alignItems: "baseline",
                  columnGap: 0.5,
                  rowGap: 0.15,
                  flexWrap: "wrap",
                }}
              >
                <Typography component="span" variant="caption" color="text.secondary">
                  {field.label}
                </Typography>
                {result.state === "Error" ? (
                  <Typography component="span" variant="body2" color="error">
                    {formulaErrorLabel(result.errorCode)}
                  </Typography>
                ) : (
                  <Box component="span" sx={{ whiteSpace: "nowrap" }}>
                    <FieldValueDisplay field={field} value={value} strong />
                  </Box>
                )}
              </Box>
            </Box>
          );
        })}
    </Stack>
  );
  const computedMinWidth =
    projectNameWidth +
    (visibleInfoRoles.strategicMeasureId ? strategicMeasureWidth : 0) +
    (visibleInfoRoles.departmentId ? departmentWidth : 0) +
    (visibleInfoRoles.targetName ? targetNameWidth : 0) +
    (visibleInfoRoles.description ? descriptionWidth : 0) +
    orderedProjectColumns.reduce((sum, col) => sum + (col.width ?? projectFieldWidth), 0) +
    monthlyMetricWidth +
    state.periods.length * state.monthlyColumns.length * 112 +
    summaryColumns.reduce((sum, item) => sum + columnsForSummary(item).length * 124, 0);

  return (
    <Stack spacing={2}>
      <Stack
        direction={{ xs: "column", md: "row" }}
        sx={{ justifyContent: "space-between", gap: 1 }}
      >
        <Box>
          <Typography variant="h4">{t("table.title")}</Typography>
          <Typography color="text.secondary">
            {hasActiveFilters
              ? t("table.subtitleFiltered", {
                  shown: projects.length,
                  total: allProjects.length,
                  year: state.selectedYear,
                })
              : t("table.subtitleAll", {
                  total: allProjects.length,
                  year: state.selectedYear,
                })}
          </Typography>
        </Box>
        <Stack direction="row" sx={{ gap: 1, alignItems: "center" }}>
          <Button
            variant="outlined"
            startIcon={<DownloadRounded />}
            disabled={exporting || !projects.length}
            onClick={() => setExportDialogOpen(true)}
          >
            {exporting ? t("table.exporting") : t("table.exportExcel")}
          </Button>
          <Button variant="contained" onClick={onManageProjects}>
            {t("table.manageProjects")}
          </Button>
        </Stack>
      </Stack>
      <ProjectFilters state={state} control={filtering} />
      <TableWorkspace
        title={t("table.workspaceTitle")}
        subtitle={t("table.workspaceSubtitle")}
        height="calc(100vh - 300px)"
        onPanStart={suppressFormulaHover}
        actions={
          <Button
            size="small"
            variant={collapseInfoColumns ? "contained" : "outlined"}
            onClick={() => setCollapseInfoColumns((prev) => !prev)}
            sx={{ whiteSpace: "nowrap" }}
          >
            {collapseInfoColumns
              ? translateUi("Hiện thông tin dự án")
              : translateUi("Thu gọn thông tin dự án")}
          </Button>
        }
      >
        {!projects.length ? (
          <Box
            sx={{
              minHeight: 280,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              py: 6,
              px: 3,
              textAlign: "center",
            }}
          >
            {allProjects.length > 0 && hasActiveFilters ? (
              <>
                <Typography variant="h6">{t("table.emptyFilteredTitle")}</Typography>
                <Typography color="text.secondary" sx={{ mt: 0.75, mb: 2, maxWidth: 460 }}>
                  {t("table.emptyFilteredDesc", {
                    year: state.selectedYear,
                    total: allProjects.length,
                  })}
                </Typography>
                <Button variant="outlined" onClick={filtering.reset}>
                  {t("common.resetFilters")}
                </Button>
              </>
            ) : (
              <>
                <Typography variant="h6">
                  {t("table.emptyYearTitle", { year: state.selectedYear })}
                </Typography>
                <Typography color="text.secondary" sx={{ mt: 0.75, mb: 2, maxWidth: 460 }}>
                  {t("table.emptyYearDesc")}
                </Typography>
                <Button variant="contained" onClick={onManageProjects}>
                  {t("table.openProjectManagement")}
                </Button>
              </>
            )}
          </Box>
        ) : (
        <Table
          stickyHeader
          size="small"
          sx={{
            minWidth: computedMinWidth,
            mb: 1.5,
            "& td, & th": { borderRight: 1, borderColor: "divider" },
            "& thead th": {
              color: "#274247",
              bgcolor: "#EAF1F2",
              whiteSpace: "normal",
              overflowWrap: "break-word",
              wordBreak: "normal",
              lineHeight: 1.3,
            },
            // MUI tự đặt header thường ở z-index 2. Chỉ thay đổi khoảng cách top của
            // hai hàng; không đặt z-index tại đây để tránh ghi đè các ô vừa ghim ngang vừa ghim dọc.
            "& thead tr:first-of-type > th": { top: 0 },
            "& thead tr:nth-of-type(2) > th": { top: primaryHeaderHeight },
            "& tbody td": { py: 0.75, whiteSpace: "nowrap" },
          }}
        >
          <TableHead>
            <TableRow sx={{ height: primaryHeaderHeight }}>
              <TableCell
                rowSpan={2}
                sx={{
                  position: "sticky",
                  left: 0,
                  zIndex: 4,
                  width: projectNameWidth,
                  minWidth: projectNameWidth,
                  maxWidth: projectNameWidth,
                  bgcolor: "#DDEBEC",
                  boxShadow: "2px 0 4px rgba(23,43,48,.08)",
                }}
              >
                {projectInformationLabel(state, "name", "Tên dự án")}
              </TableCell>
              {visibleInfoRoles.strategicMeasureId && (
                <TableCell
                  rowSpan={2}
                  sx={{ width: strategicMeasureWidth, minWidth: strategicMeasureWidth }}
                >
                  {projectInformationLabel(state, "strategicMeasureId", "Định hướng trọng điểm")}
                </TableCell>
              )}
              {visibleInfoRoles.departmentId && (
                <TableCell rowSpan={2} sx={{ width: departmentWidth, minWidth: departmentWidth }}>
                  {projectInformationLabel(state, "departmentId", "Bộ phận")}
                </TableCell>
              )}
              {visibleInfoRoles.targetName && (
                <TableCell rowSpan={2} sx={{ width: targetNameWidth, minWidth: targetNameWidth }}>
                  {projectInformationLabel(state, "targetName", "Sản phẩm/thiết bị áp dụng")}
                </TableCell>
              )}
              {visibleInfoRoles.description && (
                <TableCell rowSpan={2} sx={{ width: descriptionWidth, minWidth: descriptionWidth }}>
                  {projectInformationLabel(state, "description", "Nội dung cải tiến")}
                </TableCell>
              )}
              {projectFieldColumns.map((column) =>
                column.kind === "field" ? (
                  <TableCell
                    key={column.field.id}
                    rowSpan={2}
                    align="center"
                    sx={{
                      width: column.field.width ?? projectFieldWidth,
                      minWidth: column.field.width ?? projectFieldWidth,
                      maxWidth: column.field.width,
                    }}
                  >
                    {column.field.label}
                  </TableCell>
                ) : (
                  <TableCell
                    key={column.group.id}
                    colSpan={column.children.length}
                    align="center"
                    sx={{ bgcolor: "primary.50" }}
                  >
                    {column.group.label}
                  </TableCell>
                ),
              )}
              <TableCell
                rowSpan={2}
                sx={{
                  position: "sticky",
                  left: frozenProjectWidth,
                  zIndex: 4,
                  width: monthlyMetricWidth,
                  minWidth: monthlyMetricWidth,
                  maxWidth: monthlyMetricWidth,
                  bgcolor: "#DDEBEC",
                  boxShadow: "2px 0 4px rgba(23,43,48,.08)",
                }}
              >
                {t("table.monthlyMetricCol")}
              </TableCell>
              {state.periods.map((period) => (
                <TableCell
                  key={period.month}
                  colSpan={state.monthlyColumns.length}
                  align="center"
                  sx={{
                    bgcolor:
                      state.selectedYear === new Date().getFullYear() &&
                      period.month === new Date().getMonth() + 1
                        ? "primary.light"
                        : undefined,
                  }}
                >
                  {monthLabel(period.month)}
                  <Typography
                    component="span"
                    variant="caption"
                    sx={{ ml: 0.5, color: "text.secondary" }}
                  >
                    (
                    {String(
                      calendarValue(state, primaryCalendarField?.id ?? "workingDays", period.month) ??
                        "—",
                    )}{" "}
                    {primaryCalendarField?.suffix || t("detail.dayUnit")})
                  </Typography>
                </TableCell>
              ))}
              {summaryColumns.map((summary) => {
                const subCols = columnsForSummary(summary);
                const isSingle = Boolean(summary.singleColumn && subCols.length === 1);
                return (
                  <TableCell
                    key={summary.id}
                    colSpan={isSingle ? 1 : subCols.length}
                    rowSpan={isSingle ? 2 : 1}
                    align="center"
                    sx={isSingle ? { verticalAlign: "middle", minWidth: 120 } : undefined}
                  >
                    {summary.label}
                  </TableCell>
                );
              })}
            </TableRow>
            <TableRow>
              {projectFieldColumns.flatMap((column) =>
                column.kind === "group"
                  ? column.children.map((field) => (
                      <TableCell
                        key={field.id}
                        align="center"
                        sx={{
                          width: field.width ?? projectFieldWidth,
                          minWidth: field.width ?? projectFieldWidth,
                          maxWidth: field.width,
                        }}
                      >
                        {field.label}
                      </TableCell>
                    ))
                  : [],
              )}
              {state.periods.flatMap((period) =>
                state.monthlyColumns.map((column) => (
                  <TableCell
                    key={`${period.month}-${column.id}`}
                    align="right"
                    sx={{
                      minWidth: 112,
                      bgcolor: column.role === "actual" ? "#E8F4F0" : "#EEF3FA",
                      color: column.role === "actual" ? "#1F6A57" : "#315A8A",
                    }}
                  >
                    {column.label}
                  </TableCell>
                )),
              )}
              {summaryColumns.flatMap((summary) => {
                const subCols = columnsForSummary(summary);
                if (summary.singleColumn && subCols.length === 1) return [];
                return subCols.map((column) => (
                  <TableCell key={`${summary.code}-${column.id}`} align="right">
                    {column.label}
                  </TableCell>
                ));
              })}
            </TableRow>
          </TableHead>
          <TableBody>
            {projects.map((project) => {
              const rows = rowsForProject(project.id);
              return rows.map((rowIndex, rowPosition) => (
                <TableRow
                  key={`${project.id}-${rowIndex}`}
                  sx={{
                    bgcolor: rowColors[rowPosition % rowColors.length],
                    "& > td": {
                      borderTop: rowPosition === 0 ? "2px solid" : undefined,
                      borderTopColor: rowPosition === 0 ? "primary.light" : undefined,
                    },
                  }}
                >
                  {rowPosition === 0 && (
                    <TableCell
                      rowSpan={rows.length}
                      sx={{
                        position: "sticky",
                        left: 0,
                        zIndex: 1,
                        width: projectNameWidth,
                        minWidth: projectNameWidth,
                        maxWidth: projectNameWidth,
                        verticalAlign: "middle",
                        bgcolor: "#FFFFFF",
                        boxShadow: "2px 0 4px rgba(23,43,48,.08)",
                        whiteSpace: "normal",
                        overflow: "hidden",
                        overflowWrap: "anywhere",
                        wordBreak: "break-word",
                      }}
                    >
                      <Button
                        size="small"
                        endIcon={<OpenInNewRounded />}
                        onClick={() => onOpenProject(project.id)}
                        title={project.name}
                        sx={{
                          p: 0,
                          textAlign: "left",
                          justifyContent: "flex-start",
                          fontWeight: 700,
                          lineHeight: 1.4,
                          whiteSpace: "normal",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {project.name}
                      </Button>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: "block" }}
                      >
                        {[project.category, project.improvementItem].filter(Boolean).join(" · ")}
                      </Typography>
                      <Button
                        size="small"
                        variant="text"
                        color="inherit"
                        startIcon={<AttachFileRounded sx={{ fontSize: 15 }} />}
                        onClick={() => setQuickDocsProjectId(project.id)}
                        sx={{
                          mt: 0.5,
                          px: 0.75,
                          py: 0.1,
                          minHeight: 24,
                          fontSize: 12,
                          color: "text.secondary",
                          "&:hover": { color: "primary.main", bgcolor: "action.hover" },
                        }}
                      >
                        {translateUi("Tài liệu")}
                      </Button>
                    </TableCell>
                  )}
                  {rowPosition === 0 && visibleInfoRoles.strategicMeasureId && (
                    <TableCell
                      rowSpan={rows.length}
                      sx={{ width: strategicMeasureWidth, minWidth: strategicMeasureWidth }}
                    >
                      {project.strategicMeasure || "—"}
                    </TableCell>
                  )}
                  {rowPosition === 0 && visibleInfoRoles.departmentId && (
                    <TableCell
                      rowSpan={rows.length}
                      sx={{ width: departmentWidth, minWidth: departmentWidth }}
                    >
                      {project.department || "—"}
                    </TableCell>
                  )}
                  {rowPosition === 0 && visibleInfoRoles.targetName && (
                    <TableCell
                      rowSpan={rows.length}
                      sx={{
                        width: targetNameWidth,
                        minWidth: targetNameWidth,
                        whiteSpace: "normal",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {project.targetName || "—"}
                      {project.targetCode && (
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ display: "block" }}
                        >
                          {project.targetCode}
                        </Typography>
                      )}
                    </TableCell>
                  )}
                  {rowPosition === 0 && visibleInfoRoles.description && (
                    <TableCell
                      rowSpan={rows.length}
                      sx={{
                        width: descriptionWidth,
                        minWidth: descriptionWidth,
                        overflow: "hidden",
                      }}
                    >
                      <Typography
                        variant="body2"
                        noWrap
                        title={richTextToPlainText(project.description)}
                      >
                        {richTextToPlainText(project.description) || "—"}
                      </Typography>
                    </TableCell>
                  )}
                  {rowPosition === 0
                    ? orderedProjectColumns.map((column) => {
                        const mappedField = projectTableModels
                          .get(project.id)
                          ?.projectFieldsByColumnId.get(column.id);
                        return (
                          <TableCell
                            key={column.id}
                            rowSpan={rows.length}
                            align={
                              mappedField?.length &&
                              mappedField.every((field) => field.semanticType === "Number")
                                ? "right"
                                : "left"
                            }
                            sx={{
                              width: column.width ?? projectFieldWidth,
                              minWidth: column.width ?? projectFieldWidth,
                              maxWidth: column.width,
                              overflow: "hidden",
                              verticalAlign: "middle",
                            }}
                          >
                            {projectCell(project.id, column)}
                          </TableCell>
                        );
                      })
                    : null}
                  <TableCell
                    sx={{
                      position: "sticky",
                      left: frozenProjectWidth,
                      zIndex: 1,
                      width: monthlyMetricWidth,
                      minWidth: monthlyMetricWidth,
                      maxWidth: monthlyMetricWidth,
                      bgcolor: rowColors[rowPosition % rowColors.length],
                      boxShadow: "2px 0 4px rgba(23,43,48,.08)",
                      verticalAlign: "middle",
                      whiteSpace: "normal",
                      overflow: "hidden",
                    }}
                  >
                    <Stack spacing={0.75}>
                      {metricsForRow(project.id, rowIndex).map((field) => (
                        <Box key={field.id}>
                          <Typography
                            variant="body2"
                            sx={{
                              fontWeight: 650,
                              lineHeight: 1.3,
                              whiteSpace: "normal",
                              overflowWrap: "break-word",
                              wordBreak: "normal",
                            }}
                          >
                            {field.label}
                            <Typography
                              component="span"
                              variant="caption"
                              color="text.secondary"
                              sx={{ whiteSpace: "normal" }}
                            >
                              {field.suffix ? ` · ${field.suffix}` : ""}
                            </Typography>
                          </Typography>
                        </Box>
                      ))}
                    </Stack>
                  </TableCell>
                  {state.periods.flatMap((period) =>
                    state.monthlyColumns.map((column) => (
                      <TableCell key={`${period.month}-${column.id}`} align="right">
                        {monthCell(project.id, period.month, column.id, rowIndex)}
                      </TableCell>
                    )),
                  )}
                  {summaryColumns.flatMap((summary) =>
                    columnsForSummary(summary).map((column) => (
                      <TableCell key={`${summary.code}-${column.id}`} align="right">
                        {summaryCell(project.id, summary, column.id, rowIndex)}
                      </TableCell>
                    )),
                  )}
                </TableRow>
              ));
            })}
          </TableBody>
          <TableFooter
            sx={{
              "& td": { py: 0.75 },
            }}
          >
            {summaryRows.map((summaryRow) => (
              <TableRow key={summaryRow.id}>
                <TableCell
                  sx={{
                    position: "sticky",
                    left: 0,
                    zIndex: 1,
                    width: projectNameWidth,
                    minWidth: projectNameWidth,
                    maxWidth: projectNameWidth,
                    bgcolor: "#DDEBEC",
                    boxShadow: "2px 0 4px rgba(23,43,48,.08)",
                  }}
                />
                {visibleInfoRoles.strategicMeasureId && (
                  <TableCell sx={{ width: strategicMeasureWidth, minWidth: strategicMeasureWidth }} />
                )}
                {visibleInfoRoles.departmentId && (
                  <TableCell sx={{ width: departmentWidth, minWidth: departmentWidth }} />
                )}
                {visibleInfoRoles.targetName && (
                  <TableCell sx={{ width: targetNameWidth, minWidth: targetNameWidth }} />
                )}
                {visibleInfoRoles.description && (
                  <TableCell sx={{ width: descriptionWidth, minWidth: descriptionWidth }} />
                )}
                {orderedProjectColumns.map((column) => (
                  <TableCell
                    key={`${summaryRow.id}-${column.id}-project-placeholder`}
                    sx={{
                      width: column.width ?? projectFieldWidth,
                      minWidth: column.width ?? projectFieldWidth,
                      maxWidth: column.width,
                      bgcolor: "#DDEBEC",
                    }}
                  />
                ))}
                <TableCell
                  sx={{
                    position: "sticky",
                    left: frozenProjectWidth,
                    zIndex: 1,
                    width: monthlyMetricWidth,
                    minWidth: monthlyMetricWidth,
                    maxWidth: monthlyMetricWidth,
                    bgcolor: "#DDEBEC",
                    color: "text.primary",
                    fontWeight: 800,
                    boxShadow: "2px 0 4px rgba(23,43,48,.08)",
                  }}
                >
                  {summaryRow.label}
                </TableCell>
                {state.periods.flatMap((period) =>
                  state.monthlyColumns.map((column) => (
                    <TableCell
                      key={`${summaryRow.code}-${period.month}-${column.id}`}
                      align="right"
                      sx={{ bgcolor: "#F0F6F6" }}
                    >
                      {summaryRow.showInMonthlyColumns
                        ? monthlyFooterCell(summaryRow.id, period.month, column.id)
                        : null}
                    </TableCell>
                  )),
                )}
                {summaryColumns.flatMap((summary) =>
                  columnsForSummary(summary).map((column) => (
                    <TableCell
                      key={`${summaryRow.code}-${summary.code}-${column.id}`}
                      align="right"
                      sx={{ bgcolor: "#F0F6F6" }}
                    >
                      {summaryRow.summaryColumnIds.includes(summary.id)
                        ? summaryFooterCell(summaryRow.id, summary, column.id)
                        : null}
                    </TableCell>
                  )),
                )}
              </TableRow>
            ))}
          </TableFooter>
        </Table>
        )}
      </TableWorkspace>
      {formulaHoverCard}
      {quickDocsProjectId &&
        (() => {
          const docProject = allProjects.find((item) => item.id === quickDocsProjectId);
          return docProject ? (
            <QuickProjectDocumentsDialog
              project={docProject}
              state={state}
              onClose={() => setQuickDocsProjectId(null)}
              onOpenProject={onOpenProject}
            />
          ) : null;
        })()}
      <ExportSummaryDialog
        open={exportDialogOpen}
        year={state.selectedYear}
        exportedCount={projects.length}
        totalCount={allProjects.length}
        isFiltered={hasActiveFilters}
        exporting={exporting}
        onClose={() => setExportDialogOpen(false)}
        onConfirm={(opts) => void exportExcel(opts)}
      />
    </Stack>
  );
}
