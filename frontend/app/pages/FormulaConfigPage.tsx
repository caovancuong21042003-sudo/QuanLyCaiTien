import { projectOptionLabel } from "../domain/project-information";
import { useEffect, useMemo, useRef, useState } from "react";
import { ProjectWorkspaceBoundary } from "../context/kkv-context";
import { useBackendPreview } from "../services/use-backend-preview";
import { workspaceApi } from "../services/workspace-api";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tabs,
  Tooltip,
  Typography,
} from "@mui/material";
import EditOutlined from "@mui/icons-material/EditOutlined";
import SaveRounded from "@mui/icons-material/SaveRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import { useBlocker, useSearchParams } from "react-router";
import { useKkv } from "../context/kkv-context";
import { useToast } from "../context/toast-context";
import { useI18n, useLocalizedState } from "../i18n/i18n-context";
import type { FormulaDefinition, FormulaOverride, ProjectFormulaOverride } from "../domain/types";
import {
  baseFormulaForProject,
  defaultMonthlyColumnId,
  effectiveMonthlyField,
  effectiveProjectField,
  fieldDefinitionForProject,
  fieldFormulaForColumn,
  monthlyFieldAllowsColumn,
  monthlyFieldsForProject,
  projectFieldsForProject,
  projectTemplateForProject,
  projectsForYear,
  templateFormulaKey,
} from "../domain/metadata";
import { functionCatalog } from "../formula/function-catalog";
import { parseFormula } from "../formula/parser";
import {
  analyzeParentheses,
  completeMissingClosingParentheses,
  diagnoseFormulaAst,
  formulasAreEquivalent,
} from "../formula/formula-validation";
import type { CalculationResult } from "../domain/calculation-result";
import { type FormulaAst, type PeriodSelector } from "../formula/ast";
import {
  astToBusinessExpression,
  formulaToTokens,
  periodLabel,
  periodToSyntax,
  type DisplayToken,
} from "../formula/ast-utils";
import { typeCheck } from "../formula/type-checker";
import {
  FormulaExpressionEditor,
  type FormulaEditorHandle,
} from "../components/formula-builder/FormulaExpressionEditor";
import { FormulaEditorSurface } from "../components/formula-builder/FormulaEditorSurface";
import { MonthlyFormulaPreview } from "../components/formula-builder/MonthlyFormulaPreview";
import { DiscardChangesDialog } from "../components/DiscardChangesDialog";
import { createClientId } from "../utils/id";
import { fieldScopeLabel, formulaErrorLabel, inputModeLabel } from "../domain/field-labels";
import { isNumericSemanticType } from "../domain/field-behavior";
import { FieldValueDisplay } from "../components/dynamic-fields/FieldValueDisplay";
import { replaceFormulaOverrideCoverage } from "../formula/formula-override-utils";
import { isProjectOwnedField } from "../domain/field-ownership";
import { formatMonthApplication, formatMonthRange } from "../utils/month-range";
import { resolveProjectFormulaTargetId } from "../formula/formula-navigation";
import { translateMonth, translateUi } from "../i18n/ui-translate";

type FormulaScope = "default" | "override";
type FormulaEditorMode = "project" | "template";
const SAME_RESULT_COLUMN = "__same_result_column__";

function tokensToExpression(tokens: DisplayToken[]) {
  return {
    internal: tokens
      .map((token) => token.raw)
      .join(" ")
      .trim(),
    business: tokens
      .map((token) => token.label)
      .join(" ")
      .trim(),
  };
}

function normalizeExpression(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function normalizeSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLocaleLowerCase("vi")
    .trim();
}

export interface FormulaQuickEditorContext {
  projectId: string;
  fieldId: string;
  columnId?: string;
  month?: number;
  onClose: () => void;
}

export function FormulaConfigPage({
  quickEditor,
}: {
  quickEditor?: FormulaQuickEditorContext;
} = {}) {
  useI18n();
  const { ready, state } = useKkv();
  const [parameters] = useSearchParams();
  const templateProject =
    parameters.get("mode") === "template"
      ? state.projects.find((p) => p.templateId === parameters.get("templateId"))?.id
      : undefined;
  const projectId =
    quickEditor?.projectId ??
    parameters.get("projectId") ??
    templateProject ??
    state.projects[0]?.id;
  if (!ready)
    return (
      <Box sx={{ p: 3 }}>
        <Typography color="text.secondary">{translateUi("Đang tải cấu hình công thức…")}</Typography>
      </Box>
    );
  if (!projectId) return <Typography sx={{ p: 2 }}>{translateUi("Chưa có dự án để xem thử công thức.")}</Typography>;
  return (
    <ProjectWorkspaceBoundary projectId={projectId}>
      <ReadyFormulaConfigPage
        key={`${state.selectedYear}:${projectId}:${parameters.get("mode")}:${parameters.get("templateId")}`}
        quickEditor={quickEditor}
      />
    </ProjectWorkspaceBoundary>
  );
}

function ReadyFormulaConfigPage({ quickEditor }: { quickEditor?: FormulaQuickEditorContext }) {
  const { state: rawState, updateState, saveChanges } = useKkv();
  const state = useLocalizedState(rawState);
  const { showToast } = useToast();
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const projects = projectsForYear(state);
  const initialEditorMode: FormulaEditorMode = quickEditor
    ? "project"
    : searchParams.get("mode") === "template"
      ? "template"
      : "project";
  const requestedTemplateId = searchParams.get("templateId") ?? "";
  const initialTemplate =
    state.projectFieldTemplates.find((template) => template.id === requestedTemplateId) ??
    state.projectFieldTemplates[0];
  const requestedProjectId = quickEditor?.projectId ?? searchParams.get("projectId") ?? "";
  const initialProjectId = projects.some((project) => project.id === requestedProjectId)
    ? requestedProjectId
    : initialEditorMode === "template"
      ? (projects.find((project) => project.templateId === initialTemplate?.id)?.id ??
        projects[0]?.id ??
        "")
      : (projects[0]?.id ?? "");
  const allTargetFields = state.fieldDefinitions.filter(
    (field) => field.scope !== "calendar" && !field.deletedAt,
  );
  const allFormulaFields = state.fieldDefinitions.filter(
    (field) => field.inputMode === "formula" && !field.deletedAt,
  );
  const belongsToInitialProject = (field: (typeof state.fieldDefinitions)[number]) =>
    field.scope !== "project" || isProjectOwnedField(field, initialProjectId);
  const requestedFieldId = quickEditor?.fieldId ?? searchParams.get("fieldId") ?? "";
  const requestedField = fieldDefinitionForProject(state, initialProjectId, requestedFieldId);
  const initialTemplateTarget =
    initialTemplate?.formulas?.[0]?.fieldId ??
    initialTemplate?.fields[0]?.fieldId ??
    initialTemplate?.projectFields?.[0]?.fieldId;
  const firstTarget =
    initialEditorMode === "template"
      ? ((requestedField?.scope !== "calendar" ? requestedField?.id : undefined) ??
        initialTemplateTarget ??
        allFormulaFields.find(belongsToInitialProject)?.id ??
        allTargetFields.find(belongsToInitialProject)?.id ??
        "")
      : resolveProjectFormulaTargetId(state, initialProjectId, requestedFieldId);
  const firstField = fieldDefinitionForProject(state, initialProjectId, firstTarget);
  const requestedColumnId = quickEditor?.columnId ?? searchParams.get("columnId") ?? "";
  const initialTemplateField = initialTemplate?.fields.find((item) => item.fieldId === firstTarget);
  const initialAllowedColumns =
    firstField?.scope === "monthly"
      ? initialEditorMode === "template" && initialTemplateField?.allowedColumnIds.length
        ? state.monthlyColumns
            .filter((column) => initialTemplateField.allowedColumnIds.includes(column.id))
            .map((column) => column.id)
        : state.monthlyColumns
            .filter((column) =>
              monthlyFieldAllowsColumn(state, initialProjectId, firstField.id, column.id),
            )
            .map((column) => column.id)
      : state.monthlyColumns.map((column) => column.id);
  const initialProjectTemplate =
    initialEditorMode === "template"
      ? initialTemplate
      : projectTemplateForProject(state, initialProjectId);
  const initialTemplateFormulaColumn = initialProjectTemplate?.formulas?.find(
    (item) =>
      item.fieldId === firstTarget &&
      initialAllowedColumns.includes(item.columnId ?? item.formula.columnId ?? ""),
  );
  const initialOverrideColumn = state.formulaOverrides.find(
    (item) =>
      (item.projectId === initialProjectId || !item.projectId) &&
      item.fieldId === firstTarget &&
      item.year === state.selectedYear &&
      initialAllowedColumns.includes(item.columnId),
  )?.columnId;
  const initialColumnId =
    (initialAllowedColumns.includes(requestedColumnId) ? requestedColumnId : undefined) ??
    initialOverrideColumn ??
    (initialTemplateFormulaColumn
      ? (initialTemplateFormulaColumn.columnId ?? initialTemplateFormulaColumn.formula.columnId)
      : undefined) ??
    firstField?.columnFormulas?.find((formula) =>
      initialAllowedColumns.includes(formula.columnId ?? ""),
    )?.columnId ??
    (firstField?.formula?.columnId && initialAllowedColumns.includes(firstField.formula.columnId)
      ? firstField.formula.columnId
      : undefined) ??
    initialAllowedColumns[0] ??
    defaultMonthlyColumnId(state);
  const firstTemplateFormula = initialTemplate?.formulas?.find(
    (item) =>
      item.fieldId === firstTarget &&
      (item.columnId ?? item.formula.columnId) ===
        (firstField?.scope === "monthly" ? initialColumnId : undefined),
  )?.formula;
  const firstTemplateFormulaDisabled = initialTemplate?.disabledFormulaKeys?.includes(
    templateFormulaKey(firstTarget, firstField?.scope === "monthly" ? initialColumnId : undefined),
  );
  const firstBaseDefinition =
    initialEditorMode === "template"
      ? firstTemplateFormulaDisabled
        ? undefined
        : (firstTemplateFormula ?? fieldFormulaForColumn(firstField, initialColumnId))
      : baseFormulaForProject(state, initialProjectId, firstField, initialColumnId);
  const initialOverride =
    quickEditor?.month != null && firstField?.scope === "monthly"
      ? state.formulaOverrides.find(
          (item) =>
            item.projectId === initialProjectId &&
            item.fieldId === firstTarget &&
            item.columnId === initialColumnId &&
            item.year === state.selectedYear &&
            item.months.includes(quickEditor.month!),
        )
      : undefined;
  const firstDefinition = initialOverride?.formula ?? firstBaseDefinition;
  const [target, setTarget] = useState(firstTarget);
  const [resultColumn, setResultColumn] = useState(initialColumnId);
  const [referenceColumn, setReferenceColumn] = useState(SAME_RESULT_COLUMN);
  const [tokens, setTokens] = useState<DisplayToken[]>(() =>
    firstDefinition
      ? formulaToTokens(firstDefinition, state, initialProjectId, initialColumnId)
      : [],
  );
  const [editorRevision, setEditorRevision] = useState(0);
  const [expression, setExpression] = useState(() => tokensToExpression(tokens));
  const [editorBaselineInternal, setEditorBaselineInternal] = useState(
    () => tokensToExpression(tokens).internal,
  );
  const [editorOptionsDirty, setEditorOptionsDirty] = useState(false);
  const [onErrorOption, setOnErrorOption] = useState<"error" | "null" | "zero">(
    () => firstDefinition?.onError ?? "null",
  );
  const [onlyFromStartMonthOption, setOnlyFromStartMonthOption] = useState(
    () => Boolean(firstDefinition?.onlyFromStartMonth),
  );
  const [blankWhenInputsEmptyOption, setBlankWhenInputsEmptyOption] = useState(
    () => Boolean(firstDefinition?.blankWhenInputsEmpty),
  );
  const editorRef = useRef<FormulaEditorHandle>(null);
  const [formulaScope, setFormulaScope] = useState<FormulaScope>(
    initialOverride ? "override" : "default",
  );
  const [editingOverrideId, setEditingOverrideId] = useState<string | null>(
    initialOverride?.id ?? null,
  );
  const [overrideMonths, setOverrideMonths] = useState<number[]>(
    initialOverride?.months ??
      (quickEditor ? state.periods.map((period) => period.month) : [5, 6, 7]),
  );
  const [overrideProjectId, setOverrideProjectId] = useState(initialProjectId);
  const [periodKind, setPeriodKind] = useState<PeriodSelector["kind"]>("current");
  const [periodA, setPeriodA] = useState(1);
  const [periodB, setPeriodB] = useState(6);
  const [selectedMonths, setSelectedMonths] = useState<number[]>([5, 6, 7]);
  const [advanced, setAdvanced] = useState(false);
  const [editorMode, setEditorMode] = useState<FormulaEditorMode>(initialEditorMode);
  const [selectedTemplateId, setSelectedTemplateId] = useState(initialTemplate?.id ?? "");
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [showReferenceDetails, setShowReferenceDetails] = useState(false);
  const [showMonthlySources, setShowMonthlySources] = useState(false);
  const [fieldSearch, setFieldSearch] = useState("");
  const [projectEditorOpen, setProjectEditorOpen] = useState(Boolean(quickEditor));
  const [templateEditorOpen, setTemplateEditorOpen] = useState(false);
  const [discardEditorAction, setDiscardEditorAction] = useState<
    | { kind: "close" | "editTemplate" | "returnToProject" }
    | { kind: "column"; columnId: string }
    | null
  >(null);
  const [saving, setSaving] = useState(false);
  const [templateImpact, setTemplateImpact] = useState<number | "unavailable" | null>(null);
  const [deleteTemplateFormulaOpen, setDeleteTemplateFormulaOpen] = useState(false);
  const [returnToTemplateOverrideId, setReturnToTemplateOverrideId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState(initialProjectId);
  const [month, setMonth] = useState(() => {
    if (quickEditor?.month != null) return quickEditor.month;
    const monthsWithData = state.monthlyValues
      .filter(
        (item) =>
          item.projectId === initialProjectId &&
          item.year === state.selectedYear &&
          item.value != null,
      )
      .map((item) => item.month)
      .sort((a, b) => a - b);
    return monthsWithData[0] ?? state.periods[0]?.month ?? 1;
  });
  const [message, setMessage] = useState<{
    severity: "warning" | "info";
    text: string;
  } | null>(null);

  const configuredMonthlyFieldIds = new Set(
    monthlyFieldsForProject(state, projectId).map((field) => field.id),
  );
  const configuredProjectFieldIds = new Set(
    projectFieldsForProject(state, projectId).map((field) => field.id),
  );
  const selectedTemplate =
    editorMode === "template"
      ? state.projectFieldTemplates.find((template) => template.id === selectedTemplateId)
      : projectTemplateForProject(state, projectId);
  const templateFieldIds = new Set([
    ...(selectedTemplate?.projectFields ?? []).map((item) => item.fieldId),
    ...(selectedTemplate?.fields ?? []).map((item) => item.fieldId),
    ...(selectedTemplate?.formulas ?? []).map((item) => item.fieldId),
  ]);
  // Người dùng nghiệp vụ chỉ thấy các field tháng đã bật cho dự án. Advanced Mode vẫn
  // cho dev truy cập field ẩn/helper để kiểm tra hoặc bảo trì công thức cũ.
  const availableForProject = (field: (typeof state.fieldDefinitions)[number]) => {
    if (field.deletedAt) return false;
    if (field.ownerType === "project" && !isProjectOwnedField(field, projectId)) return false;
    if (editorMode === "template") return templateFieldIds.has(field.id);
    return (
      (field.scope !== "monthly" && field.scope !== "project") ||
      advanced ||
      (field.scope === "monthly"
        ? configuredMonthlyFieldIds.has(field.id)
        : configuredProjectFieldIds.has(field.id)) ||
      field.id === target
    );
  };
  const targetFields = allTargetFields.filter(availableForProject);
  const targetField = fieldDefinitionForProject(state, projectId, target);
  const targetTemplateFormula = selectedTemplate?.formulas?.find(
    (item) =>
      item.fieldId === target &&
      (item.columnId ?? item.formula.columnId) ===
        (targetField?.scope === "monthly" ? resultColumn : undefined),
  )?.formula;
  const targetTemplateFormulaDisabled = selectedTemplate?.disabledFormulaKeys?.includes(
    templateFormulaKey(target, targetField?.scope === "monthly" ? resultColumn : undefined),
  );
  const hasExistingTemplateFormula = Boolean(
    targetTemplateFormula && !targetTemplateFormulaDisabled,
  );
  const targetInSelectedTemplate = Boolean(
    selectedTemplate &&
      targetField &&
      !isProjectOwnedField(targetField, projectId) &&
      (targetField.scope === "monthly"
        ? selectedTemplate.fields.some((item) => item.fieldId === target)
        : selectedTemplate.projectFields?.some((item) => item.fieldId === target)),
  );
  const canEditQuickTemplate = Boolean(
    quickEditor && selectedTemplate && (hasExistingTemplateFormula || targetInSelectedTemplate),
  );
  const impactTemplateId =
    quickEditor && editorMode === "template" && hasExistingTemplateFormula
      ? selectedTemplate?.id
      : undefined;
  const impactColumnId = targetField?.scope === "monthly" ? resultColumn : undefined;
  const targetColumnFormula =
    editorMode === "template"
      ? targetTemplateFormulaDisabled
        ? undefined
        : (targetTemplateFormula ?? fieldFormulaForColumn(targetField, resultColumn))
      : baseFormulaForProject(state, projectId, targetField, resultColumn);
  const templateProjectCount = selectedTemplate
    ? state.projects.filter((project) => project.templateId === selectedTemplate.id).length
    : 0;
  const formulaSourceLabel = targetTemplateFormula
    ? (selectedTemplate?.label ?? translateUi("Công thức mẫu"))
    : selectedTemplate
      ? translateUi(`${selectedTemplate.label} · kế thừa công thức nền`)
      : translateUi("Cấu hình nền");
  const templatePreviewProjects = selectedTemplate
    ? projects.filter((project) => project.templateId === selectedTemplate.id)
    : [];
  const templateProjectIds = new Set(templatePreviewProjects.map((project) => project.id));
  const templatePrivateProjectIds = new Set(
    targetField?.scope === "project"
      ? state.projectFormulaOverrides
          .filter(
            (override) => override.fieldId === target && templateProjectIds.has(override.projectId),
          )
          .map((override) => override.projectId)
      : state.formulaOverrides
          .filter(
            (override) =>
              override.fieldId === target &&
              override.columnId === resultColumn &&
              Boolean(override.projectId && templateProjectIds.has(override.projectId)),
          )
          .map((override) => override.projectId as string),
  );
  const templatePrivateProjectCount = templatePrivateProjectIds.size;
  const templateInheritedProjectCount = Math.max(
    0,
    templateProjectCount - templatePrivateProjectCount,
  );
  useEffect(() => {
    if (quickEditor && editorMode === "template" && !hasExistingTemplateFormula) {
      setTemplateImpact(templateInheritedProjectCount);
      return;
    }
    if (!impactTemplateId) return;
    const controller = new AbortController();
    void workspaceApi
      .templateFormulaImpact(impactTemplateId, target, impactColumnId, controller.signal)
      .then(
        ({ projectCount }) => {
          if (!controller.signal.aborted) setTemplateImpact(projectCount);
        },
        () => {
          if (!controller.signal.aborted) setTemplateImpact("unavailable");
        },
      );
    return () => controller.abort();
  }, [
    editorMode,
    hasExistingTemplateFormula,
    impactColumnId,
    impactTemplateId,
    quickEditor,
    target,
    templateInheritedProjectCount,
  ]);
  const isReadOnlyDefault = formulaScope === "default" && editorMode === "project";
  const allowedResultColumns = (fieldId: string, contextProjectId = projectId) => {
    if (editorMode === "template") {
      const configured = selectedTemplate?.fields.find((item) => item.fieldId === fieldId);
      return configured?.allowedColumnIds.length
        ? state.monthlyColumns
            .filter((column) => configured.allowedColumnIds.includes(column.id))
            .map((column) => column.id)
        : state.monthlyColumns.map((column) => column.id);
    }
    return state.monthlyColumns
      .filter((column) => monthlyFieldAllowsColumn(state, contextProjectId, fieldId, column.id))
      .map((column) => column.id);
  };
  const selectedProject = projects.find((project) => project.id === projectId);
  const columnLabel = (columnId: string) =>
    state.monthlyColumns.find((column) => column.id === columnId)?.label ?? columnId;
  const resolvedReferenceColumn =
    referenceColumn === SAME_RESULT_COLUMN ? resultColumn : referenceColumn;
  const resolvedReferenceColumnLabel = columnLabel(resolvedReferenceColumn);
  const { internal, business } = expression;
  const formulaEditorDirty =
    normalizeExpression(internal) !== normalizeExpression(editorBaselineInternal);
  const hasUnsavedEditorChanges = formulaEditorDirty || editorOptionsDirty;
  const blocker = useBlocker(hasUnsavedEditorChanges);
  const parenthesisAnalysis = useMemo(() => analyzeParentheses(internal), [internal]);
  const completedExpression = useMemo(
    () => completeMissingClosingParentheses(internal),
    [internal],
  );
  const pendingOverrideProjectId = overrideProjectId === "all" ? undefined : overrideProjectId;
  const overlappingMonthlyOverrides =
    formulaScope === "override" && targetField?.scope === "monthly"
      ? state.formulaOverrides.filter(
          (item) =>
            item.id !== editingOverrideId &&
            item.fieldId === target &&
            item.year === state.selectedYear &&
            item.projectId === pendingOverrideProjectId &&
            item.columnId === resultColumn &&
            item.months.some((itemMonth) => overrideMonths.includes(itemMonth)),
        )
      : [];
  const projectOverrides = state.projectFormulaOverrides.filter(
    (item) => item.fieldId === target && item.projectId === projectId,
  );
  const projectMonthlyOverridesForTarget = state.formulaOverrides.filter(
    (item) =>
      item.projectId === projectId &&
      item.fieldId === target &&
      item.columnId === resultColumn &&
      item.year === state.selectedYear,
  );
  const templateFormulaBusiness = targetColumnFormula
    ? astToBusinessExpression(targetColumnFormula.ast, state, projectId, resultColumn)
    : "";
  const storedPrivateMonths = new Set(
    projectMonthlyOverridesForTarget.flatMap((item) => item.months),
  );
  const storedInheritedMonths = state.periods
    .map((period) => period.month)
    .filter((item) => !storedPrivateMonths.has(item));
  const privatelyConfiguredMonths = new Set([
    ...projectMonthlyOverridesForTarget.flatMap((item) => item.months),
    ...(formulaScope === "override" && targetField?.scope === "monthly" ? overrideMonths : []),
  ]);
  const inheritedMonths = state.periods
    .map((period) => period.month)
    .filter((item) => !privatelyConfiguredMonths.has(item));

  const referencePeriod = (): PeriodSelector => {
    if (periodKind === "offset") return { kind: "offset", amount: periodA };
    if (periodKind === "specific") return { kind: "specific", month: periodA };
    if (periodKind === "range")
      return { kind: "range", from: Math.min(periodA, periodB), to: Math.max(periodA, periodB) };
    if (periodKind === "selected") return { kind: "selected", months: selectedMonths };
    return { kind: periodKind } as PeriodSelector;
  };

  const loadEditor = (nextTokens: DisplayToken[], sourceDefinition?: FormulaDefinition | null) => {
    const nextExpression = tokensToExpression(nextTokens);
    setTokens(nextTokens);
    setEditorRevision((current) => current + 1);
    setExpression(nextExpression);
    setEditorBaselineInternal(nextExpression.internal);
    setOnErrorOption(sourceDefinition?.onError ?? "null");
    setOnlyFromStartMonthOption(Boolean(sourceDefinition?.onlyFromStartMonth));
    setBlankWhenInputsEmptyOption(Boolean(sourceDefinition?.blankWhenInputsEmpty));
    setEditorOptionsDirty(false);
    setFieldSearch("");
  };

  const loadDefault = (
    fieldId: string,
    contextProjectId = projectId,
    preferredColumnId = resultColumn,
    contextTemplateId: string | null = editorMode === "template" ? selectedTemplateId : null,
  ) => {
    const field = fieldDefinitionForProject(state, contextProjectId, fieldId);
    const contextTemplate = contextTemplateId
      ? state.projectFieldTemplates.find((template) => template.id === contextTemplateId)
      : undefined;
    const templateField = contextTemplate?.fields.find((item) => item.fieldId === fieldId);
    const allowedColumns =
      field?.scope === "monthly"
        ? contextTemplate
          ? templateField?.allowedColumnIds.length
            ? state.monthlyColumns
                .filter((column) => templateField.allowedColumnIds.includes(column.id))
                .map((column) => column.id)
            : state.monthlyColumns.map((column) => column.id)
          : allowedResultColumns(fieldId, contextProjectId)
        : state.monthlyColumns.map((column) => column.id);
    const nextColumn = allowedColumns.includes(preferredColumnId)
      ? preferredColumnId
      : (field?.columnFormulas?.find((formula) => allowedColumns.includes(formula.columnId ?? ""))
          ?.columnId ??
        allowedColumns[0] ??
        defaultMonthlyColumnId(state));
    const templateKey = templateFormulaKey(
      fieldId,
      field?.scope === "monthly" ? nextColumn : undefined,
    );
    const templateDefinition = contextTemplate?.formulas?.find(
      (item) =>
        item.fieldId === fieldId &&
        item.columnId === (field?.scope === "monthly" ? nextColumn : undefined),
    )?.formula;
    const definition = contextTemplate
      ? contextTemplate.disabledFormulaKeys?.includes(templateKey)
        ? undefined
        : (templateDefinition ?? fieldFormulaForColumn(field, nextColumn))
      : baseFormulaForProject(state, contextProjectId, field, nextColumn);
    setFormulaScope("default");
    setEditingOverrideId(null);
    loadEditor(
      definition ? formulaToTokens(definition, state, contextProjectId, nextColumn) : [],
      definition,
    );
    setResultColumn(nextColumn);
    setReferenceColumn(field?.scope === "monthly" ? SAME_RESULT_COLUMN : nextColumn);
  };

  const selectTarget = (fieldId: string) => {
    setTarget(fieldId);
    loadDefault(fieldId, projectId, resultColumn);
    setShowMonthlySources(false);
    setMonthPickerOpen(false);
    setMessage(null);
  };

  const selectProject = (nextProjectId: string) => {
    if (!quickEditor) {
      const next = new URLSearchParams(searchParams);
      next.set("projectId", nextProjectId);
      setSearchParams(next);
      return;
    }
    const nextTarget = resolveProjectFormulaTargetId(state, nextProjectId, target);
    setProjectId(nextProjectId);
    setOverrideProjectId(nextProjectId);
    setTarget(nextTarget);
    loadDefault(nextTarget, nextProjectId, resultColumn);
    setMessage(null);
  };

  const selectTemplate = (nextTemplateId: string) => {
    const template = state.projectFieldTemplates.find((item) => item.id === nextTemplateId);
    if (!template) return;
    const contextProjectId =
      projects.find((project) => project.templateId === nextTemplateId)?.id ??
      (projectId || projects[0]?.id || "");
    if (!quickEditor) {
      const next = new URLSearchParams(searchParams);
      next.set("mode", "template");
      next.set("templateId", nextTemplateId);
      next.set("projectId", contextProjectId);
      setSearchParams(next);
      return;
    }
    const codes = new Set([
      ...(template.projectFields ?? []).map((item) => item.fieldId),
      ...template.fields.map((item) => item.fieldId),
      ...(template.formulas ?? []).map((item) => item.fieldId),
    ]);
    const nextTarget = codes.has(target)
      ? target
      : (template.formulas?.[0]?.fieldId ??
        template.fields[0]?.fieldId ??
        template.projectFields?.[0]?.fieldId ??
        "");
    setSelectedTemplateId(nextTemplateId);
    setProjectId(contextProjectId);
    setOverrideProjectId(contextProjectId);
    setTarget(nextTarget);
    loadDefault(nextTarget, contextProjectId, resultColumn, nextTemplateId);
    setMessage(null);
  };

  const selectEditorMode = (nextMode: FormulaEditorMode) => {
    if (!quickEditor) {
      if (nextMode === "template") {
        const id =
          projectTemplateForProject(state, projectId)?.id ||
          selectedTemplateId ||
          state.projectFieldTemplates[0]?.id;
        if (id) selectTemplate(id);
      } else {
        const next = new URLSearchParams(searchParams);
        next.set("mode", "project");
        next.set("projectId", projectId);
        setSearchParams(next);
      }
      return;
    }
    setEditorMode(nextMode);
    setProjectEditorOpen(false);
    setTemplateEditorOpen(false);
    setFormulaScope("default");
    setEditingOverrideId(null);
    setMessage(null);
    if (nextMode === "template") {
      const nextTemplateId =
        projectTemplateForProject(state, projectId)?.id ??
        selectedTemplateId ??
        state.projectFieldTemplates[0]?.id;
      if (nextTemplateId) selectTemplate(nextTemplateId);
    } else {
      loadDefault(target, projectId, resultColumn, null);
    }
  };

  const applyResultColumn = (columnId: string) => {
    if (quickEditor) {
      loadDefault(target, projectId, columnId, null);
      setMessage(null);
      return;
    }
    loadDefault(target, projectId, columnId);
    setMessage(null);
  };

  const selectResultColumn = (columnId: string) => {
    if (columnId === resultColumn) return;
    if (hasUnsavedEditorChanges) {
      setDiscardEditorAction({ kind: "column", columnId });
      return;
    }
    applyResultColumn(columnId);
  };

  const editOverride = (override: FormulaOverride) => {
    setFormulaScope("override");
    setEditingOverrideId(override.id);
    setOverrideMonths([...override.months]);
    setOverrideProjectId(override.projectId ?? "all");
    setResultColumn(override.columnId);
    setReferenceColumn(SAME_RESULT_COLUMN);
    loadEditor(
      formulaToTokens(override.formula, state, override.projectId ?? projectId, override.columnId),
      override.formula,
    );
    setMonthPickerOpen(false);
    setMessage(null);
    setProjectEditorOpen(true);
  };

  const editProjectOverride = (override: ProjectFormulaOverride) => {
    setFormulaScope("override");
    setEditingOverrideId(override.id);
    setOverrideProjectId(override.projectId);
    setReferenceColumn(override.formula.columnId ?? defaultMonthlyColumnId(state));
    loadEditor(
      formulaToTokens(
        override.formula,
        state,
        override.projectId,
        override.formula.columnId ?? resultColumn,
      ),
      override.formula,
    );
    setMonthPickerOpen(false);
    setMessage(null);
    setProjectEditorOpen(true);
  };

  const startNewOverride = (months?: number[]) => {
    const definition = baseFormulaForProject(state, projectId, targetField, resultColumn);
    setFormulaScope("override");
    setEditingOverrideId(null);
    setOverrideMonths(months?.length ? [...months] : state.periods.map((period) => period.month));
    setOverrideProjectId(projectId);
    setReferenceColumn(targetField?.scope === "monthly" ? SAME_RESULT_COLUMN : resultColumn);
    loadEditor(
      definition ? formulaToTokens(definition, state, projectId, resultColumn) : [],
      definition,
    );
    setMonthPickerOpen(false);
    setMessage(null);
    setProjectEditorOpen(true);
  };

  const openTemplateEditor = () => {
    loadDefault(target, projectId, resultColumn, selectedTemplateId);
    setMessage(null);
    setTemplateEditorOpen(true);
  };

  const openQuickTemplateEditor = () => {
    if (!canEditQuickTemplate || !selectedTemplate) return;
    setSelectedTemplateId(selectedTemplate.id);
    setEditorMode("template");
    setFormulaScope("default");
    setEditingOverrideId(null);
    setReferenceColumn(targetField?.scope === "monthly" ? SAME_RESULT_COLUMN : resultColumn);
    loadEditor(
      hasExistingTemplateFormula && targetTemplateFormula
        ? formulaToTokens(targetTemplateFormula, state, projectId, resultColumn)
        : [],
      hasExistingTemplateFormula ? targetTemplateFormula : undefined,
    );
    setTemplateImpact(hasExistingTemplateFormula ? null : templateInheritedProjectCount);
    setMonthPickerOpen(false);
    setShowReferenceDetails(false);
    setMessage(null);
    setTemplateEditorOpen(true);
  };

  const requestQuickTemplateEditor = () => {
    if (hasUnsavedEditorChanges) setDiscardEditorAction({ kind: "editTemplate" });
    else openQuickTemplateEditor();
  };

  const returnToQuickProjectFormula = (savedTemplateFormula?: FormulaDefinition) => {
    setEditorMode("project");
    setTemplateEditorOpen(false);
    setProjectEditorOpen(true);
    if (savedTemplateFormula) {
      setFormulaScope("default");
      setEditingOverrideId(null);
      setReferenceColumn(targetField?.scope === "monthly" ? SAME_RESULT_COLUMN : resultColumn);
      loadEditor(
        formulaToTokens(savedTemplateFormula, state, projectId, resultColumn),
        savedTemplateFormula,
      );
    } else {
      loadDefault(target, projectId, resultColumn, null);
    }
    setShowReferenceDetails(false);
    setMessage(null);
  };

  const requestReturnToProjectFormula = () => {
    if (saving) return;
    if (hasUnsavedEditorChanges) {
      setDiscardEditorAction({ kind: "returnToProject" });
      return;
    }
    returnToQuickProjectFormula();
  };

  const addReference = (code: string) => {
    const sourceField = fieldDefinitionForProject(state, projectId, code);
    if (!sourceField) return;
    const field =
      sourceField.scope === "monthly"
        ? effectiveMonthlyField(state, projectId, sourceField)
        : sourceField.scope === "project"
          ? effectiveProjectField(state, projectId, sourceField)
          : sourceField;
    if (code === target && field.scope === "project") {
      showToast(translateUi("Không thể dùng chính trường đang tính làm dữ liệu đầu vào."), {
        severity: "warning",
      });
      return;
    }
    const referenceColumnIds = [resolvedReferenceColumn];
    const templateAllowedIds =
      editorMode === "template"
        ? selectedTemplate?.fields.find((item) => item.fieldId === field.id)?.allowedColumnIds
        : undefined;
    const unavailableColumns =
      field.scope === "monthly"
        ? referenceColumnIds.filter((columnId) =>
            editorMode === "template"
              ? Boolean(templateAllowedIds?.length && !templateAllowedIds.includes(columnId))
              : !monthlyFieldAllowsColumn(state, projectId, field.id, columnId),
          )
        : [];
    if (unavailableColumns.length) {
      const columnLabel = unavailableColumns
        .map(
          (columnId) =>
            state.monthlyColumns.find((item) => item.id === columnId)?.label ?? columnId,
        )
        .join(", ");
      setMessage({
        severity: "warning",
        text:
          editorMode === "template"
            ? translateUi(`${field.label} không được cấu hình cho cột ${columnLabel} trong mẫu này.`)
            : translateUi(`${field.label} không được cấu hình cho cột ${columnLabel} ở dự án này.`),
      });
      return;
    }
    const period = referencePeriod();
    if (
      code === target &&
      field.scope === "monthly" &&
      period.kind === "current" &&
      resolvedReferenceColumn === resultColumn
    ) {
      showToast(translateUi("Không thể dùng chính trường đang tính trong cùng cột ở tháng hiện tại."), {
        severity: "warning",
      });
      return;
    }
    if (field.scope !== "project") {
      const useSameResultColumn =
        field.scope === "monthly" && referenceColumn === SAME_RESULT_COLUMN;
      editorRef.current?.insertReference({
        fieldId: code,
        columnId: field.scope === "monthly" && !useSameResultColumn ? referenceColumn : undefined,
        period: periodToSyntax(period),
        label:
          field.scope === "monthly"
            ? `[${field.label} · ${resolvedReferenceColumnLabel} · ${periodLabel(period)}]`
            : `[${field.label} · ${periodLabel(period)}]`,
      });
    } else editorRef.current?.insertReference({ fieldId: code, label: `[${field.label}]` });
  };

  const parseAndValidate = (source = internal): FormulaAst => {
    const ast = parseFormula(source);
    const resultType = typeCheck(ast, state.fieldDefinitions);
    if (String(resultType).startsWith("Series<")) throw new Error("SeriesResult");
    if (targetField) {
      const numericTarget = isNumericSemanticType(targetField.semanticType);
      const numericResult = resultType === "Number";
      const compatible =
        (numericTarget && numericResult) ||
        resultType === targetField.semanticType ||
        (targetField.semanticType === "Date" && resultType === "Text") ||
        resultType === "Null";
      if (!compatible) throw new Error("TargetTypeMismatch");
    }
    return ast;
  };

  const save = async () => {
    if (saving) return;
    let committing = false;
    try {
      if (!targetField) throw new Error("MissingTarget");
      if (
        formulaScope === "override" &&
        targetField.scope === "project" &&
        (!overrideProjectId || overrideProjectId === "all")
      )
        throw new Error("MissingProject");
      if (targetField.scope === "monthly" && !resultColumn) throw new Error("MissingResultColumn");
      if (parenthesisAnalysis.unexpectedClosingIndexes.length)
        throw new Error(
          `UnexpectedClosingParenthesis:${parenthesisAnalysis.unexpectedClosingIndexes[0]}`,
        );
      const completed = completedExpression;
      const savedInternal = completed.source;
      const savedBusiness = completed.addedCount
        ? `${business}${")".repeat(completed.addedCount)}`
        : business;
      const ast = parseAndValidate(savedInternal);
      const inheritedFormula =
        formulaScope === "override"
          ? baseFormulaForProject(state, overrideProjectId, targetField, resultColumn)
          : undefined;
      const formulaOptionFields: Partial<
        Pick<FormulaDefinition, "onError" | "onlyFromStartMonth" | "blankWhenInputsEmpty">
      > = {
        ...(onErrorOption !== "error" ? { onError: onErrorOption } : {}),
        ...(onlyFromStartMonthOption && targetField.scope === "monthly"
          ? { onlyFromStartMonth: true }
          : {}),
        ...(blankWhenInputsEmptyOption && targetField.scope === "monthly"
          ? { blankWhenInputsEmpty: true }
          : {}),
      };
      const sameFormulaOptions =
        (inheritedFormula?.onError ?? "null") === onErrorOption &&
        Boolean(inheritedFormula?.onlyFromStartMonth) ===
          (onlyFromStartMonthOption && targetField.scope === "monthly") &&
        Boolean(inheritedFormula?.blankWhenInputsEmpty) ===
          (blankWhenInputsEmptyOption && targetField.scope === "monthly");
      if (
        formulaScope === "override" &&
        formulasAreEquivalent(inheritedFormula?.ast, ast) &&
        sameFormulaOptions
      ) {
        if (editingOverrideId) {
          updateState((current) =>
            targetField.scope === "project"
              ? {
                  ...current,
                  projectFormulaOverrides: current.projectFormulaOverrides.filter(
                    (item) => item.id !== editingOverrideId,
                  ),
                }
              : {
                  ...current,
                  formulaOverrides: current.formulaOverrides.filter(
                    (item) => item.id !== editingOverrideId,
                  ),
                },
          );
          committing = true;
          setSaving(true);
          await saveChanges();
          showToast(translateUi("Công thức trùng với mẫu nên cấu hình riêng đã được gỡ bỏ."));
        } else {
          showToast(translateUi("Công thức không khác mẫu nên không tạo cấu hình riêng."), {
            severity: "info",
          });
        }
        setEditorBaselineInternal(savedInternal);
        setEditorOptionsDirty(false);
        setEditingOverrideId(null);
        setProjectEditorOpen(false);
        quickEditor?.onClose();
        return;
      }
      committing = true;
      setSaving(true);
      let savedTemplateDefinition: FormulaDefinition | undefined;
      updateState((current) => {
        if (formulaScope === "override") {
          if (targetField.scope === "project") {
            const id = editingOverrideId ?? createClientId("override");
            const definition: FormulaDefinition = {
              id: `formula-${id}`,
              ast,
              businessExpression: savedBusiness,
              internalExpression: savedInternal,
              preserveUserParentheses: true,
              ...formulaOptionFields,
            };
            const saved: ProjectFormulaOverride = {
              id,
              projectId: overrideProjectId,
              fieldId: target,
              formula: definition,
            };
            return {
              ...current,
              projectFormulaOverrides: [
                ...current.projectFormulaOverrides.filter(
                  (item) =>
                    item.id !== id &&
                    !(item.fieldId === target && item.projectId === overrideProjectId),
                ),
                saved,
              ],
            };
          }
          const savedProjectId = overrideProjectId === "all" ? undefined : overrideProjectId;
          const savedMonths = [...overrideMonths].sort((a, b) => a - b);
          const id = editingOverrideId ?? createClientId("override");
          const savedOverride: FormulaOverride = {
            id,
            projectId: savedProjectId,
            fieldId: target,
            columnId: resultColumn,
            year: current.selectedYear,
            months: savedMonths,
            formula: {
              id: `formula-${id}`,
              columnId: resultColumn,
              ast,
              businessExpression: savedBusiness,
              internalExpression: savedInternal,
              preserveUserParentheses: true,
              ...formulaOptionFields,
            },
          };
          return {
            ...current,
            formulaOverrides: replaceFormulaOverrideCoverage(
              current.formulaOverrides,
              [savedOverride],
              editingOverrideId,
            ),
          };
        }
        const templateId =
          editorMode === "template"
            ? selectedTemplateId
            : current.projects.find((project) => project.id === projectId)?.templateId;
        if (templateId) {
          const template = current.projectFieldTemplates.find((item) => item.id === templateId);
          const existing = template?.formulas?.find(
            (item) =>
              item.fieldId === target &&
              item.columnId === (targetField.scope === "monthly" ? resultColumn : undefined),
          );
          const definition: FormulaDefinition = {
            id: existing?.formula.id ?? createClientId("formula-template"),
            columnId: targetField.scope === "monthly" ? resultColumn : undefined,
            ast,
            businessExpression: savedBusiness,
            internalExpression: savedInternal,
            preserveUserParentheses: true,
            ...formulaOptionFields,
          };
          savedTemplateDefinition = definition;
          return {
            ...current,
            projectFieldTemplates: current.projectFieldTemplates.map((item) =>
              item.id === templateId
                ? {
                    ...item,
                    disabledFormulaKeys: (item.disabledFormulaKeys ?? []).filter(
                      (key) =>
                        key !==
                        templateFormulaKey(
                          target,
                          targetField.scope === "monthly" ? resultColumn : undefined,
                        ),
                    ),
                    formulas: [
                      ...(item.formulas ?? []).filter(
                        (formula) =>
                          !(
                            formula.fieldId === target &&
                            formula.columnId ===
                              (targetField.scope === "monthly" ? resultColumn : undefined)
                          ),
                      ),
                      {
                        fieldId: target,
                        columnId: targetField.scope === "monthly" ? resultColumn : undefined,
                        formula: definition,
                      },
                    ],
                  }
                : item,
            ),
          };
        }
        return {
          ...current,
          fieldDefinitions: current.fieldDefinitions.map((field) =>
            field.id === target &&
            (targetField?.scope !== "project" || isProjectOwnedField(field, projectId))
              ? {
                  ...field,
                  inputMode: "formula",
                  ...(field.scope === "monthly"
                    ? {
                        formula: undefined,
                        columnFormulas: [
                          ...(field.columnFormulas ?? []).filter(
                            (formula) => formula.columnId !== resultColumn,
                          ),
                          {
                            id:
                              fieldFormulaForColumn(field, resultColumn)?.id ??
                              createClientId("formula"),
                            columnId: resultColumn,
                            ast,
                            businessExpression: savedBusiness,
                            internalExpression: savedInternal,
                            preserveUserParentheses: true,
                            ...formulaOptionFields,
                          },
                        ],
                      }
                    : {
                        formula: {
                          id: field.formula?.id ?? createClientId("formula"),
                          ast,
                          businessExpression: savedBusiness,
                          internalExpression: savedInternal,
                          preserveUserParentheses: true,
                          ...formulaOptionFields,
                        },
                      }),
                }
              : field,
          ),
        };
      });
      await saveChanges();
      if (completed.addedCount) editorRef.current?.appendClosingParentheses(completed.addedCount);
      const projectName =
        state.projects.find((item) => item.id === overrideProjectId)?.name ?? translateUi("dự án đã chọn");
      const savedMessage =
        formulaScope === "override"
          ? targetField.scope === "project"
            ? translateUi(`Đã lưu công thức riêng cho ${projectName}.`)
            : translateUi(`Đã lưu cấu hình ghi đè cho ${state.monthlyColumns.find((column) => column.id === resultColumn)?.label ?? resultColumn}, ${formatMonthApplication(
                overrideMonths,
                state.periods.map((period) => period.month),
              ).toLocaleLowerCase("vi")}.`)
          : targetField.scope === "monthly"
            ? translateUi(`Đã cập nhật công thức của ${selectedTemplate ? `mẫu “${selectedTemplate.label}”` : "cấu hình nền"} cho ${state.monthlyColumns.find((column) => column.id === resultColumn)?.label ?? resultColumn}.`)
            : translateUi(`Đã cập nhật công thức của ${selectedTemplate ? `mẫu “${selectedTemplate.label}”` : "cấu hình nền"}.`);
      showToast(
        completed.addedCount
          ? translateUi(`Đã tự bổ sung ${completed.addedCount} dấu ) ở cuối. ${savedMessage}`)
          : savedMessage,
      );
      setEditorBaselineInternal(savedInternal);
      setEditorOptionsDirty(false);
      if (formulaScope === "override") setEditingOverrideId(null);
      if (editorMode === "project") {
        setProjectEditorOpen(false);
        quickEditor?.onClose();
      } else if (quickEditor) {
        returnToQuickProjectFormula(savedTemplateDefinition);
      } else setTemplateEditorOpen(false);
    } catch (error) {
      const errorMessage = (error as Error).message;
      setMessage({
        severity: "warning",
        text: committing
          ? translateUi("Chưa lưu được công thức. ") + errorMessage
          : errorMessage === "SeriesResult"
            ? translateUi("Kết quả là một chuỗi giá trị. Hãy dùng SUM/AVG/MIN/MAX để đưa về một giá trị trước khi gán.")
            : errorMessage === "TargetTypeMismatch"
              ? translateUi("Kiểu kết quả của công thức không phù hợp với kiểu dữ liệu của trường đích.")
              : errorMessage === "MissingProject"
                ? translateUi("Hãy chọn dự án cần áp dụng công thức riêng.")
                : errorMessage === "MissingResultColumn"
                  ? translateUi("Hãy chọn cột nhận kết quả.")
                  : errorMessage.startsWith("UnexpectedClosingParenthesis:")
                    ? translateUi(`Dấu ) tại vị trí ${Number(errorMessage.split(":")[1]) + 1} không có dấu ( tương ứng.`)
                    : translateUi("Công thức chưa hoàn chỉnh hoặc sai kiểu dữ liệu."),
      });
    } finally {
      setSaving(false);
    }
  };

  const removeDefault = () =>
    updateState((current) => {
      const templateId =
        editorMode === "template"
          ? selectedTemplateId
          : current.projects.find((project) => project.id === projectId)?.templateId;
      if (templateId) {
        return {
          ...current,
          projectFieldTemplates: current.projectFieldTemplates.map((template) =>
            template.id === templateId
              ? {
                  ...template,
                  disabledFormulaKeys: [
                    ...(template.disabledFormulaKeys ?? []).filter(
                      (key) =>
                        key !==
                        templateFormulaKey(
                          target,
                          targetField?.scope === "monthly" ? resultColumn : undefined,
                        ),
                    ),
                    templateFormulaKey(
                      target,
                      targetField?.scope === "monthly" ? resultColumn : undefined,
                    ),
                  ],
                  formulas: (template.formulas ?? []).filter(
                    (item) =>
                      !(
                        item.fieldId === target &&
                        item.columnId ===
                          (targetField?.scope === "monthly" ? resultColumn : undefined)
                      ),
                  ),
                }
              : template,
          ),
        };
      }
      return {
        ...current,
        fieldDefinitions: current.fieldDefinitions.map((field) =>
          field.id === target &&
          (targetField?.scope !== "project" || isProjectOwnedField(field, projectId))
            ? field.scope === "monthly"
              ? (() => {
                  const columnFormulas = (field.columnFormulas ?? []).filter(
                    (formula) => formula.columnId !== resultColumn,
                  );
                  return {
                    ...field,
                    formula: undefined,
                    columnFormulas,
                    inputMode: columnFormulas.length ? ("formula" as const) : ("manual" as const),
                  };
                })()
              : { ...field, inputMode: "manual", formula: undefined }
            : field,
        ),
      };
    });

  const confirmRemoveDefault = () => {
    removeDefault();
    setDeleteTemplateFormulaOpen(false);
    showToast(
      translateUi(`Đã xóa công thức ${targetDisplayField?.label ?? target}${
        targetField?.scope === "monthly" ? ` của cột ${columnLabel(resultColumn)}` : ""
      } khỏi mẫu “${selectedTemplate?.label ?? "đã chọn"}”.`),
    );
  };

  const removeOverride = (id: string) =>
    updateState((current) =>
      targetField?.scope === "project"
        ? {
            ...current,
            projectFormulaOverrides: current.projectFormulaOverrides.filter(
              (item) => item.id !== id,
            ),
          }
        : {
            ...current,
            formulaOverrides: current.formulaOverrides.filter((item) => item.id !== id),
          },
    );

  const confirmReturnToTemplate = () => {
    if (!returnToTemplateOverride) return;
    removeOverride(returnToTemplateOverride.id);
    loadDefault(target, projectId, resultColumn, null);
    setReturnToTemplateOverrideId(null);
    if (targetColumnFormula) {
      showToast(translateUi("Đã xóa cấu hình riêng. Dự án đã quay lại sử dụng công thức của mẫu."));
    } else {
      setMessage({
        severity: "warning",
        text: translateUi("Đã xóa cấu hình riêng. Mẫu hiện chưa có công thức thay thế cho trường này."),
      });
    }
  };

  const closeProjectEditor = () => {
    setProjectEditorOpen(false);
    loadDefault(target, projectId, resultColumn, null);
    setMessage(null);
    quickEditor?.onClose();
  };

  const closeTemplateEditor = () => {
    setTemplateEditorOpen(false);
    loadDefault(target, projectId, resultColumn, selectedTemplateId);
    setMessage(null);
  };

  const closeActiveEditor = () => {
    setDiscardEditorAction(null);
    if (quickEditor) {
      setTemplateEditorOpen(false);
      setProjectEditorOpen(false);
      setEditorMode("project");
      setMessage(null);
      quickEditor.onClose();
      return;
    }
    if (editorMode === "project") closeProjectEditor();
    else closeTemplateEditor();
  };

  const requestCloseEditor = () => {
    if (saving) return;
    if (hasUnsavedEditorChanges) {
      setDiscardEditorAction({ kind: "close" });
      return;
    }
    closeActiveEditor();
  };

  const readOnlyDefaultInternal =
    isReadOnlyDefault && targetColumnFormula
      ? formulaToTokens(targetColumnFormula, state, projectId, resultColumn)
          .map((token) => token.raw)
          .join(" ")
      : undefined;
  const previewInternal = readOnlyDefaultInternal ?? completedExpression.source;
  const inheritedFormulaBusiness = targetColumnFormula
    ? astToBusinessExpression(targetColumnFormula.ast, state, projectId, resultColumn)
    : "";
  const inheritedCoverageLabel =
    targetField?.scope === "monthly"
      ? formatMonthRange(
          inheritedMonths,
          state.periods.map((period) => period.month),
        )
      : projectOverrides.length
        ? translateUi("Đang được thay thế bởi công thức riêng")
        : translateUi("Toàn bộ dự án");
  const privateCoverageLabel =
    targetField?.scope === "monthly"
      ? privatelyConfiguredMonths.size
        ? formatMonthRange(
            [...privatelyConfiguredMonths],
            state.periods.map((period) => period.month),
          )
        : translateUi("Chưa có")
      : projectOverrides.length || formulaScope === "override"
        ? translateUi("Toàn bộ dự án")
        : translateUi("Chưa có");
  const quickHasPrivateFormula =
    projectOverrides.length > 0 || projectMonthlyOverridesForTarget.length > 0;
  const quickFormulaStatus = quickHasPrivateFormula
    ? targetField?.scope === "monthly" && storedInheritedMonths.length
      ? translateUi("Đang dùng mẫu và công thức riêng")
      : translateUi("Đang dùng công thức riêng")
    : selectedTemplate
      ? selectedTemplate.id === "custom"
        ? translateUi("Dự án tự cấu hình (chưa dùng mẫu)")
        : translateUi(`Đang kế thừa mẫu ${selectedTemplate.label}`)
      : translateUi("Đang dùng công thức nền");
  const previewAst = useMemo(() => {
    if (editorMode === "template" && !templatePreviewProjects.length) return null;
    if (!previewInternal || !projectId) return null;
    try {
      return parseFormula(previewInternal);
    } catch {
      return null;
    }
  }, [
    editorMode,
    formulaScope,
    month,
    previewInternal,
    projectId,
    resultColumn,
    state,
    templatePreviewProjects.length,
  ]);
  const previewFormulaOptions = useMemo(
    () => ({
      ...(onErrorOption !== "error" ? { onError: onErrorOption } : {}),
      ...(onlyFromStartMonthOption && targetField?.scope === "monthly"
        ? { onlyFromStartMonth: true }
        : {}),
      ...(blankWhenInputsEmptyOption && targetField?.scope === "monthly"
        ? { blankWhenInputsEmpty: true }
        : {}),
    }),
    [onErrorOption, onlyFromStartMonthOption, blankWhenInputsEmptyOption, targetField?.scope],
  );
  const previewAstDiagnostic = useMemo(() => diagnoseFormulaAst(previewAst), [previewAst]);
  const backendPreview = useBackendPreview(
    previewAst,
    projectId
      ? [
          {
            kind: "field",
            projectId,
            fieldId: target,
            year: state.selectedYear,
            month,
            columnId: resultColumn,
          },
        ]
      : [],
    previewFormulaOptions,
  );
  const preview = backendPreview.results[0] ?? null;

  const forProject = (field: NonNullable<typeof targetField>) => {
    if (editorMode === "template") {
      const templateItem =
        field.scope === "monthly"
          ? selectedTemplate?.fields.find((item) => item.fieldId === field.id)
          : selectedTemplate?.projectFields?.find((item) => item.fieldId === field.id);
      return {
        ...field,
        label: templateItem?.displayLabel?.trim() || field.label,
        suffix: templateItem?.displaySuffix?.trim() || field.suffix,
      };
    }
    return field.scope === "monthly"
      ? effectiveMonthlyField(state, projectId, field)
      : field.scope === "project"
        ? effectiveProjectField(state, projectId, field)
        : field;
  };
  const columnLabels = (columnIds: string[]) => columnIds.map(columnLabel).join(", ");
  const groups = [
    {
      title: translateUi("Thông tin dự án"),
      fields: state.fieldDefinitions
        .filter(
          (field) => field.scope === "project" && !field.deletedAt && availableForProject(field),
        )
        .map(forProject),
    },
    {
      title: translateUi("Dữ liệu lịch"),
      fields: state.fieldDefinitions.filter((field) => field.scope === "calendar"),
    },
    {
      title: translateUi("Dữ liệu theo tháng"),
      fields: state.fieldDefinitions
        .filter(
          (field) => field.scope === "monthly" && !field.deletedAt && availableForProject(field),
        )
        .map(forProject),
    },
  ];
  const normalizedFieldSearch = normalizeSearchText(fieldSearch);
  const visibleGroups = groups
    .map((group) => ({
      ...group,
      fields: (targetField?.scope === "project" && !showMonthlySources
        ? group.fields.filter((field) => field.scope === "project")
        : group.fields
      ).filter((field) => {
        if (!normalizedFieldSearch) return true;
        return normalizeSearchText(`${field.label} ${field.id} ${field.suffix ?? ""}`).includes(
          normalizedFieldSearch,
        );
      }),
    }))
    .filter((group) => group.fields.length > 0);
  const targetDisplayField = targetField ? forProject(targetField) : undefined;
  const allPeriodMonths = state.periods.map((period) => period.month);
  const baseFormulaSourceLabel =
    targetColumnFormula && selectedTemplate
      ? translateUi(`Theo mẫu ${selectedTemplate.label}`)
      : targetColumnFormula
        ? translateUi("Công thức nền")
        : translateUi("Chưa cấu hình");
  const appliedFormulaViews: Array<{
    id: string;
    kind: "private" | "base";
    sourceLabel: string;
    formula?: FormulaDefinition;
    months?: number[];
    override?: FormulaOverride | ProjectFormulaOverride;
  }> =
    targetField?.scope === "project"
      ? projectOverrides[0]
        ? [
            {
              id: projectOverrides[0].id,
              kind: "private",
              sourceLabel: translateUi("Công thức riêng của dự án"),
              formula: projectOverrides[0].formula,
              override: projectOverrides[0],
            },
          ]
        : [
            {
              id: "base-project-formula",
              kind: "base",
              sourceLabel: baseFormulaSourceLabel,
              formula: targetColumnFormula,
            },
          ]
      : targetField?.scope === "monthly"
        ? [
            ...projectMonthlyOverridesForTarget
              .slice()
              .sort((first, second) => Math.min(...first.months) - Math.min(...second.months))
              .map((override) => ({
                id: override.id,
                kind: "private" as const,
                sourceLabel: translateUi("Công thức riêng của dự án"),
                formula: override.formula,
                months: override.months,
                override,
              })),
            ...(storedInheritedMonths.length
              ? [
                  {
                    id: "base-monthly-formula",
                    kind: "base" as const,
                    sourceLabel: baseFormulaSourceLabel,
                    formula: targetColumnFormula,
                    months: storedInheritedMonths,
                  },
                ]
              : []),
          ]
        : [];
  const returnToTemplateOverride = [...projectOverrides, ...projectMonthlyOverridesForTarget].find(
    (override) => override.id === returnToTemplateOverrideId,
  );
  const returnToTemplateFormula = returnToTemplateOverride?.formula;
  const returnToTemplateScopeLabel =
    returnToTemplateOverride && "months" in returnToTemplateOverride
      ? `${columnLabels([returnToTemplateOverride.columnId])} · ${formatMonthApplication(
          returnToTemplateOverride.months,
          allPeriodMonths,
        )}`
      : translateUi("Toàn bộ dự án");
  const saveMonthLabel = formatMonthRange(overrideMonths, allPeriodMonths);
  const saveContextLabels = [
    formulaScope === "default"
      ? selectedTemplate
        ? translateUi(`Mẫu: ${selectedTemplate.label}`)
        : translateUi("Công thức nền")
      : selectedProject
        ? `${selectedProject.name}`
        : translateUi("Chưa chọn dự án"),
    targetDisplayField?.label ?? translateUi("Chưa chọn trường"),
    targetField?.scope === "monthly"
      ? translateUi(`Cột: ${resultColumn ? columnLabels([resultColumn]) : "chưa chọn"}`)
      : undefined,
    formulaScope === "override" && targetField?.scope === "monthly"
      ? translateUi(`Tháng: ${saveMonthLabel || "chưa chọn"}`)
      : targetField?.scope === "monthly"
        ? editorMode === "template"
          ? translateUi("Tất cả các tháng")
          : translateUi("Các tháng chưa có công thức riêng")
        : undefined,
  ].filter((item): item is string => Boolean(item));
  const overlappingCoverageLabels = overlappingMonthlyOverrides.map((item) => {
    const replacedMonths = formatMonthRange(
      item.months.filter((itemMonth) => overrideMonths.includes(itemMonth)),
      allPeriodMonths,
    );
    return `${columnLabels([item.columnId])}: ${replacedMonths}`;
  });

  const overrideContextReady =
    formulaScope === "default" ||
    (targetField?.scope === "project"
      ? Boolean(overrideProjectId && overrideProjectId !== "all")
      : overrideMonths.length > 0);
  const canEditScope = formulaScope === "override" || editorMode === "template";
  const canSave =
    canEditScope &&
    hasUnsavedEditorChanges &&
    internal.trim().length > 0 &&
    overrideContextReady &&
    (targetField?.scope !== "monthly" || Boolean(resultColumn)) &&
    parenthesisAnalysis.unexpectedClosingIndexes.length === 0;
  const saveDisabledReason = (() => {
    if (isReadOnlyDefault)
      return selectedTemplate
        ? translateUi(`Công thức của mẫu ${selectedTemplate.label} đang ở chế độ chỉ xem.`)
        : translateUi("Công thức nền đang ở chế độ chỉ xem.");
    if (!targetField) return translateUi("Chưa chọn trường cần tính.");
    if (targetField.scope === "monthly" && !resultColumn) return translateUi("Chưa chọn cột nhận kết quả.");
    if (formulaScope === "override" && targetField.scope === "monthly" && !overrideMonths.length)
      return translateUi("Chưa chọn tháng áp dụng.");
    if (
      formulaScope === "override" &&
      targetField.scope === "project" &&
      (!overrideProjectId || overrideProjectId === "all")
    )
      return translateUi("Chưa chọn dự án áp dụng.");
    if (!internal.trim()) return translateUi("Công thức đang để trống.");
    if (!hasUnsavedEditorChanges) return translateUi("Công thức chưa có thay đổi.");
    if (parenthesisAnalysis.unexpectedClosingIndexes.length)
      return translateUi("Công thức có dấu ngoặc đóng không hợp lệ.");
    return "";
  })();

  return (
    <Stack spacing={2} sx={quickEditor ? { display: "none" } : undefined}>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        sx={{ justifyContent: "space-between", alignItems: { sm: "center" }, gap: 1 }}
      >
        <Box>
          <Typography variant="h4">{t("formula.title")}</Typography>
        </Box>
        <Stack direction="row" sx={{ alignItems: "center" }}>
          <Switch checked={advanced} onChange={(event) => setAdvanced(event.target.checked)} />
          <Typography>{t("formula.showTechnical")}</Typography>
        </Stack>
      </Stack>
      <Tabs
        value={editorMode}
        onChange={(_, value: FormulaEditorMode) => selectEditorMode(value)}
        sx={{ minHeight: 42 }}
      >
        <Tab value="project" label={t("formula.tabProject")} />
        <Tab value="template" label={t("formula.tabTemplate")} />
      </Tabs>
      {message && !projectEditorOpen && !templateEditorOpen && (
        <Alert severity={message.severity} onClose={() => setMessage(null)}>
          {message.text}
        </Alert>
      )}
      <Card variant="outlined">
        <CardContent>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "1fr",
                md: targetField?.scope === "monthly" ? "1.4fr 1fr 0.9fr" : "1.4fr 1fr",
              },
              gap: 1.5,
              mt: 0.75,
            }}
          >
            {editorMode === "template" ? (
              <Autocomplete
                options={state.projectFieldTemplates}
                value={selectedTemplate ?? null}
                getOptionLabel={(template) => template.label}
                isOptionEqualToValue={(option, value) => option.id === value.id}
                onChange={(_, template) => {
                  if (template) selectTemplate(template.id);
                }}
                renderInput={(params) => (
                  <TextField {...params} label={translateUi("Mẫu cấu hình")} placeholder={translateUi("Chọn mẫu cần sửa")} />
                )}
              />
            ) : (
              <Autocomplete
                options={projects}
                value={selectedProject ?? null}
                getOptionLabel={(project) => project.name}
                isOptionEqualToValue={(option, value) => option.id === value.id}
                filterOptions={(options, params) => {
                  const query = normalizeSearchText(params.inputValue);
                  if (!query) return options;
                  return options.filter((project) => {
                    const tplLabel = projectTemplateForProject(state, project.id)?.label ?? "";
                    const haystack = normalizeSearchText(
                      [
                        project.name,
                        project.department,
                        project.targetName,
                        project.targetCode,
                        project.improvementItem,
                        project.owner,
                        tplLabel,
                        projectOptionLabel(project),
                      ]
                        .filter(Boolean)
                        .join(" "),
                    );
                    return haystack.includes(query);
                  });
                }}
                onChange={(_, project) => {
                  if (project) selectProject(project.id);
                }}
                renderOption={(props, project) => {
                  const tpl = projectTemplateForProject(state, project.id);
                  const subtitle = [
                    project.department,
                    project.targetName,
                    project.targetCode,
                    project.owner,
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <li {...props} key={project.id}>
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
                            {project.name}
                          </Typography>
                          {subtitle && (
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              sx={{ display: "block", lineHeight: 1.35 }}
                            >
                              {subtitle}
                            </Typography>
                          )}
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
                    label={translateUi("Dự án đang cấu hình")}
                    placeholder={translateUi("Tìm theo tên dự án, bộ phận, sản phẩm hoặc mã…")}
                  />
                )}
              />
            )}
            <Autocomplete
              options={[...targetFields].sort(
                (first, second) =>
                  fieldScopeLabel(first.scope).localeCompare(fieldScopeLabel(second.scope), "vi") ||
                  first.sortOrder - second.sortOrder,
              )}
              value={targetFields.find((field) => field.id === target) ?? null}
              getOptionLabel={(field) => forProject(field).label}
              groupBy={(field) => fieldScopeLabel(field.scope)}
              isOptionEqualToValue={(option, value) => option.id === value.id}
              onChange={(_, field) => {
                if (field) selectTarget(field.id);
              }}
              renderOption={(props, field) => {
                const displayField = forProject(field);
                const fieldStatus = (() => {
                  if (editorMode === "template") {
                    const hasTpl = Boolean(
                      selectedTemplate?.formulas?.some((item) => item.fieldId === field.id),
                    );
                    return hasTpl
                      ? { label: translateUi("Có công thức"), color: "success" as const }
                      : { label: translateUi("Nhập tay"), color: "default" as const };
                  }
                  const hasOverride =
                    field.scope === "project"
                      ? state.projectFormulaOverrides.some(
                          (item) => item.projectId === projectId && item.fieldId === field.id,
                        )
                      : state.formulaOverrides.some(
                          (item) =>
                            item.year === state.selectedYear &&
                            item.fieldId === field.id &&
                            (!item.projectId || item.projectId === projectId),
                        );
                  if (hasOverride) return { label: translateUi("Riêng"), color: "primary" as const };
                  const hasBase =
                    field.scope === "project"
                      ? Boolean(baseFormulaForProject(state, projectId, field, defaultMonthlyColumnId(state)))
                      : state.monthlyColumns.some((col) =>
                          Boolean(baseFormulaForProject(state, projectId, field, col.id)),
                        );
                  if (hasBase)
                    return {
                      label: selectedTemplate
                        ? translateUi("Theo mẫu")
                        : translateUi("Có công thức"),
                      color: "success" as const,
                    };
                  return { label: translateUi("Nhập tay"), color: "default" as const };
                })();
                const secondary = [
                  displayField.label !== field.label ? translateUi(`Trường chung: ${field.label}`) : undefined,
                  fieldScopeLabel(field.scope),
                  displayField.suffix,
                  advanced ? field.id : undefined,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <li {...props} key={field.id}>
                    <Stack
                      direction="row"
                      spacing={1}
                      sx={{ width: "100%", alignItems: "center", justifyContent: "space-between", minWidth: 0 }}
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>
                          {displayField.label}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {secondary}
                        </Typography>
                      </Box>
                      <Chip
                        size="small"
                        variant={fieldStatus.color === "default" ? "outlined" : "filled"}
                        color={fieldStatus.color}
                        label={fieldStatus.label}
                        sx={{ height: 20, fontSize: 11, flexShrink: 0 }}
                      />
                    </Stack>
                  </li>
                );
              }}
              renderInput={(params) => (
                <TextField {...params} label={translateUi("Trường cần tính")} placeholder={translateUi("Tìm theo tên trường")} />
              )}
            />
            {targetField?.scope === "monthly" && (
              <TextField
                select
                fullWidth
                label={translateUi("Cột nhận kết quả")}
                value={resultColumn}
                onChange={(event) => selectResultColumn(event.target.value)}
              >
                {state.monthlyColumns.map((item) => (
                  <MenuItem
                    key={item.id}
                    value={item.id}
                    disabled={!allowedResultColumns(target).includes(item.id)}
                  >
                    {advanced ? `${item.label} · ${item.code}` : item.label}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </Box>
          {editorMode === "template" && !targetFields.length && (
            <Alert severity="info" sx={{ mt: 1.5 }}>{translateUi("Mẫu này chưa có trường dữ liệu. Hãy thêm trường vào mẫu trong Cấu hình dữ liệu trước khi tạo công thức.")}</Alert>
          )}
          {targetFields.length > 0 && (() => {
            const formulaFieldChips = targetFields
              .map((field) => {
                const displayField = forProject(field);
                if (editorMode === "template") {
                  const hasTpl = Boolean(
                    selectedTemplate?.formulas?.some((item) => item.fieldId === field.id),
                  );
                  return hasTpl
                    ? { field, label: displayField.label, badge: translateUi("Mẫu"), isOverride: false }
                    : null;
                }
                const hasOverride =
                  field.scope === "project"
                    ? state.projectFormulaOverrides.some(
                        (item) => item.projectId === projectId && item.fieldId === field.id,
                      )
                    : state.formulaOverrides.some(
                        (item) =>
                          item.year === state.selectedYear &&
                          item.fieldId === field.id &&
                          (!item.projectId || item.projectId === projectId),
                      );
                if (hasOverride)
                  return { field, label: displayField.label, badge: translateUi("Riêng"), isOverride: true };
                const hasBase =
                  field.scope === "project"
                    ? Boolean(baseFormulaForProject(state, projectId, field, defaultMonthlyColumnId(state)))
                    : state.monthlyColumns.some((col) =>
                        Boolean(baseFormulaForProject(state, projectId, field, col.id)),
                      );
                return hasBase
                  ? {
                      field,
                      label: displayField.label,
                      badge: selectedTemplate ? translateUi("Mẫu") : translateUi("CT"),
                      isOverride: false,
                    }
                  : null;
              })
              .filter(Boolean) as Array<{
                field: (typeof targetFields)[number];
                label: string;
                badge: string;
                isOverride: boolean;
              }>;
            if (!formulaFieldChips.length) return null;
            return (
              <Stack
                direction="row"
                sx={{ mt: 1.5, gap: 0.75, flexWrap: "wrap", alignItems: "center" }}
              >
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                  {translateUi("Đang có công thức:")}
                </Typography>
                {formulaFieldChips.map(({ field, label, badge, isOverride }) => (
                  <Chip
                    key={field.id}
                    size="small"
                    clickable
                    color={target === field.id ? "primary" : isOverride ? "secondary" : "default"}
                    variant={target === field.id ? "filled" : "outlined"}
                    label={`${label} · ${badge}`}
                    onClick={() => selectTarget(field.id)}
                    sx={{ height: 24, fontSize: 12 }}
                  />
                ))}
              </Stack>
            );
          })()}
        </CardContent>
      </Card>

      {editorMode === "project" && (
        <Card variant="outlined">
          <CardContent>
            <Stack spacing={2}>
              <Box>
                <Typography variant="overline" color="primary">{translateUi("Công thức đang áp dụng")}</Typography>
                <Typography variant="h6">
                  {targetDisplayField?.label ?? translateUi("Chưa chọn trường")}
                  {targetField?.scope === "monthly" ? ` · ${columnLabels([resultColumn])}` : ""}
                </Typography>
              </Box>

              {appliedFormulaViews.map((view) => (
                <Paper
                  key={view.id}
                  variant="outlined"
                  sx={{
                    p: 2,
                    bgcolor: view.kind === "private" ? "#FFF9F4" : "#F7FAFA",
                    borderColor: view.kind === "private" ? "secondary.light" : "divider",
                  }}
                >
                  <Stack spacing={1.25}>
                    <Stack
                      direction={{ xs: "column", sm: "row" }}
                      sx={{
                        justifyContent: "space-between",
                        gap: 1,
                        alignItems: { sm: "center" },
                      }}
                    >
                      <Chip
                        size="small"
                        color={view.kind === "private" ? "secondary" : "primary"}
                        variant={view.kind === "private" ? "filled" : "outlined"}
                        label={view.sourceLabel}
                      />
                      <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 650 }}>
                        {targetField?.scope === "monthly"
                          ? formatMonthApplication(view.months ?? [], allPeriodMonths)
                          : translateUi("Áp dụng toàn bộ dự án")}
                      </Typography>
                    </Stack>

                    <Typography sx={{ fontWeight: 650, wordBreak: "break-word" }}>
                      {view.formula
                        ? astToBusinessExpression(view.formula.ast, state, projectId, resultColumn)
                        : translateUi("Chưa có công thức cho phạm vi này")}
                    </Typography>

                    {view.kind === "private" &&
                      targetField?.scope === "project" &&
                      templateFormulaBusiness && (
                        <Box sx={{ pt: 1.25, borderTop: "1px solid", borderColor: "divider" }}>
                          <Typography variant="caption" color="text.secondary">{translateUi("Nếu dùng lại mẫu, hệ thống sẽ áp dụng công thức này")}</Typography>
                          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                            {templateFormulaBusiness}
                          </Typography>
                        </Box>
                      )}

                    <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap" }}>
                      {view.kind === "private" && view.override ? (
                        <>
                          <Button
                            size="small"
                            variant="contained"
                            startIcon={<EditOutlined />}
                            onClick={() => {
                              if (targetField?.scope === "project")
                                editProjectOverride(view.override as ProjectFormulaOverride);
                              else editOverride(view.override as FormulaOverride);
                            }}
                          >{translateUi("Sửa công thức riêng")}</Button>
                          <Button
                            size="small"
                            variant="outlined"
                            color="inherit"
                            onClick={() => setReturnToTemplateOverrideId(view.override?.id ?? null)}
                          >
                            {targetColumnFormula
                              ? translateUi("Dùng lại công thức mẫu…")
                              : translateUi("Xóa cấu hình riêng…")}
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="small"
                          variant="contained"
                          startIcon={<EditOutlined />}
                          disabled={!targetField || !selectedProject}
                          onClick={() => startNewOverride(view.months)}
                        >
                          {view.formula ? translateUi("Tùy chỉnh riêng") : translateUi("Tạo công thức riêng")}
                        </Button>
                      )}
                    </Stack>
                  </Stack>
                </Paper>
              ))}
            </Stack>
          </CardContent>
        </Card>
      )}

      {editorMode === "template" && (
        <Card variant="outlined">
          <CardContent>
            <Stack spacing={2}>
              <Box>
                <Typography variant="overline" color="primary">{translateUi("Công thức đang áp dụng")}</Typography>
                <Typography variant="h6">
                  {targetDisplayField?.label ?? translateUi("Chưa chọn trường")}
                  {targetField?.scope === "monthly" ? ` · ${columnLabels([resultColumn])}` : ""}
                </Typography>
              </Box>

              <Paper
                variant="outlined"
                sx={{ p: 2, bgcolor: targetColumnFormula ? "#F3FAFA" : "#FAFAFA" }}
              >
                <Stack spacing={1.25}>
                  <Stack
                    direction={{ xs: "column", sm: "row" }}
                    sx={{ justifyContent: "space-between", gap: 1, alignItems: { sm: "center" } }}
                  >
                    <Chip
                      size="small"
                      color={targetColumnFormula ? "primary" : "default"}
                      variant="outlined"
                      label={targetColumnFormula ? formulaSourceLabel : translateUi("Chưa cấu hình")}
                    />
                    <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 650 }}>
                      {targetField?.scope === "monthly"
                        ? translateUi("Áp dụng tất cả các tháng")
                        : translateUi("Áp dụng toàn bộ dự án")}
                    </Typography>
                  </Stack>

                  <Typography sx={{ fontWeight: 650, wordBreak: "break-word" }}>
                    {targetColumnFormula
                      ? astToBusinessExpression(
                          targetColumnFormula.ast,
                          state,
                          projectId,
                          resultColumn,
                        )
                      : translateUi("Mẫu chưa có công thức cho trường và cột này.")}
                  </Typography>

                  <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap" }}>
                    <Chip
                      size="small"
                      label={translateUi(`${templateProjectCount} dự án thuộc mẫu`)}
                      variant="outlined"
                    />
                    <Chip
                      size="small"
                      label={translateUi(`${templateInheritedProjectCount} dự án chỉ dùng mẫu`)}
                      variant="outlined"
                    />
                    {templatePrivateProjectCount > 0 && (
                      <Chip
                        size="small"
                        color="secondary"
                        label={translateUi(`${templatePrivateProjectCount} dự án có tùy chỉnh riêng`)}
                        variant="outlined"
                      />
                    )}
                  </Stack>

                  {templatePrivateProjectCount > 0 && (
                    <Typography variant="caption" color="text.secondary">{translateUi("Các phạm vi đã có công thức riêng sẽ không bị ghi đè; phần còn lại vẫn kế thừa công thức của mẫu.")}</Typography>
                  )}
                </Stack>
              </Paper>

              <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 1 }}>
                <Button
                  variant="contained"
                  startIcon={<EditOutlined />}
                  disabled={!targetField || !selectedTemplate}
                  onClick={openTemplateEditor}
                >
                  {targetColumnFormula ? translateUi("Sửa công thức mẫu") : translateUi("Tạo công thức mẫu")}
                </Button>
                {targetColumnFormula && (
                  <Button color="error" onClick={() => setDeleteTemplateFormulaOpen(true)}>{translateUi("Xóa công thức khỏi mẫu")}</Button>
                )}
              </Stack>
            </Stack>
          </CardContent>
        </Card>
      )}

      <Dialog
        open={deleteTemplateFormulaOpen}
        onClose={() => setDeleteTemplateFormulaOpen(false)}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle>{translateUi("Xóa công thức khỏi mẫu?")}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            <Alert severity="warning">{translateUi("Các dự án đang kế thừa mẫu sẽ không còn được tính tự động ở phạm vi này. Công thức riêng của từng dự án vẫn được giữ nguyên.")}</Alert>
            <Paper variant="outlined" sx={{ p: 2 }}>
              <Typography variant="overline" color="text.secondary">{translateUi("CÔNG THỨC SẼ BỊ XÓA")}</Typography>
              <Typography sx={{ mt: 0.5, fontWeight: 700 }}>
                {targetDisplayField?.label ?? target}
                {targetField?.scope === "monthly" ? ` · ${columnLabel(resultColumn)}` : ""}
              </Typography>
              <Typography variant="body2" sx={{ mt: 1, wordBreak: "break-word" }}>
                {templateFormulaBusiness || "—"}
              </Typography>
              <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap", mt: 1.5 }}>
                <Chip size="small" variant="outlined" label={translateUi(`Mẫu: ${selectedTemplate?.label}`)} />
                <Chip
                  size="small"
                  variant="outlined"
                  label={
                    targetField?.scope === "monthly"
                      ? translateUi("Áp dụng tất cả các tháng chưa ghi đè")
                      : translateUi("Áp dụng toàn bộ dự án chưa ghi đè")
                  }
                />
                <Chip
                  size="small"
                  color="warning"
                  variant="outlined"
                  label={translateUi(`${templateProjectCount} dự án thuộc mẫu`)}
                />
              </Stack>
            </Paper>
            {templatePrivateProjectCount > 0 && (
              <Typography variant="body2" color="text.secondary">
                {templatePrivateProjectCount} {translateUi("dự án có ít nhất một cấu hình riêng. Các cấu hình riêng đó không bị xóa; chỉ phần đang kế thừa công thức mẫu bị ảnh hưởng.")}</Typography>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button color="inherit" onClick={() => setDeleteTemplateFormulaOpen(false)}>{translateUi("Giữ lại công thức")}</Button>
          <Button color="error" variant="contained" onClick={confirmRemoveDefault}>{translateUi("Xóa công thức khỏi mẫu")}</Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(returnToTemplateOverride)}
        onClose={() => setReturnToTemplateOverrideId(null)}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle>
          {targetColumnFormula ? translateUi("Dùng lại công thức mẫu?") : translateUi("Xóa cấu hình riêng?")}
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            <Typography color="text.secondary">{translateUi("Kiểm tra thay đổi trước khi xóa cấu hình riêng của dự án này.")}</Typography>

            <Paper variant="outlined" sx={{ p: 2 }}>
              <Stack direction="row" sx={{ justifyContent: "space-between", gap: 1 }}>
                <Typography variant="overline" color="secondary.main">{translateUi("Đang áp dụng · cấu hình riêng")}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {returnToTemplateScopeLabel}
                </Typography>
              </Stack>
              <Typography sx={{ mt: 0.75, fontWeight: 650, wordBreak: "break-word" }}>
                {returnToTemplateFormula
                  ? astToBusinessExpression(
                      returnToTemplateFormula.ast,
                      state,
                      projectId,
                      resultColumn,
                    )
                  : "—"}
              </Typography>
            </Paper>

            {targetColumnFormula ? (
              <Paper
                variant="outlined"
                sx={{ p: 2, bgcolor: "#F3FAFA", borderColor: "primary.light" }}
              >
                <Typography variant="overline" color="primary">{translateUi("Sau khi quay lại ·")}{" "}
                  {selectedTemplate ? translateUi(`mẫu ${selectedTemplate.label}`) : translateUi("công thức nền")}
                </Typography>
                <Typography sx={{ mt: 0.75, fontWeight: 650, wordBreak: "break-word" }}>
                  {templateFormulaBusiness}
                </Typography>
              </Paper>
            ) : (
              <Alert severity="warning">{translateUi("Mẫu hiện chưa có công thức cho trường này. Sau khi xóa cấu hình riêng, trường sẽ không còn được tính tự động.")}</Alert>
            )}

            <Typography variant="body2" color="text.secondary">{translateUi("Cấu hình riêng sẽ bị xóa. Thao tác này không sửa công thức của mẫu và không ảnh hưởng đến các dự án khác.")}</Typography>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button color="inherit" onClick={() => setReturnToTemplateOverrideId(null)}>{translateUi("Hủy")}</Button>
          <Button color="error" variant="contained" onClick={confirmReturnToTemplate}>
            {targetColumnFormula ? translateUi("Xóa công thức riêng và dùng mẫu") : translateUi("Xóa cấu hình riêng")}
          </Button>
        </DialogActions>
      </Dialog>

      <FormulaEditorSurface
        open={editorMode === "project" ? projectEditorOpen : templateEditorOpen}
        title={
          editorMode === "project"
            ? isReadOnlyDefault
              ? translateUi("Cấu hình công thức")
              : editingOverrideId
                ? translateUi("Sửa công thức riêng")
                : translateUi("Tạo công thức riêng")
            : targetColumnFormula
              ? translateUi("Sửa công thức mẫu")
              : translateUi("Tạo công thức mẫu")
        }
        context={[
          editorMode === "template"
            ? selectedTemplate?.label
            : selectedProject
              ? `${selectedProject.name}`
              : undefined,
          targetDisplayField?.label,
          targetField?.scope === "monthly" ? columnLabels([resultColumn]) : undefined,
        ]
          .filter(Boolean)
          .join(" / ")}
        actions={
          quickEditor || targetField?.scope === "monthly" ? (
            <Stack direction="row" sx={{ alignItems: "center", gap: 0.75, flexWrap: "wrap" }}>
              {quickEditor && editorMode === "project" && (
                <Chip
                  size="small"
                  color={
                    formulaScope === "override" || quickHasPrivateFormula ? "secondary" : "primary"
                  }
                  variant={formulaScope === "override" ? "filled" : "outlined"}
                  label={
                    formulaScope === "override" ? translateUi("Đang sửa công thức riêng") : quickFormulaStatus
                  }
                />
              )}
              {editorMode === "project" && !isReadOnlyDefault && canEditQuickTemplate && (
                <Button size="small" variant="outlined" onClick={requestQuickTemplateEditor}>
                  {hasExistingTemplateFormula ? translateUi("Sửa công thức mẫu") : translateUi("Tạo công thức mẫu")}
                </Button>
              )}
              {quickEditor && editorMode === "template" && (
                <Button
                  size="small"
                  onClick={requestReturnToProjectFormula}
                  disabled={saving}
                >{translateUi("Về công thức dự án")}</Button>
              )}
              {quickEditor &&
                editorMode === "project" &&
                !quickEditor.columnId &&
                targetField?.scope === "monthly" && (
                  <TextField
                    select
                    size="small"
                    label={translateUi("Cột nhận kết quả")}
                    value={resultColumn}
                    onChange={(event) => selectResultColumn(event.target.value)}
                    sx={{ minWidth: 150 }}
                  >
                    {state.monthlyColumns.map((column) => (
                      <MenuItem
                        key={column.id}
                        value={column.id}
                        disabled={!allowedResultColumns(target).includes(column.id)}
                      >
                        {column.label}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              {targetField?.scope === "monthly" && (
                formulaScope === "override" && !isReadOnlyDefault ? (
                  <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, flexWrap: "wrap" }}>
                    {quickEditor?.month != null && (
                      <Button
                        size="small"
                        variant={
                          overrideMonths.length === 1 && overrideMonths[0] === quickEditor.month
                            ? "contained"
                            : "outlined"
                        }
                        onClick={() => {
                          setOverrideMonths([quickEditor.month!]);
                          setEditorOptionsDirty(true);
                        }}
                      >
                        {translateMonth(quickEditor.month)}
                      </Button>
                    )}
                    <Button
                      size="small"
                      variant={
                        overrideMonths.length === allPeriodMonths.length ? "contained" : "outlined"
                      }
                      onClick={() => {
                        setOverrideMonths([...allPeriodMonths]);
                        setEditorOptionsDirty(true);
                      }}
                    >
                      {translateUi("Cả năm")}
                    </Button>
                    <Button
                      size="small"
                      variant="text"
                      onClick={() => setMonthPickerOpen(true)}
                    >
                      {overrideMonths.length !== allPeriodMonths.length &&
                      !(
                        quickEditor?.month != null &&
                        overrideMonths.length === 1 &&
                        overrideMonths[0] === quickEditor.month
                      )
                        ? formatMonthApplication(overrideMonths, allPeriodMonths)
                        : translateUi("Chọn tháng…")}
                    </Button>
                  </Stack>
                ) : (
                  <Chip
                    size="small"
                    variant="outlined"
                    label={formatMonthApplication(allPeriodMonths, allPeriodMonths)}
                  />
                )
              )}
            </Stack>
          ) : undefined
        }
        onClose={requestCloseEditor}
        saving={saving}
      >
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "minmax(0, 1fr)",
              lg: "minmax(390px, 9fr) minmax(300px, 7fr) minmax(230px, 4fr)",
            },
            gridTemplateAreas: {
              xs: message
                ? '"message" "formula" "data" "functions"'
                : '"formula" "data" "functions"',
              lg: message
                ? '"message message message" "formula data functions"'
                : '"formula data functions"',
            },
            gridTemplateRows: {
              lg: message ? "auto minmax(0, 1fr)" : "minmax(0, 1fr)",
            },
            gap: 2,
            height: { lg: "100%" },
            minHeight: 0,
            alignItems: "start",
          }}
        >
          {message && (
            <Alert
              severity={message.severity}
              onClose={() => setMessage(null)}
              sx={{ gridArea: "message" }}
            >
              {message.text}
            </Alert>
          )}
          <Box
            sx={{
              display: "contents",
            }}
          >
            {isReadOnlyDefault ? (
              <Card variant="outlined" sx={{ gridColumn: "1 / -1", minWidth: 0 }}>
                <CardContent>
                  <Stack spacing={2}>
                    <Stack
                      direction={{ xs: "column", md: "row" }}
                      sx={{ justifyContent: "space-between", gap: 1 }}
                    >
                      <Box>
                        <Typography variant="overline" color="primary">{translateUi("Công thức của")} {targetDisplayField?.label ?? translateUi("trường đang chọn")}
                        </Typography>
                        <Typography variant="h6">
                          {selectedProject ? `${selectedProject.name}` : translateUi("Chưa chọn dự án")}
                        </Typography>
                      </Box>
                      <Typography variant="overline" color="primary">
                        {targetTemplateFormula && selectedTemplate
                          ? translateUi(`Kế thừa từ mẫu ${selectedTemplate.label}`)
                          : translateUi("Công thức nền · chỉ xem")}
                      </Typography>
                    </Stack>

                    <Box
                      sx={{
                        display: "grid",
                        gridTemplateColumns: {
                          xs: "minmax(0, 1fr)",
                          lg: "repeat(2, minmax(0, 1fr))",
                        },
                        gap: 1.5,
                      }}
                    >
                      <Paper variant="outlined" sx={{ p: 2, bgcolor: "#F7FAFA" }}>
                        <Stack
                          direction="row"
                          sx={{ justifyContent: "space-between", gap: 1, flexWrap: "wrap" }}
                        >
                          <Chip
                            size="small"
                            color="primary"
                            variant="outlined"
                            label={
                              selectedTemplate ? translateUi(`Mẫu ${selectedTemplate.label}`) : translateUi("Công thức nền")
                            }
                          />
                          <Typography variant="caption" color="text.secondary">
                            {targetField?.scope === "monthly"
                              ? translateUi(`Áp dụng: ${inheritedCoverageLabel}`)
                              : projectOverrides.length
                                ? translateUi("Đang bị công thức riêng thay thế")
                                : translateUi("Đang áp dụng")}
                          </Typography>
                        </Stack>
                        <Typography sx={{ mt: 1.25, fontWeight: 650, wordBreak: "break-word" }}>
                          {inheritedFormulaBusiness || translateUi("Mẫu chưa có công thức cho trường này")}
                        </Typography>
                      </Paper>

                      {[...projectOverrides, ...projectMonthlyOverridesForTarget].map(
                        (override) => (
                          <Paper
                            key={override.id}
                            variant="outlined"
                            sx={{ p: 2, bgcolor: "#FFF9F4", borderColor: "secondary.light" }}
                          >
                            <Stack
                              direction="row"
                              sx={{ justifyContent: "space-between", gap: 1, flexWrap: "wrap" }}
                            >
                              <Chip size="small" color="secondary" label={translateUi("Công thức riêng")} />
                              <Typography variant="caption" color="text.secondary">
                                {"months" in override
                                  ? formatMonthApplication(override.months, allPeriodMonths)
                                  : translateUi("Toàn bộ dự án")}
                              </Typography>
                            </Stack>
                            <Typography sx={{ mt: 1.25, fontWeight: 650, wordBreak: "break-word" }}>
                              {astToBusinessExpression(
                                override.formula.ast,
                                state,
                                projectId,
                                resultColumn,
                              )}
                            </Typography>
                            <Button
                              size="small"
                              startIcon={<EditOutlined />}
                              onClick={() =>
                                "months" in override
                                  ? editOverride(override)
                                  : editProjectOverride(override)
                              }
                              sx={{ mt: 1.5 }}
                            >{translateUi("Sửa công thức riêng")}</Button>
                          </Paper>
                        ),
                      )}
                    </Box>

                    <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap" }}>
                      {(targetField?.scope === "monthly" || !projectOverrides.length) && (
                        <Button
                          variant="contained"
                          disabled={!targetField || !selectedProject}
                          onClick={() =>
                            startNewOverride(
                              quickEditor?.month != null &&
                                storedInheritedMonths.includes(quickEditor.month)
                                ? [quickEditor.month]
                                : targetField?.scope === "monthly" && storedInheritedMonths.length
                                  ? storedInheritedMonths
                                  : undefined,
                            )
                          }
                        >
                          {targetField?.scope === "monthly"
                            ? translateUi("Thêm công thức riêng")
                            : translateUi("Tùy chỉnh riêng cho dự án này")}
                        </Button>
                      )}
                      {canEditQuickTemplate && (
                        <Button variant="outlined" onClick={requestQuickTemplateEditor}>
                          {hasExistingTemplateFormula ? translateUi("Sửa công thức mẫu") : translateUi("Tạo công thức mẫu")}
                        </Button>
                      )}
                      {privateCoverageLabel !== "Chưa có" && (
                        <Chip
                          size="small"
                          color="secondary"
                          variant="outlined"
                          label={translateUi(`Phạm vi riêng: ${privateCoverageLabel}`)}
                        />
                      )}
                    </Stack>
                  </Stack>
                </CardContent>
              </Card>
            ) : (
              <>
                <Dialog
                  open={monthPickerOpen}
                  onClose={() => setMonthPickerOpen(false)}
                  fullWidth
                  maxWidth="sm"
                >
                  <DialogTitle sx={{ pr: 7 }}>
                    <Typography variant="h6" component="div">{translateUi("Chọn tháng áp dụng")}</Typography>
                    <Typography variant="body2" color="text.secondary">{translateUi("Công thức riêng chỉ thay thế công thức chung tại những tháng được chọn.")}</Typography>
                    <IconButton
                      aria-label={translateUi("Đóng chọn tháng áp dụng")}
                      onClick={() => setMonthPickerOpen(false)}
                      sx={{ position: "absolute", right: 12, top: 12 }}
                    >
                      <CloseRounded />
                    </IconButton>
                  </DialogTitle>
                  <DialogContent dividers>
                    <FormControl fullWidth sx={{ mt: 1 }}>
                      <InputLabel>{translateUi("Tháng áp dụng")}</InputLabel>
                      <Select
                        multiple
                        label={translateUi("Tháng áp dụng")}
                        value={overrideMonths}
                        onChange={(event) => {
                          setOverrideMonths(event.target.value as number[]);
                          setEditorOptionsDirty(true);
                        }}
                        renderValue={(items) => formatMonthRange(items, allPeriodMonths)}
                      >
                        {state.periods.map((period) => (
                          <MenuItem key={period.month} value={period.month}>
                            {period.label}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                    <Stack direction="row" sx={{ gap: 0.5, mt: 0.5 }}>
                      <Button
                        size="small"
                        onClick={() => {
                          setOverrideMonths(state.periods.map((period) => period.month));
                          setEditorOptionsDirty(true);
                        }}
                      >{translateUi("Cả năm")}</Button>
                      <Button
                        size="small"
                        onClick={() => {
                          setOverrideMonths([]);
                          setEditorOptionsDirty(true);
                        }}
                      >{translateUi("Bỏ chọn")}</Button>
                    </Stack>
                    {overlappingCoverageLabels.length > 0 && (
                      <Alert severity="warning" sx={{ mt: 1.5 }}>{translateUi("Cấu hình mới sẽ thay thế")} {overlappingCoverageLabels.join("; ")} {translateUi("trong công thức cũ. Những tháng không giao nhau vẫn được giữ nguyên.")}</Alert>
                    )}
                  </DialogContent>
                  <DialogActions>
                    <Button onClick={() => setMonthPickerOpen(false)}>Xong</Button>
                  </DialogActions>
                </Dialog>

                <Dialog
                  open={showReferenceDetails}
                  onClose={() => setShowReferenceDetails(false)}
                  fullWidth
                  maxWidth="sm"
                >
                  <DialogTitle sx={{ pr: 7 }}>
                    <Typography variant="h6" component="div">{translateUi("Thay đổi tham chiếu")}</Typography>
                    <Typography variant="body2" color="text.secondary">{translateUi("Thiết lập cột và thời điểm cho trường dữ liệu được chèn tiếp theo.")}</Typography>
                    <IconButton
                      aria-label={translateUi("Đóng thay đổi tham chiếu")}
                      onClick={() => setShowReferenceDetails(false)}
                      sx={{ position: "absolute", right: 12, top: 12 }}
                    >
                      <CloseRounded />
                    </IconButton>
                  </DialogTitle>
                  <DialogContent dividers>
                    <Stack spacing={2}>
                      <TextField
                        select
                        fullWidth
                        label={translateUi("Cột tham chiếu")}
                        value={
                          targetField?.scope === "monthly" && referenceColumn === resultColumn
                            ? SAME_RESULT_COLUMN
                            : referenceColumn
                        }
                        helperText={
                          referenceColumn === SAME_RESULT_COLUMN
                            ? translateUi(`Mặc định theo cột nhận kết quả: ${resolvedReferenceColumnLabel}.`)
                            : translateUi("Trường tháng được chèn tiếp theo sẽ đọc từ cột này.")
                        }
                        onChange={(event) => setReferenceColumn(event.target.value)}
                      >
                        {targetField?.scope === "monthly" && (
                          <MenuItem value={SAME_RESULT_COLUMN}>
                            {resolvedReferenceColumnLabel} {translateUi("(mặc định)")}</MenuItem>
                        )}
                        {state.monthlyColumns
                          .filter(
                            (item) => targetField?.scope !== "monthly" || item.id !== resultColumn,
                          )
                          .map((item) => (
                            <MenuItem key={item.id} value={item.id}>
                              {advanced ? `${item.label} · ${item.code}` : item.label}
                            </MenuItem>
                          ))}
                      </TextField>

                      <TextField
                        select
                        fullWidth
                        label={translateUi("Thời điểm tham chiếu")}
                        value={periodKind}
                        onChange={(event) =>
                          setPeriodKind(event.target.value as PeriodSelector["kind"])
                        }
                      >
                        {[
                          { value: "current", label: translateUi("Tháng hiện tại") },
                          { value: "previous", label: translateUi("Tháng trước") },
                          { value: "next", label: translateUi("Tháng sau") },
                          { value: "offset", label: translateUi("N tháng trước/sau") },
                          { value: "specific", label: translateUi("Một tháng cụ thể") },
                          { value: "range", label: translateUi("Khoảng tháng") },
                          { value: "selected", label: translateUi("Danh sách tháng") },
                          { value: "even", label: translateUi("Các tháng chẵn") },
                          { value: "odd", label: translateUi("Các tháng lẻ") },
                          { value: "ytd", label: translateUi("Từ đầu năm đến tháng hiện tại") },
                        ].map((item) => (
                          <MenuItem key={item.value} value={item.value}>
                            {advanced ? `${item.label} · ${item.value}` : item.label}
                          </MenuItem>
                        ))}
                      </TextField>

                      {periodKind === "offset" && (
                        <TextField
                          fullWidth
                          type="number"
                          label={translateUi("Khoảng cách tháng (âm = trước)")}
                          value={periodA}
                          onChange={(event) => setPeriodA(Number(event.target.value))}
                        />
                      )}

                      {periodKind === "specific" && (
                        <TextField
                          select
                          fullWidth
                          label={translateUi("Tháng tham chiếu")}
                          value={periodA}
                          onChange={(event) => setPeriodA(Number(event.target.value))}
                        >
                          {state.periods.map((period) => (
                            <MenuItem key={period.month} value={period.month}>
                              {period.label}
                            </MenuItem>
                          ))}
                        </TextField>
                      )}

                      {periodKind === "range" && (
                        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
                          <TextField
                            select
                            fullWidth
                            label={translateUi("Từ tháng")}
                            value={periodA}
                            onChange={(event) => setPeriodA(Number(event.target.value))}
                          >
                            {state.periods.map((period) => (
                              <MenuItem key={period.month} value={period.month}>
                                T{period.month}
                              </MenuItem>
                            ))}
                          </TextField>
                          <TextField
                            select
                            fullWidth
                            label={translateUi("Đến tháng")}
                            value={periodB}
                            onChange={(event) => setPeriodB(Number(event.target.value))}
                          >
                            {state.periods.map((period) => (
                              <MenuItem key={period.month} value={period.month}>
                                T{period.month}
                              </MenuItem>
                            ))}
                          </TextField>
                        </Stack>
                      )}

                      {periodKind === "selected" && (
                        <FormControl fullWidth>
                          <InputLabel>{translateUi("Danh sách tháng tham chiếu")}</InputLabel>
                          <Select
                            multiple
                            label={translateUi("Danh sách tháng tham chiếu")}
                            value={selectedMonths}
                            onChange={(event) => setSelectedMonths(event.target.value as number[])}
                            renderValue={(items) => formatMonthRange(items, allPeriodMonths)}
                          >
                            {state.periods.map((period) => (
                              <MenuItem key={period.month} value={period.month}>
                                {period.label}
                              </MenuItem>
                            ))}
                          </Select>
                        </FormControl>
                      )}
                    </Stack>
                  </DialogContent>
                  <DialogActions>
                    <Button onClick={() => setShowReferenceDetails(false)}>Xong</Button>
                  </DialogActions>
                </Dialog>

                {
                  <>
                    <Box
                      sx={{
                        display: "contents",
                      }}
                    >
                      <Card
                        variant="outlined"
                        sx={{
                          gridArea: "data",
                          minWidth: 0,
                          minHeight: 0,
                          maxHeight: { lg: "100%" },
                          overflowY: { lg: "auto" },
                        }}
                      >
                        <CardContent sx={{ minHeight: 0 }}>
                          <Typography variant="overline" color="primary">{translateUi("2 · Chọn dữ liệu")}</Typography>
                          <Stack
                            direction={{ xs: "column", sm: "row" }}
                            sx={{
                              mt: 0.75,
                              gap: 0.75,
                              alignItems: { sm: "center" },
                              justifyContent: "space-between",
                              flexWrap: "wrap",
                            }}
                          >
                            {(targetField?.scope === "monthly" || showMonthlySources) && (
                              <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", flexWrap: "wrap", minWidth: 0 }}>
                                <Typography variant="caption" color="text.secondary">
                                  {translateUi("Đang chèn:")}{" "}
                                  <Box component="span" sx={{ color: "text.primary", fontWeight: 650 }}>
                                    {resolvedReferenceColumnLabel} · {periodLabel(referencePeriod())}
                                  </Box>
                                </Typography>
                                <Button
                                  size="small"
                                  variant="outlined"
                                  onClick={() => setShowReferenceDetails(true)}
                                  sx={{ py: 0.25, px: 1, minHeight: 26, fontSize: 12 }}
                                >{translateUi("Thay đổi")}</Button>
                              </Stack>
                            )}
                            {targetField?.scope === "project" && (
                              <Button
                                size="small"
                                variant={showMonthlySources ? "outlined" : "text"}
                                onClick={() => setShowMonthlySources((current) => !current)}
                              >
                                {showMonthlySources
                                  ? translateUi("Chỉ hiện thông tin dự án")
                                  : translateUi("Dùng thêm dữ liệu theo tháng")}
                              </Button>
                            )}
                          </Stack>
                          <TextField
                            fullWidth
                            size="small"
                            label={translateUi("Tìm trường dữ liệu")}
                            placeholder={translateUi("Nhập tên, mã hoặc hậu tố")}
                            value={fieldSearch}
                            onChange={(event) => setFieldSearch(event.target.value)}
                            sx={{ mt: 1.25 }}
                          />
                          {visibleGroups.length === 0 && (
                            <Alert severity="info" sx={{ mt: 1.25 }}>{translateUi("Không tìm thấy trường phù hợp với “")}{fieldSearch}”.
                            </Alert>
                          )}
                          {visibleGroups.map((group) => (
                            <Box key={group.title} sx={{ mt: 1.5 }}>
                              <Typography variant="subtitle2" gutterBottom>
                                {group.title}
                              </Typography>
                              <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap" }}>
                                {group.fields.map((field) => {
                                  const baseField = fieldDefinitionForProject(
                                    state,
                                    projectId,
                                    field.id,
                                  );
                                  const availableColumns =
                                    field.scope === "monthly"
                                      ? state.monthlyColumns
                                          .filter((column) =>
                                            monthlyFieldAllowsColumn(
                                              state,
                                              projectId,
                                              field.id,
                                              column.id,
                                            ),
                                          )
                                          .map((column) => column.label)
                                          .join(", ")
                                      : "";
                                  const sourceFormula = baseFormulaForProject(
                                    state,
                                    projectId,
                                    baseField,
                                    resolvedReferenceColumn,
                                  );
                                  const isSelfReference =
                                    field.id === target &&
                                    (field.scope === "project" ||
                                      (resolvedReferenceColumn === resultColumn &&
                                        periodKind === "current"));
                                  return (
                                    <Tooltip
                                      key={field.id}
                                      arrow
                                      title={
                                        isSelfReference ? (
                                          translateUi("Không thể tham chiếu chính ô đang tính.")
                                        ) : (
                                          <Stack spacing={0.35} sx={{ py: 0.25 }}>
                                            <Typography variant="body2" sx={{ fontWeight: 750 }}>
                                              {field.label}
                                            </Typography>
                                            {baseField && baseField.label !== field.label && (
                                              <Typography variant="caption">{translateUi("Trường chung:")} {baseField.label}
                                              </Typography>
                                            )}
                                            <Typography variant="caption">{translateUi("Phạm vi:")} {fieldScopeLabel(field.scope)}
                                              {field.suffix ? translateUi(` · Hậu tố: ${field.suffix}`) : ""}
                                            </Typography>
                                            {availableColumns && (
                                              <Typography variant="caption">{translateUi("Có dữ liệu tại:")} {availableColumns}
                                              </Typography>
                                            )}
                                            {sourceFormula && (
                                              <Typography variant="caption">{translateUi("Công thức:")}{" "}
                                                {astToBusinessExpression(
                                                  sourceFormula.ast,
                                                  state,
                                                  projectId,
                                                )}
                                              </Typography>
                                            )}
                                          </Stack>
                                        )
                                      }
                                    >
                                      <span>
                                        <Chip
                                          clickable={!isSelfReference}
                                          disabled={isSelfReference}
                                          color={field.id === target ? "secondary" : "default"}
                                          variant="outlined"
                                          label={`${field.label}${field.suffix ? ` · ${field.suffix}` : ""}`}
                                          onClick={() => {
                                            if (!isSelfReference) addReference(field.id);
                                          }}
                                        />
                                      </span>
                                    </Tooltip>
                                  );
                                })}
                              </Stack>
                            </Box>
                          ))}
                        </CardContent>
                      </Card>
                      <Card
                        variant="outlined"
                        sx={{
                          gridArea: "functions",
                          minWidth: 0,
                          minHeight: 0,
                          maxHeight: { lg: "100%" },
                          overflowY: { lg: "auto" },
                        }}
                      >
                        <CardContent>
                          <Typography variant="overline" color="primary">{translateUi("3 · Hàm và toán tử")}</Typography>
                          {[
                            {
                              title: translateUi("Tính toán"),
                              codes: new Set(["ROUND", "ROUNDUP", "ROUNDDOWN", "ABS"]),
                            },
                            {
                              title: translateUi("Điều kiện"),
                              codes: new Set([
                                "IF",
                                "IFBLANK",
                                "IFERROR",
                                "AND",
                                "OR",
                                "NOT",
                                "ISBLANK",
                                "ISNUMBER",
                                "ISTEXT",
                              ]),
                            },
                            {
                              title: translateUi("Tổng hợp"),
                              codes: new Set([
                                "SUM",
                                "AVERAGE",
                                "MIN",
                                "MAX",
                                "COUNT",
                                "SUMPRODUCT",
                                "LAST",
                                "CUMSUM",
                              ]),
                            },
                          ].map((group) => {
                            const items = functionCatalog.filter((item) =>
                              group.codes.has(item.code),
                            );
                            if (!items.length) return null;
                            return (
                              <Box key={group.title} sx={{ mt: 1.25 }}>
                                <Typography
                                  variant="caption"
                                  color="text.secondary"
                                  sx={{ display: "block", fontWeight: 700, mb: 0.75 }}
                                >
                                  {group.title}
                                </Typography>
                                <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap" }}>
                                  {items.map((item) => (
                                    <Tooltip
                                      key={item.code}
                                      arrow
                                      title={`${item.syntax} — ${translateUi(item.description)}`}
                                    >
                                      <Chip
                                        clickable
                                        size="small"
                                        label={advanced ? item.syntax : item.label}
                                        onClick={() => editorRef.current?.insertFunction(item.code)}
                                      />
                                    </Tooltip>
                                  ))}
                                </Stack>
                              </Box>
                            );
                          })}
                        </CardContent>
                      </Card>
                    </Box>
                  </>
                }

                <Card
                  variant="outlined"
                  sx={{
                    gridArea: "formula",
                    minWidth: 0,
                    minHeight: 0,
                    maxHeight: { lg: "100%" },
                    overflowY: { lg: "auto" },
                    boxShadow: { lg: "0 8px 20px rgba(23,43,48,.06)" },
                  }}
                >
                  <CardContent>
                    <Stack
                      direction="row"
                      sx={{ justifyContent: "space-between", alignItems: "center", gap: 1 }}
                    >
                      <Box>
                        <Typography variant="overline" color="primary">
                          {editorMode === "template" ? translateUi("1 · Công thức mẫu") : translateUi("1 · Soạn biểu thức")}
                        </Typography>
                        <Typography variant="h6">
                          {editorMode === "project"
                            ? translateUi("Soạn biểu thức")
                            : `${targetDisplayField?.label ?? ""}${advanced && targetField?.code ? ` · ${targetField.id}` : ""}`}
                        </Typography>
                      </Box>
                      {quickEditor && editingOverrideId && (
                        <Button
                          color="inherit"
                          variant="outlined"
                          onClick={() => setReturnToTemplateOverrideId(editingOverrideId)}
                        >
                          {targetColumnFormula ? translateUi("Quay lại công thức mẫu…") : translateUi("Xóa công thức riêng…")}
                        </Button>
                      )}
                    </Stack>
                    {impactTemplateId && (
                      <Alert
                        severity={templateImpact === null ? "info" : "warning"}
                        sx={{ mt: 1.5 }}
                      >
                        {templateImpact === null
                          ? translateUi("Đang tải số dự án chịu ảnh hưởng…")
                          : templateImpact === "unavailable"
                            ? translateUi("Chưa tải được số dự án chịu ảnh hưởng. Thay đổi sẽ áp dụng ở các phần đang dùng công thức mẫu.")
                            : translateUi(`Thay đổi sẽ áp dụng cho ${templateImpact} dự án ở những phần đang dùng công thức mẫu.`)}
                      </Alert>
                    )}
                    {/(^|\W)ROUND(?:UP|DOWN)?\s*\(/i.test(internal) && (
                      <Alert severity="warning" sx={{ mt: 1.5 }}>{translateUi("ROUND, ROUNDUP và ROUNDDOWN thay đổi giá trị tính toán thật nên các công thức phụ thuộc cũng nhận giá trị đã làm tròn. Nếu chỉ muốn giao diện bớt số lẻ, hãy cấu hình “Số lẻ khi hiển thị” của trường.")}</Alert>
                    )}
                    <FormulaExpressionEditor
                      ref={editorRef}
                      tokens={tokens}
                      revision={editorRevision}
                      onChange={setExpression}
                      referenceContext={{
                        state,
                        fields: groups.flatMap((group) => group.fields),
                        projectId,
                        columnId: resultColumn,
                        validate: (reference) => {
                          if (reference.kind !== "fieldReference") return undefined;
                          const field = fieldDefinitionForProject(
                            state,
                            projectId,
                            reference.fieldId,
                          );
                          const column = reference.columnId ?? resultColumn;
                          if (
                            field?.id === target &&
                            (field.scope === "project" ||
                              (column === resultColumn &&
                                (reference.period?.kind ?? "current") === "current"))
                          )
                            return translateUi("Không thể tham chiếu chính ô đang tính.");
                          if (field?.scope !== "monthly") return undefined;
                          const templateColumns = selectedTemplate?.fields.find(
                            (item) => item.fieldId === field.id,
                          )?.allowedColumnIds;
                          const allowed =
                            editorMode === "template"
                              ? !templateColumns?.length || templateColumns.includes(column)
                              : monthlyFieldAllowsColumn(state, projectId, field.id, column);
                          return allowed
                            ? undefined
                            : translateUi("Trường này chưa được cấu hình cho cột đã chọn.");
                        },
                      }}
                    />
                    {parenthesisAnalysis.missingClosingCount > 0 &&
                      parenthesisAnalysis.unexpectedClosingIndexes.length === 0 && (
                        <Alert
                          severity="warning"
                          sx={{ mt: 1 }}
                          action={
                            <Button
                              color="inherit"
                              size="small"
                              onClick={() =>
                                editorRef.current?.appendClosingParentheses(
                                  parenthesisAnalysis.missingClosingCount,
                                )
                              }
                            >{translateUi("Bổ sung ngay")}</Button>
                          }
                        >{translateUi("Thiếu")} {parenthesisAnalysis.missingClosingCount} {translateUi("dấu ) ở cuối công thức. Nếu bấm lưu, hệ thống sẽ tự bổ sung.")}</Alert>
                      )}
                    {parenthesisAnalysis.unexpectedClosingIndexes.length > 0 && (
                      <Alert severity="error" sx={{ mt: 1 }}>{translateUi("Dấu ) tại vị trí")} {parenthesisAnalysis.unexpectedClosingIndexes[0] + 1} {translateUi("không có dấu ( tương ứng. Dấu lỗi đã được đánh dấu trong công thức.")}</Alert>
                    )}
                    {!parenthesisAnalysis.unexpectedClosingIndexes.length && previewAstDiagnostic && (
                      <Alert severity="error" sx={{ mt: 1 }}>
                        {previewAstDiagnostic}
                      </Alert>
                    )}
                    {backendPreview.error && (
                      <Alert severity="warning">{backendPreview.error}</Alert>
                    )}
                    {backendPreview.loading && (
                      <Typography variant="caption">{translateUi("Đang tính trên máy chủ…")}</Typography>
                    )}
                    <PreviewPanel
                      state={state}
                      targetField={targetField ? forProject(targetField) : undefined}
                      projectId={projectId}
                      month={month}
                      setMonth={setMonth}
                      advanced={advanced}
                      preview={preview}
                      monthlyPreview={
                        (targetField?.scope === "monthly" && {
                          ast: previewAst,
                          columnId: resultColumn,
                          months: formulaScope === "override" ? overrideMonths : allPeriodMonths,
                          formulaOptions: previewFormulaOptions,
                        }) ||
                        undefined
                      }
                      showMonthContext={targetField?.scope === "monthly" || showMonthlySources}
                      templateMode={editorMode === "template" && !quickEditor}
                      previewProjects={templatePreviewProjects}
                      onProject={selectProject}
                    />
                    <Paper
                      variant="outlined"
                      sx={{
                        mt: 1.5,
                        p: 1.25,
                        bgcolor: "background.paper",
                      }}
                    >
                      <Stack spacing={1}>
                        <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                          <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>
                            {translateUi("Khi lỗi (vd chia cho 0):")}
                          </Typography>
                          <TextField
                            select
                            size="small"
                            disabled={!canEditScope}
                            value={onErrorOption}
                            onChange={(event) => {
                              setOnErrorOption(event.target.value as "error" | "null" | "zero");
                              setEditorOptionsDirty(true);
                            }}
                            sx={{ minWidth: 145, "& .MuiInputBase-input": { py: 0.45, fontSize: 12.5 } }}
                          >
                            <MenuItem value="null" sx={{ fontSize: 12.5 }}>{translateUi("Để trống (—)")}</MenuItem>
                            <MenuItem value="zero" sx={{ fontSize: 12.5 }}>{translateUi("Trả về 0")}</MenuItem>
                            <MenuItem value="error" sx={{ fontSize: 12.5 }}>{translateUi("Báo lỗi")}</MenuItem>
                          </TextField>
                        </Stack>
                        {targetField?.scope === "monthly" && (
                          <Stack direction="row" sx={{ gap: 2, flexWrap: "wrap", alignItems: "center" }}>
                            <FormControlLabel
                              sx={{ m: 0 }}
                              control={
                                <Checkbox
                                  size="small"
                                  sx={{ p: 0.4, mr: 0.25 }}
                                  disabled={!canEditScope}
                                  checked={onlyFromStartMonthOption}
                                  onChange={(event) => {
                                    setOnlyFromStartMonthOption(event.target.checked);
                                    setEditorOptionsDirty(true);
                                  }}
                                />
                              }
                              label={
                                <Typography variant="caption">
                                  {translateUi("Chỉ tính từ tháng bắt đầu của dự án")}
                                </Typography>
                              }
                            />
                            <FormControlLabel
                              sx={{ m: 0 }}
                              control={
                                <Checkbox
                                  size="small"
                                  sx={{ p: 0.4, mr: 0.25 }}
                                  disabled={!canEditScope}
                                  checked={blankWhenInputsEmptyOption}
                                  onChange={(event) => {
                                    setBlankWhenInputsEmptyOption(event.target.checked);
                                    setEditorOptionsDirty(true);
                                  }}
                                />
                              }
                              label={
                                <Typography variant="caption">
                                  {translateUi("Để trống nếu tháng chưa nhập dữ liệu")}
                                </Typography>
                              }
                            />
                          </Stack>
                        )}
                        <Stack
                          direction={{ xs: "column", md: "row" }}
                          sx={{
                            gap: 1,
                            justifyContent: "flex-end",
                            alignItems: { md: "center" },
                          }}
                        >
                          {!canSave && saveDisabledReason && hasUnsavedEditorChanges && (
                            <Typography
                              variant="caption"
                              color="warning.main"
                              sx={{ mr: "auto" }}
                            >
                              {saveDisabledReason}
                            </Typography>
                          )}
                          <Tooltip title={!canSave ? saveDisabledReason : ""} arrow>
                            <span>
                              <Button
                                variant="contained"
                                startIcon={<SaveRounded />}
                                disabled={!canSave || saving}
                                onClick={save}
                                sx={{ whiteSpace: "nowrap" }}
                              >
                                {saving
                                  ? translateUi("Đang lưu…")
                                  : editorMode === "template"
                                    ? translateUi("Lưu công thức mẫu")
                                    : editingOverrideId
                                      ? translateUi("Cập nhật ghi đè")
                                      : translateUi("Lưu công thức")}
                              </Button>
                            </span>
                          </Tooltip>
                        </Stack>
                      </Stack>
                    </Paper>
                    {advanced && (
                      <TextField
                        fullWidth
                        multiline
                        minRows={2}
                        label={translateUi("Biểu thức nội bộ")}
                        value={internal}
                        sx={{ mt: 1 }}
                        slotProps={{ input: { readOnly: true } }}
                      />
                    )}
                  </CardContent>
                </Card>
              </>
            )}
          </Box>
        </Box>
      </FormulaEditorSurface>

      <DiscardChangesDialog
        open={blocker.state === "blocked"}
        title={translateUi("Rời khỏi trang khi công thức chưa lưu?")}
        message={translateUi("Công thức đang soạn chưa được lưu. Nếu tiếp tục chuyển trang, các thay đổi hiện tại sẽ bị hủy.")}
        discardLabel={translateUi("Bỏ thay đổi và chuyển trang")}
        onContinue={() => blocker.reset?.()}
        onDiscard={() => blocker.proceed?.()}
      />

      <Dialog
        open={discardEditorAction !== null}
        onClose={() => setDiscardEditorAction(null)}
        maxWidth="sm"
      >
        <DialogTitle>{translateUi("Bỏ các thay đổi chưa lưu?")}</DialogTitle>
        <DialogContent dividers>
          <Typography>{translateUi("Công thức hoặc phạm vi áp dụng có thay đổi chưa được lưu.")}</Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button color="inherit" onClick={() => setDiscardEditorAction(null)}>{translateUi("Tiếp tục chỉnh sửa")}</Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              const pendingAction = discardEditorAction;
              setDiscardEditorAction(null);
              if (pendingAction?.kind === "editTemplate") {
                openQuickTemplateEditor();
              } else if (pendingAction?.kind === "returnToProject") {
                returnToQuickProjectFormula();
              } else if (pendingAction?.kind === "column") {
                applyResultColumn(pendingAction.columnId);
              } else {
                closeActiveEditor();
              }
            }}
          >{translateUi("Bỏ thay đổi")}</Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

function PreviewPanel({
  state,
  targetField,
  projectId,
  month,
  setMonth,
  advanced,
  preview,
  monthlyPreview,
  showMonthContext,
  templateMode,
  previewProjects,
  onProject,
}: {
  state: ReturnType<typeof useKkv>["state"];
  targetField: ReturnType<typeof useKkv>["state"]["fieldDefinitions"][number] | undefined;
  projectId: string;
  month: number;
  setMonth: (value: number) => void;
  advanced: boolean;
  preview: CalculationResult | null;
  monthlyPreview?: {
    ast: FormulaAst | null;
    columnId: string;
    months: number[];
    formulaOptions?: Record<string, unknown>;
  };
  showMonthContext: boolean;
  templateMode: boolean;
  previewProjects: ReturnType<typeof projectsForYear>;
  onProject: (projectId: string) => void;
}) {
  useI18n();
  const [showDetails, setShowDetails] = useState(false);
  const displayValue = preview?.value.kind === "scalar" ? preview.value.value : null;
  const rawState = preview?.state;
  const stateLabels: Record<string, string> = {
    Value: translateUi("Có kết quả"),
    Null: translateUi("Chưa có dữ liệu"),
    Error: translateUi("Có lỗi"),
    ErrorFallback: translateUi("Dùng giá trị thay thế"),
  };
  const stateLabel = advanced
    ? (rawState ?? translateUi("Chưa có"))
    : (stateLabels[rawState ?? ""] ?? translateUi("Chưa có"));
  const errorLabel = preview?.errorCode ? formulaErrorLabel(preview.errorCode) : "";
  const contextLabel = (columnId?: string) =>
    state.monthlyColumns.find((item) => item.id === columnId)?.label ?? translateUi("Thông tin dự án");
  const missingInputs = Array.from(
    new Map(
      (preview?.trace ?? [])
        .filter((entry) => entry.value == null)
        .map((entry) => [
          `${entry.fieldId}|${entry.month ?? "project"}|${entry.columnId ?? "project"}`,
          entry,
        ]),
    ).values(),
  );

  const resultDisplay =
    preview?.state === "Error" ? (
      <Typography variant="subtitle1" color="error" sx={{ fontWeight: 750 }}>
        {advanced ? `${errorLabel} · ${preview.errorCode}` : errorLabel}
      </Typography>
    ) : targetField ? (
      <FieldValueDisplay field={targetField} value={displayValue} strong />
    ) : (
      <Typography variant="subtitle1" sx={{ fontWeight: 750 }}>
        —
      </Typography>
    );

  return (
    <>
      <Paper
        variant="outlined"
        sx={{
          p: 1,
          mt: 1.25,
          bgcolor: preview?.state === "Error" ? "error.50" : "primary.50",
        }}
      >
        <Stack
          direction={{ xs: "column", sm: "row" }}
          sx={{ gap: 1, alignItems: { sm: "center" }, justifyContent: "space-between" }}
        >
          <Stack
            direction="row"
            sx={{ gap: 1, alignItems: "center", minWidth: 0, flexWrap: "wrap" }}
          >
            <Typography variant="subtitle2">{translateUi("Kết quả xem thử")}</Typography>
            {resultDisplay}
            <Chip
              size="small"
              label={stateLabel}
              color={
                preview?.state === "Error" ? "error" : rawState === "Value" ? "success" : "warning"
              }
            />
            {templateMode &&
              (() => {
                const activePreviewProject = previewProjects.find((item) => item.id === projectId);
                return activePreviewProject ? (
                  <Typography variant="caption" color="text.secondary" noWrap>
                    {translateUi("Xem thử theo:")} {activePreviewProject.name}
                  </Typography>
                ) : null;
              })()}
          </Stack>
          <Stack direction="row" sx={{ gap: 0.75, alignItems: "center", flexShrink: 0 }}>
            {showMonthContext && (
              <TextField
                select
                size="small"
                label={translateUi("Tháng")}
                value={month}
                onChange={(event) => setMonth(Number(event.target.value))}
                sx={{ minWidth: 118 }}
              >
                {state.periods.map((period) => (
                  <MenuItem key={period.month} value={period.month}>
                    {period.label}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <Button size="small" variant="outlined" onClick={() => setShowDetails(true)}>{translateUi("Xem chi tiết")}</Button>
          </Stack>
        </Stack>
      </Paper>

      <Dialog open={showDetails} onClose={() => setShowDetails(false)} fullWidth maxWidth="md">
        <DialogTitle sx={{ pr: 7 }}>
          <Typography variant="h6" component="div">{translateUi("Chi tiết kết quả xem thử")}</Typography>
          <Typography variant="body2" color="text.secondary">{translateUi("Kiểm tra dữ liệu đầu vào và ngữ cảnh được dùng trong phép tính.")}</Typography>
          <IconButton
            aria-label={translateUi("Đóng chi tiết kết quả")}
            onClick={() => setShowDetails(false)}
            sx={{ position: "absolute", right: 12, top: 12 }}
          >
            <CloseRounded />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          <Stack direction={{ xs: "column", md: "row" }} sx={{ gap: 1.5 }}>
            {templateMode &&
              (previewProjects.length ? (
                <TextField
                  select
                  fullWidth
                  size="small"
                  label={translateUi("Dữ liệu dự án dùng để xem thử")}
                  value={previewProjects.some((item) => item.id === projectId) ? projectId : ""}
                  onChange={(event) => onProject(event.target.value)}
                >
                  {previewProjects.map((item) => (
                    <MenuItem key={item.id} value={item.id}>
                      {item.name}
                    </MenuItem>
                  ))}
                </TextField>
              ) : (
                <Alert severity="info" sx={{ flex: 1 }}>{translateUi("Chưa có dự án dùng mẫu này để xem thử.")}</Alert>
              ))}
            {showMonthContext && (
              <TextField
                select
                size="small"
                label={translateUi("Tháng xem thử")}
                value={month}
                onChange={(event) => setMonth(Number(event.target.value))}
                sx={{ minWidth: 170 }}
              >
                {state.periods.map((period) => (
                  <MenuItem key={period.month} value={period.month}>
                    {period.label}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </Stack>

          {showDetails && monthlyPreview && targetField && (
            <MonthlyFormulaPreview
              ast={monthlyPreview.ast}
              context={{
                kind: "field",
                projectId,
                fieldId: targetField.id,
                year: state.selectedYear,
                columnId: monthlyPreview.columnId,
              }}
              months={monthlyPreview.months}
              month={month}
              field={targetField}
              onMonth={setMonth}
              formulaOptions={monthlyPreview.formulaOptions}
            />
          )}

          <Paper
            variant="outlined"
            sx={{
              p: 1.5,
              mt: 1.5,
              bgcolor: preview?.state === "Error" ? "error.50" : "primary.50",
            }}
          >
            <Typography variant="caption" color="text.secondary">{translateUi("KẾT QUẢ")}</Typography>
            {resultDisplay}
            <Stack direction="row" sx={{ gap: 0.75, mt: 1, flexWrap: "wrap" }}>
              <Chip
                size="small"
                label={stateLabel}
                color={
                  preview?.state === "Error"
                    ? "error"
                    : rawState === "Value"
                      ? "success"
                      : "warning"
                }
              />
              {preview?.usedFallback && (
                <Chip size="small" variant="outlined" label={translateUi("Đã dùng giá trị thay thế")} />
              )}
            </Stack>
          </Paper>

          {missingInputs.length > 0 && (
            <Alert severity="warning" sx={{ mt: 1.5 }}>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>{translateUi("Có")} {missingInputs.length} {translateUi("dữ liệu chưa nhập đang được dùng như 0:")}</Typography>
              <Box component="ul" sx={{ mt: 0.75, mb: 0, pl: 2.25 }}>
                {missingInputs.map((entry) => (
                  <li key={`${entry.fieldId}-${entry.month}-${entry.columnId}`}>
                    <Typography variant="body2">
                      {entry.label}
                      {entry.month ? ` · ${contextLabel(entry.columnId)} · T${entry.month}` : ""}
                    </Typography>
                  </li>
                ))}
              </Box>
            </Alert>
          )}

          <Typography variant="h6" sx={{ mt: 2 }}>{translateUi("Dữ liệu tham gia (")}{preview?.trace.length ?? 0})
          </Typography>
          <Box sx={{ mt: 1, maxHeight: 360, overflow: "auto" }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell>{translateUi("Trường")}</TableCell>
                  <TableCell>{translateUi("Ngữ cảnh")}</TableCell>
                  <TableCell align="right">{translateUi("Giá trị")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {preview?.trace.map((entry, index) => (
                  <TableRow key={`${entry.fieldId}-${entry.month}-${index}`}>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 650 }}>
                        {entry.label}
                      </Typography>
                      {advanced && (
                        <Typography variant="caption" sx={{ fontFamily: "monospace" }}>
                          {entry.fieldId}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      {entry.month ? `T${entry.month}` : translateUi("Dự án")}
                      <Typography sx={{ display: "block" }} variant="caption">
                        {advanced
                          ? `${contextLabel(entry.columnId)}${entry.columnId ? ` · ${entry.columnId}` : ` · ${entry.semanticType}`}`
                          : contextLabel(entry.columnId)}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">
                      {entry.value == null ? "—" : String(entry.value)}
                    </TableCell>
                  </TableRow>
                ))}
                {!preview?.trace.length && (
                  <TableRow>
                    <TableCell colSpan={3}>
                      <Typography color="text.secondary" align="center">{translateUi("Chưa có dữ liệu tham chiếu")}</Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowDetails(false)}>{translateUi("Đóng")}</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
