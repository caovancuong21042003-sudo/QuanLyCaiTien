import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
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
  ListItemText,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Tabs,
  Typography,
} from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import EditOutlined from "@mui/icons-material/EditOutlined";
import SaveRounded from "@mui/icons-material/SaveRounded";
import TuneRounded from "@mui/icons-material/TuneRounded";
import type {
  KkvState,
  SummaryColumnDefinition,
  SummaryFormulaDefinition,
  SummaryRowDefinition,
} from "../../domain/types";
import { isNumericSemanticType } from "../../domain/field-behavior";
import { createClientId } from "../../utils/id";
import { createTechnicalCode } from "../../utils/technical-code";
import {
  FormulaExpressionEditor,
  type FormulaEditorHandle,
} from "../formula-builder/FormulaExpressionEditor";
import { FormulaEditorSurface } from "../formula-builder/FormulaEditorSurface";
import { MonthlyFormulaPreview } from "../formula-builder/MonthlyFormulaPreview";
import { DiscardChangesDialog } from "../DiscardChangesDialog";
import { useKkv } from "../../context/kkv-context";
import { functionCatalog } from "../../formula/function-catalog";
import { useBackendPreview } from "../../services/use-backend-preview";
import { parseFormula } from "../../formula/parser";
import { typeCheck } from "../../formula/type-checker";
import {
  analyzeParentheses,
  completeMissingClosingParentheses,
  diagnoseFormulaAst,
} from "../../formula/formula-validation";
import {
  astToBusinessExpression,
  formulaToTokens,
  periodLabel,
  periodToSyntax,
  type DisplayToken,
} from "../../formula/ast-utils";
import type { FormulaAst, PeriodSelector, ProjectScope } from "../../formula/ast";
import type { CalculationResult, TraceEntry } from "../../domain/calculation-result";
import { useToast } from "../../context/toast-context";
import { FieldValueDisplay } from "../dynamic-fields/FieldValueDisplay";
import { fieldScopeLabel, formulaErrorLabel } from "../../domain/field-labels";
import { formatMonthRange, formatMonthSelectionSummary } from "../../utils/month-range";
import {
  defaultMonthlyColumnId,
  monthlyFieldAllowsColumn,
  monthlyFieldForSummaryMetric,
  monthlyFieldsForProject,
  projectFieldsForProject,
  summaryMetricAsField,
} from "../../domain/metadata";
import { translateUi } from "../../i18n/ui-translate";
import { useI18n } from "../../i18n/i18n-context";

type UpdateState = (updater: (state: KkvState) => KkvState) => void;
export type SummaryFormulaTarget = Pick<
  SummaryFormulaDefinition,
  "targetKind" | "summaryId" | "metricId" | "columnId" | "projectId"
>;
type FormulaTarget = SummaryFormulaTarget;
type SummarySelection = Pick<FormulaTarget, "targetKind" | "summaryId">;

function aggregateProjectScope(ast: FormulaAst): Exclude<ProjectScope, "current"> | undefined {
  if (
    ast.kind === "fieldReference" ||
    ast.kind === "metricReference" ||
    ast.kind === "summaryReference"
  )
    return ast.projectScope === "all" || ast.projectScope === "filtered"
      ? ast.projectScope
      : undefined;
  if (ast.kind === "binary")
    return aggregateProjectScope(ast.left) ?? aggregateProjectScope(ast.right);
  if (ast.kind === "function")
    return ast.args.map(aggregateProjectScope).find((scope) => Boolean(scope));
  return undefined;
}

function summaryFormulaKey(target: FormulaTarget): string {
  return `${target.targetKind}|${target.summaryId}|${target.metricId}|${target.columnId}`;
}

function summaryDependencies(ast: FormulaAst): string[] {
  if (ast.kind === "summaryReference") {
    const pointsToPast =
      ast.summaryKind === "row" &&
      (ast.period?.kind === "previous" || (ast.period?.kind === "offset" && ast.period.amount < 0));
    if (pointsToPast) return [];
    return [`${ast.summaryKind}|${ast.summaryId}|${ast.metricId}|${ast.columnId}`];
  }
  if (ast.kind === "binary")
    return [...summaryDependencies(ast.left), ...summaryDependencies(ast.right)];
  if (ast.kind === "function") return ast.args.flatMap(summaryDependencies);
  return [];
}

function createsSummaryCycle(
  state: KkvState,
  target: FormulaTarget,
  candidate: FormulaAst,
): boolean {
  const targetKey = summaryFormulaKey(target);
  const dependencies = new Map<string, string[]>();
  // Nạp công thức chung trước, sau đó ghi đè bằng công thức riêng của projectId (nếu đang sửa riêng cho dự án)
  for (const item of state.summaryFormulas) {
    if (!item.projectId) {
      dependencies.set(summaryFormulaKey(item), summaryDependencies(item.formula.ast));
    }
  }
  if (target.projectId) {
    for (const item of state.summaryFormulas) {
      if (item.projectId === target.projectId) {
        dependencies.set(summaryFormulaKey(item), summaryDependencies(item.formula.ast));
      }
    }
  }
  dependencies.set(targetKey, summaryDependencies(candidate));
  const visiting = new Set<string>();
  const visited = new Set<string>();

  const visit = (key: string): boolean => {
    if (visiting.has(key)) return true;
    if (visited.has(key)) return false;
    visiting.add(key);
    const cyclic = (dependencies.get(key) ?? []).some(visit);
    visiting.delete(key);
    visited.add(key);
    return cyclic;
  };

  return visit(targetKey);
}

function firstReferencePeriodKind(ast: FormulaAst): PeriodSelector["kind"] | undefined {
  if (
    ast.kind === "fieldReference" ||
    ast.kind === "metricReference" ||
    ast.kind === "summaryReference"
  )
    return ast.period?.kind ?? "current";
  if (ast.kind === "binary")
    return firstReferencePeriodKind(ast.left) ?? firstReferencePeriodKind(ast.right);
  if (ast.kind === "function")
    return ast.args.map(firstReferencePeriodKind).find((kind) => Boolean(kind));
  return undefined;
}

function summaryBusinessExpression(ast: FormulaAst, state: KkvState): string {
  return astToBusinessExpression(ast, state);
}

export function SummaryConfigTab({
  state,
  updateState,
  projectCounts,
}: {
  state: KkvState;
  updateState: UpdateState;
  projectCounts?: Readonly<Record<string, number>>;
}) {
  useI18n();
  const [columnDraft, setColumnDraft] = useState<SummaryColumnDefinition | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [columnAppliedRowIds, setColumnAppliedRowIds] = useState<string[]>([]);
  const [rowDraft, setRowDraft] = useState<SummaryRowDefinition | null>(null);
  const [formulaTarget, setFormulaTarget] = useState<FormulaTarget | null>(null);
  const [overrideManagerTarget, setOverrideManagerTarget] = useState<FormulaTarget | null>(null);
  const [summarySelection, setSummarySelection] = useState<SummarySelection>(() => ({
    targetKind: state.summaryColumns.length ? "column" : "row",
    summaryId: state.summaryColumns[0]?.id ?? state.summaryRows[0]?.id ?? "",
  }));
  const [error, setError] = useState<string | null>(null);

  const summaryColumns = [...state.summaryColumns].sort((a, b) => a.sortOrder - b.sortOrder);
  const summaryRows = [...state.summaryRows].sort((a, b) => a.sortOrder - b.sortOrder);

  const openNewColumn = () => {
    setError(null);
    setColumnAppliedRowIds(
      state.summaryRows
        .filter((row) => row.summaryColumnIds.length > 0)
        .map((row) => row.id),
    );
    setColumnDraft({
      id: "",
      code: "",
      label: "",
      months: state.periods.map((period) => period.month),
      columnIds: state.monthlyColumns.map((column) => column.id),
      sortOrder: Math.max(0, ...state.summaryColumns.map((item) => item.sortOrder)) + 10,
      enabled: true,
    });
  };

  const saveColumn = () => {
    if (!columnDraft) return;
    if (!columnDraft.label.trim()) return setError(translateUi("Tên cột tổng hợp không được để trống."));
    const normalizedLabel = columnDraft.label.trim().toLocaleLowerCase("vi");
    if (
      state.summaryColumns.some(
        (item) =>
          item.id !== columnDraft.id &&
          item.label.trim().toLocaleLowerCase("vi") === normalizedLabel,
      )
    ) {
      return setError(translateUi("Tên cột tổng hợp đã tồn tại. Vui lòng chọn tên khác."));
    }
    if (!columnDraft.columnIds.length) return setError(translateUi("Hãy chọn ít nhất một cột kết quả."));
    const existingCodes = state.summaryColumns
      .filter((item) => item.id !== columnDraft.id)
      .map((item) => item.code);
    const saved = {
      ...columnDraft,
      id: columnDraft.id || createClientId("summary-column"),
      code: columnDraft.id
        ? columnDraft.code
        : createTechnicalCode(columnDraft.label, existingCodes, columnDraft.code),
      label: columnDraft.label.trim(),
      months: [...new Set(columnDraft.months)].sort((a, b) => a - b),
    };
    updateState((current) => {
      const isExisting = current.summaryColumns.some((item) => item.id === saved.id);
      return {
        ...current,
        summaryColumns: isExisting
          ? current.summaryColumns.map((item) =>
              item.id === saved.id
                ? saved
                : saved.role === "annual"
                  ? { ...item, role: undefined }
                  : item,
            )
          : [
              ...current.summaryColumns.map((item) =>
                saved.role === "annual" ? { ...item, role: undefined } : item,
              ),
              saved,
            ],
        summaryRows: current.summaryRows.map((row) => {
          const shouldApply = columnAppliedRowIds.includes(row.id);
          const hasCol = row.summaryColumnIds.includes(saved.id);
          if (shouldApply && !hasCol)
            return { ...row, summaryColumnIds: [...row.summaryColumnIds, saved.id] };
          if (!shouldApply && hasCol)
            return { ...row, summaryColumnIds: row.summaryColumnIds.filter((id) => id !== saved.id) };
          return row;
        }),
        summaryFormulas: current.summaryFormulas.filter(
          (formula) =>
            formula.targetKind !== "column" ||
            formula.summaryId !== saved.id ||
            saved.columnIds.includes(
              current.monthlyColumns.find((column) => column.id === formula.columnId)?.id ?? "",
            ),
        ),
      };
    });
    setSummarySelection({ targetKind: "column", summaryId: saved.id });
    setFormulaTarget(null);
    setColumnDraft(null);
    setError(null);
  };

  const removeColumn = (column: SummaryColumnDefinition) => {
    const referencingCharts = state.chartDefinitions
      .filter((chart) => chart.series.some((series) => series.summaryColumnId === column.id))
      .map((chart) => chart.name);
    if (referencingCharts.length > 0) {
      setRemoveError(
        translateUi(
          `Không thể xóa “${column.label}” vì đang được biểu đồ dùng: ${referencingCharts.join(", ")}. Hãy gỡ khỏi biểu đồ trước.`,
        ),
      );
      return;
    }
    setRemoveError(null);
    updateState((current) => ({
      ...current,
      summaryColumns: current.summaryColumns.filter((item) => item.id !== column.id),
      summaryRows: current.summaryRows.map((row) => ({
        ...row,
        summaryColumnIds: row.summaryColumnIds.filter((id) => id !== column.id),
      })),
      summaryFormulas: current.summaryFormulas.filter(
        (formula) => !(formula.targetKind === "column" && formula.summaryId === column.id),
      ),
    }));
    if (formulaTarget?.summaryId === column.id) setFormulaTarget(null);
  };

  const openNewRow = () => {
    setError(null);
    setRowDraft({
      id: "",
      code: "",
      label: "",
      showInMonthlyColumns: true,
      summaryColumnIds: state.summaryColumns
        .filter((column) => column.enabled)
        .map((column) => column.id),
      sortOrder: Math.max(0, ...state.summaryRows.map((item) => item.sortOrder)) + 10,
      enabled: true,
    });
  };

  const saveRow = () => {
    if (!rowDraft) return;
    if (!rowDraft.label.trim()) return setError(translateUi("Tên dòng tổng hợp không được để trống."));
    const normalizedLabel = rowDraft.label.trim().toLocaleLowerCase("vi");
    if (
      state.summaryRows.some(
        (item) =>
          item.id !== rowDraft.id &&
          item.label.trim().toLocaleLowerCase("vi") === normalizedLabel,
      )
    ) {
      return setError(translateUi("Tên dòng tổng hợp đã tồn tại. Vui lòng chọn tên khác."));
    }
    if (!rowDraft.showInMonthlyColumns && !rowDraft.summaryColumnIds.length)
      return setError(translateUi("Hãy chọn ít nhất cột tháng hoặc một cột tổng hợp để áp dụng."));
    const existingCodes = state.summaryRows
      .filter((item) => item.id !== rowDraft.id)
      .map((item) => item.code);
    const saved = {
      ...rowDraft,
      id: rowDraft.id || createClientId("summary-row"),
      code: rowDraft.id
        ? rowDraft.code
        : createTechnicalCode(rowDraft.label, existingCodes, rowDraft.code),
      label: rowDraft.label.trim(),
    };
    updateState((current) => ({
      ...current,
      summaryRows: current.summaryRows.some((item) => item.id === saved.id)
        ? current.summaryRows.map((item) => (item.id === saved.id ? saved : item))
        : [...current.summaryRows, saved],
    }));
    setSummarySelection({ targetKind: "row", summaryId: saved.id });
    setFormulaTarget(null);
    setRowDraft(null);
    setError(null);
  };

  const removeRow = (row: SummaryRowDefinition) => {
    const referencingCharts = state.chartDefinitions
      .filter((chart) => chart.series.some((series) => series.summaryRowId === row.id))
      .map((chart) => chart.name);
    if (referencingCharts.length > 0) {
      setRemoveError(
        translateUi(
          `Không thể xóa “${row.label}” vì đang được biểu đồ dùng: ${referencingCharts.join(", ")}. Hãy gỡ khỏi biểu đồ trước.`,
        ),
      );
      return;
    }
    setRemoveError(null);
    updateState((current) => ({
      ...current,
      summaryRows: current.summaryRows.filter((item) => item.id !== row.id),
      summaryFormulas: current.summaryFormulas.filter(
        (formula) => !(formula.targetKind === "row" && formula.summaryId === row.id),
      ),
    }));
    if (formulaTarget?.summaryId === row.id) setFormulaTarget(null);
  };

  const selectedColumn =
    summarySelection.targetKind === "column"
      ? summaryColumns.find((item) => item.id === summarySelection.summaryId)
      : undefined;
  const selectedRow =
    summarySelection.targetKind === "row"
      ? summaryRows.find((item) => item.id === summarySelection.summaryId)
      : undefined;
  const activeSelection: SummarySelection | null = selectedColumn
    ? { targetKind: "column", summaryId: selectedColumn.id }
    : selectedRow
      ? { targetKind: "row", summaryId: selectedRow.id }
      : summaryColumns[0]
        ? { targetKind: "column", summaryId: summaryColumns[0].id }
        : summaryRows[0]
          ? { targetKind: "row", summaryId: summaryRows[0].id }
          : null;
  const activeColumn =
    activeSelection?.targetKind === "column"
      ? summaryColumns.find((item) => item.id === activeSelection.summaryId)
      : undefined;
  const activeRow =
    activeSelection?.targetKind === "row"
      ? summaryRows.find((item) => item.id === activeSelection.summaryId)
      : undefined;
  const activeColumnIds = activeColumn
    ? state.monthlyColumns
        .filter((column) => activeColumn.columnIds.includes(column.id))
        .map((column) => column.id)
    : activeRow
      ? state.monthlyColumns.map((column) => column.id)
      : [];
  const selectSummary = (selection: SummarySelection) => {
    setSummarySelection(selection);
    setFormulaTarget(null);
  };

  return (
    <Stack spacing={2}>
      <Alert severity="info">{translateUi("Chọn một cột hoặc dòng tổng hợp, sau đó bấm vào ô cần cấu hình. Mỗi trường và cột kết quả có một công thức riêng.")}</Alert>
      {removeError && (
        <Alert severity="error" onClose={() => setRemoveError(null)}>
          {removeError}
        </Alert>
      )}

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "minmax(0, 1fr)",
            md: "285px minmax(0, 1fr)",
          },
          alignItems: "start",
          gap: 2,
        }}
      >
        <SummaryNavigator
          state={state}
          columns={summaryColumns}
          rows={summaryRows}
          selection={activeSelection}
          onSelect={selectSummary}
          onAddColumn={openNewColumn}
          onAddRow={openNewRow}
          onEditColumn={(column) => {
            setError(null);
            setColumnAppliedRowIds(
              state.summaryRows
                .filter((row) => row.summaryColumnIds.includes(column.id))
                .map((row) => row.id),
            );
            setColumnDraft(structuredClone(column));
          }}
          onEditRow={(row) => setRowDraft(structuredClone(row))}
          onRemoveColumn={removeColumn}
          onRemoveRow={removeRow}
        />

        <SummaryFormulaMatrix
          state={state}
          selection={activeSelection}
          column={activeColumn}
          row={activeRow}
          projectCounts={projectCounts}
          columnIds={activeColumnIds}
          selectedTarget={formulaTarget}
          onSelectTarget={setFormulaTarget}
          onManageOverrides={setOverrideManagerTarget}
        />

        {formulaTarget && (
          <SummaryFormulaEditor
            state={state}
            target={formulaTarget}
            updateState={updateState}
            onClose={() => setFormulaTarget(null)}
          />
        )}

        {overrideManagerTarget && (
          <ProjectOverridesDialog
            state={state}
            target={overrideManagerTarget}
            updateState={updateState}
            onClose={() => setOverrideManagerTarget(null)}
            onEditProjectOverride={(projectId) => {
              setFormulaTarget({ ...overrideManagerTarget, projectId });
              setOverrideManagerTarget(null);
            }}
          />
        )}
      </Box>

      <ColumnDialog
        state={state}
        draft={columnDraft}
        appliedRowIds={columnAppliedRowIds}
        error={error}
        onChange={setColumnDraft}
        onChangeAppliedRowIds={setColumnAppliedRowIds}
        onClose={() => setColumnDraft(null)}
        onSave={saveColumn}
      />
      <RowDialog
        state={state}
        draft={rowDraft}
        error={error}
        onChange={setRowDraft}
        onClose={() => setRowDraft(null)}
        onSave={saveRow}
      />
    </Stack>
  );
}

function SummaryNavigator({
  state,
  columns,
  rows,
  selection,
  onSelect,
  onAddColumn,
  onAddRow,
  onEditColumn,
  onEditRow,
  onRemoveColumn,
  onRemoveRow,
}: {
  state: KkvState;
  columns: SummaryColumnDefinition[];
  rows: SummaryRowDefinition[];
  selection: SummarySelection | null;
  onSelect: (selection: SummarySelection) => void;
  onAddColumn: () => void;
  onAddRow: () => void;
  onEditColumn: (column: SummaryColumnDefinition) => void;
  onEditRow: (row: SummaryRowDefinition) => void;
  onRemoveColumn: (column: SummaryColumnDefinition) => void;
  onRemoveRow: (row: SummaryRowDefinition) => void;
}) {
  useI18n();
  const [activeKind, setActiveKind] = useState<"column" | "row">(selection?.targetKind ?? "column");
  useEffect(() => {
    if (selection?.targetKind) setActiveKind(selection.targetKind);
  }, [selection?.targetKind]);
  const countFormulas = (targetKind: "column" | "row", summaryId: string) =>
    state.summaryFormulas.filter(
      (formula) =>
        formula.targetKind === targetKind &&
        formula.summaryId === summaryId &&
        !formula.projectId,
    ).length;

  const summaryItem = (
    targetKind: "column" | "row",
    item: SummaryColumnDefinition | SummaryRowDefinition,
    onEdit: () => void,
    onRemove: () => void,
  ) => {
    const selected = selection?.targetKind === targetKind && selection.summaryId === item.id;
    return (
      <Box
        key={item.id}
        sx={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) auto auto",
          alignItems: "center",
          gap: 0.25,
          p: 0.5,
          border: 1,
          borderColor: selected ? "primary.main" : "divider",
          bgcolor: selected ? "action.selected" : "transparent",
          borderRadius: 1,
        }}
      >
        <Button
          color="inherit"
          onClick={() => onSelect({ targetKind, summaryId: item.id })}
          sx={{ justifyContent: "flex-start", minWidth: 0, textAlign: "left", px: 0.75 }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", minWidth: 0 }}>
              <Typography
                variant="body2"
                noWrap
                sx={{ fontWeight: selected ? 700 : 600, minWidth: 0 }}
              >
                {item.label}
              </Typography>
              {targetKind === "column" && "role" in item && item.role === "annual" && (
                <Chip
                  size="small"
                  label={translateUi("Kết quả năm")}
                  sx={{ height: 18, fontSize: 10.5, "& .MuiChip-label": { px: 0.75 }, flexShrink: 0 }}
                />
              )}
              {targetKind === "column" && "singleColumn" in item && item.singleColumn && (
                <Chip
                  size="small"
                  variant="outlined"
                  color="primary"
                  label={translateUi("Cột đơn")}
                  sx={{ height: 20, flexShrink: 0 }}
                />
              )}
            </Stack>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
              {countFormulas(targetKind, item.id)} {translateUi("ô đã cấu hình")}
            </Typography>
            {targetKind === "row" && "showInMonthlyColumns" in item && (
              <Typography
                variant="caption"
                color="text.secondary"
                noWrap
                sx={{ display: "block", fontSize: 11, opacity: 0.8 }}
              >
                {[
                  item.showInMonthlyColumns ? translateUi("12 tháng") : "",
                  ...item.summaryColumnIds
                    .map((id) => columns.find((col) => col.id === id)?.label)
                    .filter(Boolean),
                ]
                  .filter(Boolean)
                  .join(" · ") || translateUi("Chưa chọn vị trí hiển thị")}
              </Typography>
            )}
          </Box>
        </Button>
        <IconButton size="small" aria-label={translateUi(`Sửa ${item.label}`)} onClick={onEdit}>
          <EditOutlined fontSize="small" />
        </IconButton>
        <IconButton size="small" color="error" aria-label={translateUi(`Xóa ${item.label}`)} onClick={onRemove}>
          <DeleteOutlineRounded fontSize="small" />
        </IconButton>
      </Box>
    );
  };

  return (
    <Card variant="outlined" sx={{ position: { md: "sticky" }, top: { md: 16 } }}>
      <CardContent sx={{ p: 1.5 }}>
        <Stack spacing={1.5}>
          <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
            <Tabs
              value={activeKind}
              onChange={(_, value: "column" | "row") => {
                setActiveKind(value);
                const first = value === "column" ? columns[0] : rows[0];
                if (first) onSelect({ targetKind: value, summaryId: first.id });
              }}
              variant="fullWidth"
              sx={{ flex: 1, minWidth: 0 }}
            >
              <Tab value="column" label={translateUi(`Cột (${columns.length})`)} />
              <Tab value="row" label={translateUi(`Dòng (${rows.length})`)} />
            </Tabs>
            <IconButton
              size="small"
              aria-label={activeKind === "column" ? translateUi("Thêm cột tổng hợp") : translateUi("Thêm dòng tổng hợp")}
              onClick={activeKind === "column" ? onAddColumn : onAddRow}
              sx={{ ml: 0.5 }}
            >
              <AddRounded fontSize="small" />
            </IconButton>
          </Stack>

          <Stack spacing={0.75}>
            {activeKind === "column"
              ? columns.map((column) =>
                  summaryItem(
                    "column",
                    column,
                    () => onEditColumn(column),
                    () => onRemoveColumn(column),
                  ),
                )
              : rows.map((row) =>
                  summaryItem(
                    "row",
                    row,
                    () => onEditRow(row),
                    () => onRemoveRow(row),
                  ),
                )}
            {activeKind === "column" && !columns.length && (
              <Typography variant="caption" color="text.secondary">{translateUi("Chưa có cột tổng hợp.")}</Typography>
            )}
            {activeKind === "row" && !rows.length && (
              <Typography variant="caption" color="text.secondary">{translateUi("Chưa có dòng tổng hợp.")}</Typography>
            )}
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

function SummaryFormulaMatrix({
  state,
  selection,
  column,
  row,
  projectCounts,
  columnIds,
  selectedTarget,
  onSelectTarget,
  onManageOverrides,
}: {
  state: KkvState;
  selection: SummarySelection | null;
  column?: SummaryColumnDefinition;
  row?: SummaryRowDefinition;
  projectCounts?: Readonly<Record<string, number>>;
  columnIds: string[];
  selectedTarget: FormulaTarget | null;
  onSelectTarget: (target: FormulaTarget) => void;
  onManageOverrides: (target: FormulaTarget) => void;
}) {
  useI18n();
  if (!selection) {
    return (
      <Card variant="outlined">
        <CardContent>
          <Alert severity="info">{translateUi("Hãy thêm một cột hoặc dòng tổng hợp để bắt đầu.")}</Alert>
        </CardContent>
      </Card>
    );
  }
  const configuredByMetric = new Set(
    state.summaryFormulas
      .filter(
        (formula) =>
          formula.targetKind === selection.targetKind &&
          formula.summaryId === selection.summaryId &&
          !formula.projectId &&
          columnIds.includes(formula.columnId),
      )
      .map((formula) => formula.metricId),
  );
  const metrics = state.monthlySummaryMetrics
    .filter(
      (metric) =>
        isNumericSemanticType(metric.semanticType) &&
        (metric.enabled || configuredByMetric.has(metric.id)),
    )
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const label = column?.label ?? row?.label ?? translateUi("Vùng tổng hợp");
  const description = column
    ? translateUi(`Phạm vi mặc định: ${formatMonthRange(
        column.months,
        state.periods.map((period) => period.month),
      )}`)
    : translateUi(`Dùng cùng công thức cho ${[
        row?.showInMonthlyColumns ? "các cột tháng" : "",
        ...(row?.summaryColumnIds.map(
          (id) => state.summaryColumns.find((item) => item.id === id)?.label ?? id,
        ) ?? []),
      ]
        .filter(Boolean)
        .join(" và ")}.`);

  return (
    <Card variant="outlined" sx={{ minWidth: 0 }}>
      <CardContent sx={{ p: 0 }}>
        <Box sx={{ p: 2, pb: 1.5 }}>
          <Typography variant="h6">{label}</Typography>
          <Typography variant="body2" color="text.secondary">
            {description}
          </Typography>
        </Box>
        <TableContainer sx={{ overflowX: "auto" }}>
          <Table size="small" sx={{ tableLayout: "fixed", width: "100%", minWidth: 500 }}>
            <TableHead>
              <TableRow>
                <TableCell sx={{ width: 170 }}>{translateUi("Trường dữ liệu")}</TableCell>
                {columnIds.map((columnId) => (
                  <TableCell key={columnId}>
                    {column?.singleColumn && columnIds.length === 1
                      ? translateUi("Giá trị (Cột đơn)")
                      : (state.monthlyColumns.find((item) => item.id === columnId)?.label ??
                        columnId)}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {metrics.map((metric) => (
                <TableRow key={metric.id} hover>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>
                      {metric.label}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                      {projectCounts
                        ? translateUi(`${projectCounts[metric.id] ?? 0} dự án đã ánh xạ`)
                        : translateUi("Chưa có số dự án ánh xạ")}
                      {!metric.enabled && translateUi(" · Ngừng chọn mới")}
                    </Typography>
                    {metric.suffix && (
                      <Typography variant="caption" color="text.secondary">
                        {metric.suffix}
                      </Typography>
                    )}
                  </TableCell>
                  {columnIds.map((columnId) => {
                    const target: FormulaTarget = {
                      ...selection,
                      metricId: metric.id,
                      columnId,
                    };
                    const configured = state.summaryFormulas.find(
                      (formula) =>
                        formula.targetKind === target.targetKind &&
                        formula.summaryId === target.summaryId &&
                        formula.metricId === target.metricId &&
                        formula.columnId === target.columnId &&
                        !formula.projectId,
                    );
                    const projectOverrideCount =
                      target.targetKind === "column"
                        ? state.summaryFormulas.filter(
                            (formula) =>
                              formula.targetKind === "column" &&
                              formula.summaryId === target.summaryId &&
                              formula.metricId === target.metricId &&
                              formula.columnId === target.columnId &&
                              Boolean(formula.projectId),
                          ).length
                        : 0;
                    const selected =
                      selectedTarget?.targetKind === target.targetKind &&
                      selectedTarget.summaryId === target.summaryId &&
                      selectedTarget.metricId === target.metricId &&
                      selectedTarget.columnId === target.columnId;
                    return (
                      <TableCell key={columnId} sx={{ p: 0.75, overflow: "hidden" }}>
                        <Stack direction="row" spacing={0.25} sx={{ alignItems: "stretch", minWidth: 0 }}>
                          <Button
                            fullWidth
                            color={configured ? "primary" : "inherit"}
                            variant={selected ? "contained" : configured ? "outlined" : "text"}
                            disabled={!configured && !metric.enabled}
                            onClick={() => onSelectTarget(target)}
                            sx={{
                              minHeight: 52,
                              justifyContent: "flex-start",
                              textAlign: "left",
                              textTransform: "none",
                              minWidth: 0,
                              flex: 1,
                              overflow: "hidden",
                              px: 1,
                            }}
                          >
                            <Box sx={{ minWidth: 0, width: "100%" }}>
                              <Stack
                                direction="row"
                                sx={{ alignItems: "center", justifyContent: "space-between", gap: 0.5 }}
                              >
                                <Typography variant="caption" sx={{ fontWeight: 700 }}>
                                  {configured
                                    ? translateUi("Đã cấu hình")
                                    : metric.enabled
                                      ? translateUi("Chưa cấu hình")
                                      : translateUi("Ngừng chọn mới")}
                                </Typography>
                                {projectOverrideCount > 0 && (
                                  <Chip
                                    size="small"
                                    color="primary"
                                    variant={selected ? "filled" : "outlined"}
                                    label={translateUi(`+${projectOverrideCount} riêng`)}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      onManageOverrides(target);
                                    }}
                                    sx={{
                                      height: 18,
                                      fontSize: 10,
                                      "& .MuiChip-label": { px: 0.6 },
                                    }}
                                  />
                                )}
                              </Stack>
                              {configured && (
                                <Typography
                                  variant="caption"
                                  noWrap
                                  sx={{ display: "block", opacity: 0.8 }}
                                >
                                  {summaryBusinessExpression(configured.formula.ast, state)}
                                </Typography>
                              )}
                            </Box>
                          </Button>
                          {target.targetKind === "column" && (metric.enabled || projectOverrideCount > 0) && (
                            <Tooltip
                              arrow
                              title={
                                projectOverrideCount > 0
                                  ? translateUi(`Quản lý ${projectOverrideCount} công thức riêng theo dự án`)
                                  : translateUi("Quản lý công thức riêng theo dự án")
                              }
                            >
                              <IconButton
                                size="small"
                                color={projectOverrideCount > 0 ? "primary" : "default"}
                                aria-label={translateUi("Quản lý công thức riêng theo dự án")}
                                onClick={() => onManageOverrides(target)}
                                sx={{
                                  alignSelf: "center",
                                  opacity: projectOverrideCount > 0 ? 1 : 0.45,
                                  "&:hover": { opacity: 1 },
                                }}
                              >
                                <TuneRounded fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          )}
                        </Stack>
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </CardContent>
    </Card>
  );
}

function ColumnDialog({
  state,
  draft,
  appliedRowIds,
  error,
  onChange,
  onChangeAppliedRowIds,
  onClose,
  onSave,
}: {
  state: KkvState;
  draft: SummaryColumnDefinition | null;
  appliedRowIds: string[];
  error: string | null;
  onChange: (value: SummaryColumnDefinition) => void;
  onChangeAppliedRowIds: (value: string[]) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  useI18n();
  return (
    <Dialog open={Boolean(draft)} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{draft?.id ? translateUi("Sửa cột tổng hợp") : translateUi("Thêm cột tổng hợp")}</DialogTitle>
      {draft && (
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {error && <Alert severity="warning">{error}</Alert>}
            <TextField
              autoFocus
              label={translateUi("Tên cột")}
              value={draft.label}
              onChange={(event) => onChange({ ...draft, label: event.target.value })}
            />
            <FormControlLabel
              control={
                <Switch
                  checked={Boolean(draft.singleColumn)}
                  onChange={(event) => {
                    const nextSingle = event.target.checked;
                    const fallbackCol = defaultMonthlyColumnId(state);
                    onChange({
                      ...draft,
                      singleColumn: nextSingle,
                      columnIds: nextSingle
                        ? [draft.columnIds.includes(fallbackCol) ? fallbackCol : (draft.columnIds[0] ?? fallbackCol)]
                        : draft.columnIds.length <= 1
                          ? state.monthlyColumns.map((column) => column.id)
                          : draft.columnIds,
                    });
                  }}
                />
              }
              label={translateUi("Cột đơn (không chia Kế hoạch / Thực tế)")}
            />
            {draft.singleColumn ? (
              <Typography variant="caption" color="text.secondary" sx={{ mt: -1 }}>
                {translateUi("Hiển thị 1 cột duy nhất (gộp 2 tầng tiêu đề), phù hợp cho Chênh lệch năm (TH − KH), % Đạt kế hoạch…")}
              </Typography>
            ) : (
              <MultiColumnSelect
                state={state}
                label={translateUi("Cột kết quả bên trong")}
                value={draft.columnIds}
                onChange={(columnIds) => onChange({ ...draft, columnIds })}
              />
            )}
            <FormControl fullWidth>
              <InputLabel>{translateUi("Phạm vi tháng mặc định khi chèn chỉ tiêu")}</InputLabel>
              <Select
                multiple
                label={translateUi("Phạm vi tháng mặc định khi chèn chỉ tiêu")}
                value={draft.months}
                onChange={(event) => onChange({ ...draft, months: event.target.value as number[] })}
                renderValue={(items) =>
                  formatMonthRange(
                    items,
                    state.periods.map((period) => period.month),
                  )
                }
              >
                {state.periods.map((period) => (
                  <MenuItem key={period.month} value={period.month}>
                    <Checkbox checked={draft.months.includes(period.month)} />
                    <ListItemText primary={period.label} />
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <Typography variant="caption" color="text.secondary">{translateUi("Đây chỉ là giá trị gợi ý khi tạo công thức mới. Công thức của từng chỉ tiêu vẫn có thể chọn khoảng tháng khác.")}</Typography>
            {state.summaryRows.length > 0 && (
              <FormControl fullWidth>
                <InputLabel>{translateUi("Dòng tổng hợp hiển thị dưới cột này")}</InputLabel>
                <Select
                  multiple
                  label={translateUi("Dòng tổng hợp hiển thị dưới cột này")}
                  value={appliedRowIds}
                  onChange={(event) => onChangeAppliedRowIds(event.target.value as string[])}
                  renderValue={(ids) =>
                    ids.length
                      ? ids
                          .map(
                            (id) =>
                              state.summaryRows.find((row) => row.id === id)?.label ?? id,
                          )
                          .join(", ")
                      : translateUi("Không hiện ở chân bảng")
                  }
                >
                  {[...state.summaryRows]
                    .sort((a, b) => a.sortOrder - b.sortOrder)
                    .map((row) => (
                      <MenuItem key={row.id} value={row.id}>
                        <Checkbox checked={appliedRowIds.includes(row.id)} />
                        <ListItemText primary={row.label} />
                      </MenuItem>
                    ))}
                </Select>
              </FormControl>
            )}
            <TextField
              type="number"
              label={translateUi("Thứ tự")}
              value={draft.sortOrder}
              onChange={(event) => onChange({ ...draft, sortOrder: Number(event.target.value) })}
            />
            <FormControlLabel
              control={
                <Switch
                  checked={draft.role === "annual"}
                  onChange={(event) =>
                    onChange({
                      ...draft,
                      role: event.target.checked ? "annual" : undefined,
                    })
                  }
                />
              }
              label={translateUi("Dùng làm cột kết quả năm trên trang dự án")}
            />
            <FormControlLabel
              control={
                <Switch
                  checked={draft.enabled}
                  onChange={(event) => onChange({ ...draft, enabled: event.target.checked })}
                />
              }
              label={translateUi("Hiển thị trên bảng tổng hợp")}
            />
          </Stack>
        </DialogContent>
      )}
      <DialogActions>
        <Button onClick={onClose}>{translateUi("Hủy")}</Button>
        <Button variant="contained" onClick={onSave}>{translateUi("Lưu cột")}</Button>
      </DialogActions>
    </Dialog>
  );
}

function RowDialog({
  state,
  draft,
  error,
  onChange,
  onClose,
  onSave,
}: {
  state: KkvState;
  draft: SummaryRowDefinition | null;
  error: string | null;
  onChange: (value: SummaryRowDefinition) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  useI18n();
  return (
    <Dialog open={Boolean(draft)} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{draft?.id ? translateUi("Sửa dòng tổng hợp") : translateUi("Thêm dòng tổng hợp")}</DialogTitle>
      {draft && (
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {error && <Alert severity="warning">{error}</Alert>}
            <TextField
              autoFocus
              label={translateUi("Tên dòng")}
              value={draft.label}
              onChange={(event) => onChange({ ...draft, label: event.target.value })}
            />
            <FormControlLabel
              control={
                <Switch
                  checked={draft.showInMonthlyColumns}
                  onChange={(event) =>
                    onChange({ ...draft, showInMonthlyColumns: event.target.checked })
                  }
                />
              }
              label={translateUi("Hiển thị dưới các cột tháng")}
            />
            <FormControl fullWidth>
              <InputLabel>{translateUi("Áp dụng cho cột tổng hợp")}</InputLabel>
              <Select
                multiple
                label={translateUi("Áp dụng cho cột tổng hợp")}
                value={draft.summaryColumnIds}
                onChange={(event) =>
                  onChange({
                    ...draft,
                    summaryColumnIds: event.target.value as string[],
                  })
                }
                renderValue={(items) =>
                  items
                    .map(
                      (id) => state.summaryColumns.find((column) => column.id === id)?.label ?? id,
                    )
                    .join(", ")
                }
              >
                {state.summaryColumns.map((column) => (
                  <MenuItem key={column.id} value={column.id}>
                    <Checkbox checked={draft.summaryColumnIds.includes(column.id)} />
                    <ListItemText primary={column.label} />
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <Typography variant="caption" color="text.secondary">{translateUi("Công thức của dòng sẽ dùng lại cho các cột đã chọn. Ở ô giao, hệ thống tổng hợp kết quả cột của từng dự án thay vì tính lại trực tiếp từ dữ liệu tháng.")}</Typography>
            <TextField
              type="number"
              label={translateUi("Thứ tự")}
              value={draft.sortOrder}
              onChange={(event) => onChange({ ...draft, sortOrder: Number(event.target.value) })}
            />
            <FormControlLabel
              control={
                <Switch
                  checked={draft.enabled}
                  onChange={(event) => onChange({ ...draft, enabled: event.target.checked })}
                />
              }
              label={translateUi("Hiển thị trên bảng tổng hợp")}
            />
          </Stack>
        </DialogContent>
      )}
      <DialogActions>
        <Button onClick={onClose}>{translateUi("Hủy")}</Button>
        <Button variant="contained" onClick={onSave}>{translateUi("Lưu dòng")}</Button>
      </DialogActions>
    </Dialog>
  );
}

function MultiColumnSelect({
  state,
  label,
  value,
  onChange,
}: {
  state: KkvState;
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
}) {
  useI18n();
  return (
    <FormControl fullWidth>
      <InputLabel>{label}</InputLabel>
      <Select
        multiple
        label={label}
        value={value}
        onChange={(event) => onChange(event.target.value as string[])}
        renderValue={(items) =>
          items
            .map((id) => state.monthlyColumns.find((column) => column.id === id)?.label ?? id)
            .join(", ")
        }
      >
        {state.monthlyColumns.map((column) => (
          <MenuItem key={column.id} value={column.id}>
            <Checkbox checked={value.includes(column.id)} />
            <ListItemText primary={column.label} />
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}

export function SummaryFormulaEditor({
  state,
  target,
  updateState,
  onClose,
}: {
  state: KkvState;
  target: FormulaTarget;
  updateState: UpdateState;
  onClose: () => void;
}) {
  useI18n();
  const { showToast } = useToast();
  const { saveChanges } = useKkv();
  const editorRef = useRef<FormulaEditorHandle>(null);
  const [tokens, setTokens] = useState<DisplayToken[]>([]);
  const [revision, setRevision] = useState(0);
  const [expression, setExpression] = useState({ internal: "", business: "" });
  const [savedExpression, setSavedExpression] = useState("");
  const [discardOpen, setDiscardOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [referenceColumn, setReferenceColumn] = useState(defaultMonthlyColumnId(state));
  const [periodKind, setPeriodKind] = useState<
    "current" | "previous" | "range" | "selected" | "ytd"
  >("range");
  const [fromMonth, setFromMonth] = useState(1);
  const [toMonth, setToMonth] = useState(12);
  const [selectedMonths, setSelectedMonths] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [fieldSearch, setFieldSearch] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [referenceDialogOpen, setReferenceDialogOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [onError, setOnError] = useState<"error" | "null" | "zero">("null");
  const [blankWhenInputsEmpty, setBlankWhenInputsEmpty] = useState(false);
  const [optionsDirty, setOptionsDirty] = useState(false);
  const formulaFields = state.monthlySummaryMetrics
    .filter((metric) => isNumericSemanticType(metric.semanticType))
    .sort((first, second) => first.sortOrder - second.sortOrder)
    .map(summaryMetricAsField);
  const calendarFields = useMemo(
    () => state.fieldDefinitions.filter((field) => field.scope === "calendar" && !field.deletedAt),
    [state.fieldDefinitions],
  );
  const summaryProjectColumnFields = useMemo(
    () =>
      state.summaryProjectColumns
        .filter((col) => col.enabled)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((col) => ({
          id: col.id,
          code: col.code,
          label: col.label,
          scope: "project" as const,
          ownerType: "system" as const,
          columnType: "standalone" as const,
          semanticType: "Number" as const,
          displayMode: "number" as const,
          inputMode: "manual" as const,
          rowIndex: 0,
          sortOrder: col.sortOrder,
        })),
    [state.summaryProjectColumns],
  );
  const projectSelectableFields = useMemo(() => {
    if (!target.projectId) return [];
    const projectScopeFields = projectFieldsForProject(state, target.projectId).filter(
      (field) => field.displayMode !== "richText",
    );
    const monthlyScopeFields = monthlyFieldsForProject(state, target.projectId).filter(
      (field) => field.displayMode !== "richText",
    );
    return [...projectScopeFields, ...monthlyScopeFields];
  }, [state, target.projectId]);
  const allProjectTypeCheckFields = useMemo(
    () =>
      target.projectId
        ? state.fieldDefinitions.filter(
            (field) =>
              !field.deletedAt &&
              (field.ownerType !== "project" || field.ownerId === target.projectId),
          )
        : calendarFields,
    [state.fieldDefinitions, target.projectId, calendarFields],
  );
  const normalizedFieldSearch = fieldSearch.trim().toLocaleLowerCase("vi");
  const enabledMetricIds = new Set(
    state.monthlySummaryMetrics.filter((metric) => metric.enabled).map((metric) => metric.id),
  );
  const selectableFields = formulaFields.filter((field) => enabledMetricIds.has(field.id));
  const matchesSearch = (field: KkvState["fieldDefinitions"][number]) =>
    normalizedFieldSearch
      ? `${field.label} ${field.id} ${field.suffix ?? ""}`
          .toLocaleLowerCase("vi")
          .includes(normalizedFieldSearch)
      : true;
  const referenceFields = selectableFields.filter(matchesSearch);
  const referenceFieldGroups = ["project", "calendar", "monthly"]
    .map((scope) => ({
      scope,
      fields: referenceFields.filter((field) => field.scope === scope),
    }))
    .filter((group) => group.fields.length);
  const filteredCalendarFields = calendarFields.filter(matchesSearch);
  const filteredSummaryProjectColumns = summaryProjectColumnFields.filter(matchesSearch);
  const projectReferenceFieldGroups = (["project", "monthly"] as const)
    .map((scope) => ({
      scope,
      fields: projectSelectableFields.filter(
        (field) => field.scope === scope && matchesSearch(field),
      ),
    }))
    .filter((group) => group.fields.length);
  const targetField = formulaFields.find((field) => field.id === target.metricId);
  const summaryColumn = state.summaryColumns.find((item) => item.id === target.summaryId);
  const summaryRow = state.summaryRows.find((item) => item.id === target.summaryId);
  const targetColumn = state.monthlyColumns.find((item) => item.id === target.columnId);
  const isProjectOverrideMode = Boolean(target.projectId);
  const targetProject = target.projectId
    ? state.projects.find((item) => item.id === target.projectId)
    : undefined;
  const existing = state.summaryFormulas.find(
    (formula) =>
      formula.targetKind === target.targetKind &&
      formula.summaryId === target.summaryId &&
      formula.metricId === target.metricId &&
      formula.columnId === target.columnId &&
      (formula.projectId ?? undefined) === target.projectId,
  );
  const inheritedGlobal = isProjectOverrideMode
    ? state.summaryFormulas.find(
        (formula) =>
          formula.targetKind === target.targetKind &&
          formula.summaryId === target.summaryId &&
          formula.metricId === target.metricId &&
          formula.columnId === target.columnId &&
          !formula.projectId,
      )
    : undefined;
  const availableSummaryRowOptions = useMemo(() => {
    const options: Array<{
      key: string;
      row: SummaryRowDefinition;
      metricId: string;
      metricLabel: string;
      sameMetric: boolean;
    }> = [];
    for (const row of state.summaryRows) {
      if (!row.enabled) continue;
      const formulas = state.summaryFormulas.filter(
        (formula) =>
          formula.targetKind === "row" &&
          !formula.projectId &&
          formula.summaryId === row.id &&
          formula.columnId === referenceColumn,
      );
      for (const formula of formulas) {
        const metric = state.monthlySummaryMetrics.find((m) => m.id === formula.metricId);
        if (!metric) continue;
        options.push({
          key: `${row.id}|${metric.id}`,
          row,
          metricId: metric.id,
          metricLabel: metric.label,
          sameMetric: metric.id === target.metricId,
        });
      }
    }
    return options.sort((a, b) => Number(b.sameMetric) - Number(a.sameMetric));
  }, [state.summaryRows, state.summaryFormulas, state.monthlySummaryMetrics, referenceColumn, target.metricId]);

  const availableSummaryColumnOptions = useMemo(() => {
    const options: Array<{
      key: string;
      column: SummaryColumnDefinition;
      metricId: string;
      metricLabel: string;
      sameMetric: boolean;
    }> = [];
    for (const column of state.summaryColumns) {
      if (!column.enabled) continue;
      const seenMetrics = new Set<string>();
      for (const formula of state.summaryFormulas) {
        if (
          formula.targetKind !== "column" ||
          formula.summaryId !== column.id ||
          formula.columnId !== referenceColumn ||
          (formula.projectId && formula.projectId !== target.projectId)
        ) {
          continue;
        }
        if (seenMetrics.has(formula.metricId)) continue;
        seenMetrics.add(formula.metricId);
        const metric = state.monthlySummaryMetrics.find((m) => m.id === formula.metricId);
        if (!metric) continue;
        options.push({
          key: `${column.id}|${metric.id}`,
          column,
          metricId: metric.id,
          metricLabel: metric.label,
          sameMetric: metric.id === target.metricId,
        });
      }
    }
    return options.sort((a, b) => Number(b.sameMetric) - Number(a.sameMetric));
  }, [
    state.summaryColumns,
    state.summaryFormulas,
    state.monthlySummaryMetrics,
    referenceColumn,
    target.metricId,
    target.projectId,
  ]);

  const loadTargetEditor = (next: FormulaTarget) => {
    const exact = state.summaryFormulas.find(
      (formula) =>
        formula.targetKind === next.targetKind &&
        formula.summaryId === next.summaryId &&
        formula.metricId === next.metricId &&
        formula.columnId === next.columnId &&
        (formula.projectId ?? undefined) === next.projectId,
    );
    const fallbackGlobal = next.projectId
      ? state.summaryFormulas.find(
          (formula) =>
            formula.targetKind === next.targetKind &&
            formula.summaryId === next.summaryId &&
            formula.metricId === next.metricId &&
            formula.columnId === next.columnId &&
            !formula.projectId,
        )
      : undefined;
    const found = exact ?? fallbackGlobal;
    const initialTokens = found
      ? formulaToTokens(found.formula, state, next.projectId, next.columnId)
      : [];
    setTokens(initialTokens);
    setSavedExpression(
      initialTokens
        .map((token) => token.raw)
        .join(" ")
        .trim(),
    );
    setRevision((value) => value + 1);
    setExpression({ internal: "", business: "" });
    setOnError(found?.formula.onError ?? "null");
    setBlankWhenInputsEmpty(Boolean(found?.formula.blankWhenInputsEmpty));
    setOptionsDirty(false);
    setReferenceColumn(next.columnId);
    const column = state.summaryColumns.find((item) => item.id === next.summaryId);
    if (next.targetKind === "column" && column?.months.length) {
      setPeriodKind("selected");
      setSelectedMonths(column.months);
    } else {
      const referencePeriod = firstReferencePeriodKind(
        found?.formula.ast ?? { kind: "literal", value: 0 },
      );
      setPeriodKind(
        referencePeriod === "previous" ? "previous" : referencePeriod === "ytd" ? "ytd" : "current",
      );
    }
    setMessage(null);
  };

  const dialogKey = `${target.targetKind}|${target.summaryId}|${target.metricId}|${target.columnId}|${target.projectId ?? ""}`;
  useEffect(() => {
    loadTargetEditor(target);
  }, [dialogKey]);

  const period = (): PeriodSelector => {
    if (periodKind === "range")
      return {
        kind: "range",
        from: Math.min(fromMonth, toMonth),
        to: Math.max(fromMonth, toMonth),
      };
    if (periodKind === "selected") return { kind: "selected", months: selectedMonths };
    return { kind: periodKind };
  };

  const addReference = (fieldId: string) => {
    const field = selectableFields.find((item) => item.id === fieldId);
    if (!field) return;
    const referencePeriod = field.scope === "project" ? undefined : period();
    const projectScope = target.targetKind === "row" ? "filtered" : undefined;
    editorRef.current?.insertReference({
      fieldId,
      rawReference: `metric:${fieldId}|${referenceColumn}|${periodToSyntax(referencePeriod)}${
        projectScope ? `|${projectScope}` : ""
      }`,
      columnId: field.scope === "project" && !projectScope ? undefined : referenceColumn,
      period: referencePeriod ? periodToSyntax(referencePeriod) : undefined,
      projectScope,
      label:
        field.scope === "project" && !projectScope
          ? `[${field.label}]`
          : `[${field.label} · ${
              state.monthlyColumns.find((column) => column.id === referenceColumn)?.label ??
              referenceColumn
            }${referencePeriod ? ` · ${periodLabel(referencePeriod)}` : ""}]`,
    });
  };

  const addProjectFieldReference = (field: KkvState["fieldDefinitions"][number]) => {
    const referencePeriod = field.scope === "project" ? undefined : period();
    const columnLabel =
      state.monthlyColumns.find((column) => column.id === referenceColumn)?.label ??
      referenceColumn;
    if (field.scope === "project") {
      editorRef.current?.insertReference({
        fieldId: field.id,
        rawReference: `ref:${field.id}`,
        label: `[${field.label}]`,
      });
      return;
    }
    if (field.scope === "calendar") {
      editorRef.current?.insertReference({
        fieldId: field.id,
        rawReference: `ref:${field.id}||${periodToSyntax(referencePeriod)}`,
        period: referencePeriod ? periodToSyntax(referencePeriod) : undefined,
        label: `[${field.label}${referencePeriod ? ` · ${periodLabel(referencePeriod)}` : ""}]`,
      });
      return;
    }
    editorRef.current?.insertReference({
      fieldId: field.id,
      rawReference: `ref:${field.id}|${referenceColumn}|${periodToSyntax(referencePeriod)}`,
      columnId: referenceColumn,
      period: referencePeriod ? periodToSyntax(referencePeriod) : undefined,
      label: `[${field.label} · ${columnLabel}${
        referencePeriod ? ` · ${periodLabel(referencePeriod)}` : ""
      }]`,
    });
  };

  const addSummaryProjectColumnReference = (col: KkvState["fieldDefinitions"][number]) => {
    const projectScope = target.targetKind === "row" ? "filtered" : undefined;
    editorRef.current?.insertReference({
      fieldId: col.id,
      rawReference: `pcol:${col.id}${projectScope ? `|${projectScope}` : ""}`,
      projectScope,
      label: `[${col.label}]`,
    });
  };

  const addSummaryReference = (
    summaryKind: "row" | "column",
    summaryId: string,
    metricId = target.metricId,
  ) => {
    const summary =
      summaryKind === "row"
        ? state.summaryRows.find((item) => item.id === summaryId)
        : state.summaryColumns.find((item) => item.id === summaryId);
    const refMetric = formulaFields.find((item) => item.id === metricId) ?? targetField;
    if (!summary || !refMetric) return;
    const projectScope =
      summaryKind === "column" && target.targetKind === "row" ? "filtered" : undefined;
    const referencePeriod = summaryKind === "row" ? period() : undefined;
    const columnLabel =
      state.monthlyColumns.find((column) => column.id === referenceColumn)?.label ??
      referenceColumn;
    editorRef.current?.insertReference({
      fieldId: metricId,
      rawReference: `summary:${summaryKind}|${summaryId}|${metricId}|${referenceColumn}|${periodToSyntax(
        referencePeriod,
      )}${projectScope ? `|${projectScope}` : ""}`,
      columnId: referenceColumn,
      period: referencePeriod ? periodToSyntax(referencePeriod) : undefined,
      projectScope,
      label: translateUi(`[${summary.label} · ${refMetric.label} · ${columnLabel} · ${
        summaryKind === "row" ? periodLabel(referencePeriod) : "Kết quả cột"
      }]`),
    });
  };

  const save = async () => {
    if (!targetField || saving) return;
    setSaving(true);
    try {
      const analysis = analyzeParentheses(expression.internal);
      if (analysis.unexpectedClosingIndexes.length) throw new Error(translateUi("Ngoặc đóng không hợp lệ."));
      const completed = completeMissingClosingParentheses(expression.internal);
      const ast = parseFormula(completed.source);
      if (createsSummaryCycle(state, target, ast))
        throw new Error(translateUi("Công thức tạo vòng lặp giữa các kết quả tổng hợp."));
      const resultType = typeCheck(
        ast,
        allProjectTypeCheckFields,
        formulaFields,
        summaryProjectColumnFields,
      );
      if (String(resultType).startsWith("Series<"))
        throw new Error(translateUi("Công thức tổng hợp phải trả về một giá trị, hãy dùng SUM, AVG, LAST…"));
      const saved: SummaryFormulaDefinition = {
        id: existing?.id ?? createClientId("summary-formula"),
        targetKind: target.targetKind,
        summaryId: target.summaryId,
        metricId: target.metricId,
        columnId: target.columnId,
        ...(target.projectId ? { projectId: target.projectId } : {}),
        formula: {
          id: existing?.formula.id ?? createClientId("formula"),
          ast,
          internalExpression: completed.source,
          businessExpression: `${expression.business}${")".repeat(completed.addedCount)}`,
          preserveUserParentheses: true,
          ...(onError !== "error" ? { onError } : {}),
          ...(blankWhenInputsEmpty ? { blankWhenInputsEmpty: true } : {}),
        },
      };
      updateState((current) => ({
        ...current,
        summaryFormulas: current.summaryFormulas.some((item) => item.id === saved.id)
          ? current.summaryFormulas.map((item) => (item.id === saved.id ? saved : item))
          : [...current.summaryFormulas, saved],
      }));
      await saveChanges();
      if (completed.addedCount) editorRef.current?.appendClosingParentheses(completed.addedCount);
      setSavedExpression(completed.source.replace(/\s+/g, " ").trim());
      setOptionsDirty(false);
      setMessage(null);
      showToast(
        completed.addedCount
          ? translateUi(`Đã tự bổ sung ${completed.addedCount} dấu ) ở cuối và lưu công thức tổng hợp.`)
          : translateUi("Đã lưu công thức tổng hợp."),
      );
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : translateUi("Công thức không hợp lệ."));
    } finally {
      setSaving(false);
    }
  };
  const requestClose = () => {
    if (saving) return;
    if (
      optionsDirty ||
      expression.internal.replace(/\s+/g, " ").trim() !== savedExpression.replace(/\s+/g, " ").trim()
    )
      setDiscardOpen(true);
    else onClose();
  };

  const needsSumWrap = useMemo(() => {
    const trimmed = expression.internal.trim();
    if (!trimmed) return false;
    try {
      const ast = parseFormula(completeMissingClosingParentheses(trimmed).source);
      const resultType = typeCheck(
        ast,
        allProjectTypeCheckFields,
        formulaFields,
        summaryProjectColumnFields,
      );
      return String(resultType).startsWith("Series<Number,");
    } catch {
      return false;
    }
  }, [expression.internal, allProjectTypeCheckFields, formulaFields, summaryProjectColumnFields]);

  const parsedDraftAst = useMemo(() => {
    if (!expression.internal.trim()) return undefined;
    try {
      return parseFormula(completeMissingClosingParentheses(expression.internal).source);
    } catch {
      return undefined;
    }
  }, [expression.internal]);

  const draftAstDiagnostic = useMemo(() => diagnoseFormulaAst(parsedDraftAst), [parsedDraftAst]);

  const previewAst = useMemo(() => {
    if (!expression.internal.trim()) return existing?.formula.ast;
    try {
      const ast = parseFormula(completeMissingClosingParentheses(expression.internal).source);
      const resultType = typeCheck(
        ast,
        allProjectTypeCheckFields,
        formulaFields,
        summaryProjectColumnFields,
      );
      return String(resultType).startsWith("Series<") ? undefined : ast;
    } catch {
      return undefined;
    }
  }, [
    existing?.formula.ast,
    expression.internal,
    state.monthlySummaryMetrics,
    allProjectTypeCheckFields,
    summaryProjectColumnFields,
  ]);

  const parenthesisAnalysis = analyzeParentheses(expression.internal);
  const summaryLabel = summaryColumn?.label ?? summaryRow?.label ?? translateUi("Vùng tổng hợp");
  const targetColumnLabel = targetColumn?.label ?? target.columnId;
  const periodSummary =
    target.targetKind === "row"
      ? periodKind === "ytd"
        ? translateUi("Từ đầu năm đến tháng hiện tại")
        : periodKind === "previous"
          ? translateUi("Tháng trước")
          : translateUi("Tháng hiện tại")
      : periodKind === "current"
        ? translateUi("Tháng hiện tại")
        : periodKind === "ytd"
          ? translateUi("Từ đầu năm đến tháng hiện tại")
          : formatMonthSelectionSummary(
              periodKind === "range"
                ? Array.from(
                    { length: Math.abs(toMonth - fromMonth) + 1 },
                    (_, index) => Math.min(fromMonth, toMonth) + index,
                  )
                : selectedMonths,
              state.periods.map((item) => item.month),
            );
  const applicationSummary =
    target.targetKind === "row"
      ? translateUi("Áp dụng tất cả các tháng")
      : periodSummary === "Tất cả các tháng"
        ? translateUi("Áp dụng tất cả các tháng")
        : translateUi(`Áp dụng ${periodSummary}`);

  const removeFormula = async () => {
    if (!existing || saving) return;
    setSaving(true);
    try {
      updateState((current) => ({
        ...current,
        summaryFormulas: current.summaryFormulas.filter((item) => item.id !== existing.id),
      }));
      await saveChanges();
      setDeleteConfirmOpen(false);
      showToast(
        isProjectOverrideMode
          ? translateUi("Đã xóa công thức riêng và quay lại công thức chung.")
          : translateUi("Đã xóa công thức tổng hợp."),
      );
      onClose();
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : translateUi("Không thể xóa công thức."));
    } finally {
      setSaving(false);
    }
  };

  const applyQuickPreset = (internalSource: string) => {
    try {
      const ast = parseFormula(internalSource);
      const nextTokens = formulaToTokens(
        {
          id: "preset",
          ast,
          internalExpression: internalSource,
          businessExpression: "",
          preserveUserParentheses: true,
        },
        state,
        target.projectId,
        target.columnId,
      );
      setTokens(nextTokens);
      setRevision((value) => value + 1);
      setMessage(null);
    } catch {
      // ignore invalid preset
    }
  };

  const quickPresets = useMemo(() => {
    const planCol =
      state.monthlyColumns.find((c) => c.role === "plan")?.id ??
      state.monthlyColumns.find((c) => c.id === "plan")?.id;
    const actualCol =
      state.monthlyColumns.find((c) => c.role === "actual")?.id ??
      state.monthlyColumns.find((c) => c.id === "actual")?.id ??
      defaultMonthlyColumnId(state);
    const hasPlanAndActual = Boolean(planCol && actualCol && planCol !== actualCol);

    if (target.targetKind === "column") {
      const monthsSyntax = periodToSyntax(
        summaryColumn?.months.length
          ? { kind: "selected", months: summaryColumn.months }
          : { kind: "range", from: 1, to: 12 },
      );
      const presets: Array<{ label: string; source: string }> = [
        {
          label: translateUi("Tổng các tháng"),
          source: `SUM([metric:${target.metricId}|${target.columnId}|${monthsSyntax}])`,
        },
        {
          label: translateUi("Trung bình"),
          source: `AVERAGE([metric:${target.metricId}|${target.columnId}|${monthsSyntax}])`,
        },
      ];
      if (hasPlanAndActual && planCol && actualCol) {
        presets.push(
          {
            label: translateUi("Chênh lệch (TH − KH)"),
            source: `SUM([metric:${target.metricId}|${actualCol}|${monthsSyntax}]) - SUM([metric:${target.metricId}|${planCol}|${monthsSyntax}])`,
          },
          {
            label: translateUi("% Đạt KH (chống chia 0)"),
            source: `IFERROR(SUM([metric:${target.metricId}|${actualCol}|${monthsSyntax}]) / SUM([metric:${target.metricId}|${planCol}|${monthsSyntax}]) * 100, 0)`,
          },
        );
      }
      return presets;
    }

    const totalRowCandidate = state.summaryRows.find(
      (row) =>
        row.enabled &&
        row.id !== target.summaryId &&
        state.summaryFormulas.some(
          (f) =>
            f.targetKind === "row" &&
            !f.projectId &&
            f.summaryId === row.id &&
            f.metricId === target.metricId &&
            f.columnId === target.columnId,
        ),
    );
    const rowPresets: Array<{ label: string; source: string }> = [
      {
        label: translateUi("Tổng các dự án"),
        source: `SUM([metric:${target.metricId}|${target.columnId}|current|filtered])`,
      },
      {
        label: translateUi("Trung bình các dự án"),
        source: `AVERAGE([metric:${target.metricId}|${target.columnId}|current|filtered])`,
      },
      {
        label: translateUi("Lũy kế từ đầu năm"),
        source: totalRowCandidate
          ? `SUM([summary:row|${totalRowCandidate.id}|${target.metricId}|${target.columnId}|ytd])`
          : `SUM([metric:${target.metricId}|${target.columnId}|ytd|filtered])`,
      },
    ];
    if (hasPlanAndActual && planCol && actualCol) {
      rowPresets.push({
        label: translateUi("Chênh lệch (TH − KH)"),
        source: `SUM([metric:${target.metricId}|${actualCol}|current|filtered]) - SUM([metric:${target.metricId}|${planCol}|current|filtered])`,
      });
    }
    return rowPresets;
  }, [state, target, summaryColumn]);

  return (
    <>
      <FormulaEditorSurface
        open
        title={
          isProjectOverrideMode
            ? existing
              ? translateUi("Sửa công thức tổng hợp riêng của dự án")
              : translateUi("Tạo công thức tổng hợp riêng cho dự án")
            : existing
              ? translateUi("Sửa công thức tổng hợp")
              : translateUi("Tạo công thức tổng hợp")
        }
        context={
          isProjectOverrideMode
            ? `${targetProject?.name ?? target.projectId} · ${summaryLabel} / ${targetField?.label ?? target.metricId} / ${targetColumnLabel}`
            : `${summaryLabel} / ${targetField?.label ?? target.metricId} / ${targetColumnLabel}`
        }
        actions={
          <Chip size="small" variant="outlined" label={applicationSummary} />
        }
        onClose={requestClose}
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
            gridTemplateRows: { lg: message ? "auto minmax(0, 1fr)" : "minmax(0, 1fr)" },
            gap: 2,
            height: { lg: "100%" },
            minHeight: 0,
            alignItems: "start",
          }}
        >
          {message && (
            <Alert severity="warning" onClose={() => setMessage(null)} sx={{ gridArea: "message" }}>
              {message}
            </Alert>
          )}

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
                  <Typography variant="overline" color="primary">{translateUi("1 · Công thức tổng hợp")}</Typography>
                  <Typography variant="h6">{translateUi("Soạn biểu thức")}</Typography>
                </Box>
                {existing && (
                  <Button color="error" onClick={() => setDeleteConfirmOpen(true)}>
                    {isProjectOverrideMode
                      ? translateUi("Quay lại công thức chung")
                      : translateUi("Xóa công thức")}
                  </Button>
                )}
              </Stack>

              {isProjectOverrideMode && (
                <Alert severity={existing ? "info" : "success"} sx={{ mt: 1, py: 0.25 }}>
                  {existing
                    ? translateUi("Ô này đang dùng công thức riêng cho dự án, ghi đè công thức chung.")
                    : inheritedGlobal
                      ? translateUi("Đang nạp sẵn công thức chung làm mẫu. Lưu lại sẽ tạo công thức riêng chỉ áp dụng cho dự án này.")
                      : translateUi("Chưa có công thức chung. Lưu lại sẽ tạo công thức riêng chỉ áp dụng cho dự án này.")}
                </Alert>
              )}

              <FormulaExpressionEditor
                ref={editorRef}
                tokens={tokens}
                revision={revision}
                onChange={setExpression}
                referenceContext={{
                  state,
                  projectId: target.projectId,
                  fields: isProjectOverrideMode
                    ? [...projectSelectableFields, ...selectableFields]
                    : selectableFields,
                  columnId: target.columnId,
                  validate: (reference) => {
                    if (
                      reference.kind === "summaryReference" &&
                      reference.summaryKind === target.targetKind &&
                      reference.summaryId === target.summaryId &&
                      reference.metricId === target.metricId &&
                      reference.columnId === target.columnId &&
                      (!reference.period || reference.period.kind === "current")
                    ) {
                      return translateUi("Không thể tự tham chiếu chính ô tổng hợp đang cấu hình ở cùng kỳ.");
                    }
                    if (
                      target.targetKind === "row" &&
                      reference.period &&
                      !["current", "previous", "ytd"].includes(reference.period.kind)
                    ) {
                      return translateUi("Công thức dòng tổng hợp chỉ hỗ trợ kỳ Tháng hiện tại, Tháng trước hoặc Từ đầu năm đến hiện tại.");
                    }
                    return undefined;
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
                  >{translateUi("Thiếu")} {parenthesisAnalysis.missingClosingCount} {translateUi("dấu ) ở cuối công thức. Khi lưu, hệ thống sẽ tự bổ sung.")}</Alert>
                )}
              {parenthesisAnalysis.unexpectedClosingIndexes.length > 0 && (
                <Alert severity="error" sx={{ mt: 1 }}>{translateUi("Dấu ) tại vị trí")} {parenthesisAnalysis.unexpectedClosingIndexes[0] + 1} {translateUi("không có dấu ( tương ứng.")}</Alert>
              )}
              {!parenthesisAnalysis.unexpectedClosingIndexes.length && draftAstDiagnostic && (
                <Alert severity="error" sx={{ mt: 1 }}>
                  {draftAstDiagnostic}
                </Alert>
              )}
              {needsSumWrap && (
                <Alert
                  severity="warning"
                  sx={{ mt: 1 }}
                  action={
                    <Button
                      color="inherit"
                      size="small"
                      onClick={() => {
                        const completed = completeMissingClosingParentheses(
                          expression.internal.trim(),
                        ).source;
                        applyQuickPreset(`SUM(${completed})`);
                      }}
                    >
                      {translateUi("Tự bọc SUM(…)")}
                    </Button>
                  }
                >
                  {translateUi("Biểu thức đang trả về nhiều giá trị theo tháng/dự án. Cần bọc trong hàm tổng hợp như SUM, AVERAGE…")}
                </Alert>
              )}

              {quickPresets.length > 0 && (
                <Stack
                  direction="row"
                  sx={{ mt: 1.25, gap: 0.5, flexWrap: "wrap", alignItems: "center" }}
                >
                  <Typography variant="caption" color="text.secondary" sx={{ mr: 0.25 }}>
                    {translateUi("Mẫu nhanh:")}
                  </Typography>
                  {quickPresets.map((preset) => (
                    <Chip
                      key={preset.label}
                      size="small"
                      variant="outlined"
                      clickable
                      label={preset.label}
                      onClick={() => applyQuickPreset(preset.source)}
                      sx={{ height: 24, fontSize: 12 }}
                    />
                  ))}
                </Stack>
              )}

              {previewAst && targetField && (
                <SummaryFormulaPreview
                  key={dialogKey}
                  state={state}
                  target={target}
                  targetField={targetField}
                  ast={previewAst}
                  formulaOptions={{
                    ...(onError !== "error" ? { onError } : {}),
                    ...(blankWhenInputsEmpty ? { blankWhenInputsEmpty: true } : {}),
                  }}
                />
              )}

              <Paper variant="outlined" sx={{ mt: 1.5, p: 1.25 }}>
                <Stack spacing={1}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                    <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>
                      {translateUi("Khi lỗi (vd chia cho 0):")}
                    </Typography>
                    <TextField
                      select
                      size="small"
                      value={onError}
                      onChange={(event) => {
                        setOnError(event.target.value as "error" | "null" | "zero");
                        setOptionsDirty(true);
                      }}
                      sx={{ minWidth: 145, "& .MuiInputBase-input": { py: 0.45, fontSize: 12.5 } }}
                    >
                      <MenuItem value="null" sx={{ fontSize: 12.5 }}>{translateUi("Để trống (—)")}</MenuItem>
                      <MenuItem value="zero" sx={{ fontSize: 12.5 }}>{translateUi("Trả về 0")}</MenuItem>
                      <MenuItem value="error" sx={{ fontSize: 12.5 }}>{translateUi("Báo lỗi")}</MenuItem>
                    </TextField>
                  </Stack>
                  <Stack
                    direction={{ xs: "column", sm: "row" }}
                    sx={{ justifyContent: "space-between", alignItems: { sm: "center" }, gap: 1 }}
                  >
                    <FormControlLabel
                      sx={{ m: 0 }}
                      control={
                        <Checkbox
                          size="small"
                          sx={{ p: 0.5, mr: 0.25 }}
                          checked={blankWhenInputsEmpty}
                          onChange={(event) => {
                            setBlankWhenInputsEmpty(event.target.checked);
                            setOptionsDirty(true);
                          }}
                        />
                      }
                      label={
                        <Typography variant="caption">
                          {translateUi("Để trống nếu tháng chưa nhập dữ liệu")}
                        </Typography>
                      }
                    />
                    <Button
                      variant="contained"
                      startIcon={<SaveRounded />}
                      onClick={save}
                      disabled={saving}
                      sx={{ whiteSpace: "nowrap", flexShrink: 0 }}
                    >
                      {saving ? translateUi("Đang lưu…") : translateUi("Lưu công thức")}
                    </Button>
                  </Stack>
                </Stack>
              </Paper>
            </CardContent>
          </Card>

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
            <CardContent>
              <Typography variant="overline" color="primary">{translateUi("2 · Chọn dữ liệu")}</Typography>

              {/* Chuyển nhanh 1-click Cột (Kế hoạch / Thực tế) và Phạm vi tháng */}
              <Stack spacing={0.75} sx={{ mt: 0.75 }}>
                {state.monthlyColumns.length > 1 && (
                  <Stack direction="row" sx={{ gap: 0.5, flexWrap: "wrap", alignItems: "center" }}>
                    <Typography variant="caption" color="text.secondary" sx={{ mr: 0.25 }}>
                      {translateUi("Cột:")}
                    </Typography>
                    {state.monthlyColumns.map((col) => (
                      <Chip
                        key={col.id}
                        size="small"
                        clickable
                        color={referenceColumn === col.id ? "primary" : "default"}
                        variant={referenceColumn === col.id ? "filled" : "outlined"}
                        label={col.label}
                        onClick={() => setReferenceColumn(col.id)}
                        sx={{ height: 24, fontSize: 12 }}
                      />
                    ))}
                  </Stack>
                )}
                <Stack direction="row" sx={{ gap: 0.5, flexWrap: "wrap", alignItems: "center" }}>
                  <Typography variant="caption" color="text.secondary" sx={{ mr: 0.25 }}>
                    {translateUi("Tháng:")}
                  </Typography>
                  {target.targetKind === "row" ? (
                    <>
                      <Chip
                        size="small"
                        clickable
                        color={periodKind === "current" ? "primary" : "default"}
                        variant={periodKind === "current" ? "filled" : "outlined"}
                        label={translateUi("Tháng hiện tại")}
                        onClick={() => setPeriodKind("current")}
                        sx={{ height: 24, fontSize: 12 }}
                      />
                      <Chip
                        size="small"
                        clickable
                        color={periodKind === "previous" ? "primary" : "default"}
                        variant={periodKind === "previous" ? "filled" : "outlined"}
                        label={translateUi("Tháng trước")}
                        onClick={() => setPeriodKind("previous")}
                        sx={{ height: 24, fontSize: 12 }}
                      />
                      <Chip
                        size="small"
                        clickable
                        color={periodKind === "ytd" ? "primary" : "default"}
                        variant={periodKind === "ytd" ? "filled" : "outlined"}
                        label={translateUi("Từ đầu năm")}
                        onClick={() => setPeriodKind("ytd")}
                        sx={{ height: 24, fontSize: 12 }}
                      />
                    </>
                  ) : (
                    <>
                      <Chip
                        size="small"
                        clickable
                        color={
                          periodKind === "range" && fromMonth === 1 && toMonth === 12
                            ? "primary"
                            : "default"
                        }
                        variant={
                          periodKind === "range" && fromMonth === 1 && toMonth === 12
                            ? "filled"
                            : "outlined"
                        }
                        label={translateUi("Cả năm")}
                        onClick={() => {
                          setPeriodKind("range");
                          setFromMonth(1);
                          setToMonth(12);
                        }}
                        sx={{ height: 24, fontSize: 12 }}
                      />
                      {summaryColumn &&
                        summaryColumn.months.length > 0 &&
                        summaryColumn.months.length < 12 && (
                          <Chip
                            size="small"
                            clickable
                            color={
                              periodKind === "selected" &&
                              selectedMonths.length === summaryColumn.months.length &&
                              selectedMonths.every((m, idx) => m === summaryColumn.months[idx])
                                ? "primary"
                                : "default"
                            }
                            variant={
                              periodKind === "selected" &&
                              selectedMonths.length === summaryColumn.months.length &&
                              selectedMonths.every((m, idx) => m === summaryColumn.months[idx])
                                ? "filled"
                                : "outlined"
                            }
                            label={formatMonthRange(
                              summaryColumn.months,
                              state.periods.map((p) => p.month),
                            )}
                            onClick={() => {
                              setPeriodKind("selected");
                              setSelectedMonths(summaryColumn.months);
                            }}
                            sx={{ height: 24, fontSize: 12 }}
                          />
                        )}
                      <Chip
                        size="small"
                        clickable
                        variant="outlined"
                        label={translateUi("Chọn tháng…")}
                        onClick={() => setReferenceDialogOpen(true)}
                        sx={{ height: 24, fontSize: 12 }}
                      />
                    </>
                  )}
                </Stack>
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

              <Box sx={{ mt: 1.5 }}>
                <Stack spacing={1.5}>
                  {isProjectOverrideMode &&
                    projectReferenceFieldGroups.map((group) => (
                      <Box key={`project-${group.scope}`}>
                        <Typography variant="subtitle2">
                          {group.scope === "project"
                            ? translateUi("Trường thông tin & chỉ tiêu riêng của dự án")
                            : group.scope === "monthly"
                              ? translateUi("Dữ liệu 12 tháng của dự án")
                              : fieldScopeLabel(group.fields[0].scope)}
                        </Typography>
                        <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap", mt: 0.75 }}>
                          {group.fields.map((field) => (
                            <Tooltip
                              key={field.id}
                              arrow
                              title={`${field.label}${field.suffix ? ` · ${field.suffix}` : ""}`}
                            >
                              <Chip
                                clickable
                                variant="outlined"
                                color={group.scope === "project" ? "primary" : "default"}
                                label={`${field.label}${field.suffix ? ` · ${field.suffix}` : ""}`}
                                onClick={() => addProjectFieldReference(field)}
                              />
                            </Tooltip>
                          ))}
                        </Stack>
                      </Box>
                    ))}
                  {referenceFieldGroups.map((group) => (
                    <Box key={group.scope}>
                      <Typography variant="subtitle2">
                        {isProjectOverrideMode
                          ? translateUi("Chỉ tiêu tổng hợp chung")
                          : fieldScopeLabel(group.fields[0].scope)}
                      </Typography>
                      <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap", mt: 0.75 }}>
                        {group.fields.map((field) => (
                          <Tooltip
                            key={field.id}
                            arrow
                            title={`${field.label}${field.suffix ? ` · ${field.suffix}` : ""}`}
                          >
                            <Chip
                              clickable
                              variant="outlined"
                              label={`${field.label}${field.suffix ? ` · ${field.suffix}` : ""}`}
                              onClick={() => addReference(field.id)}
                            />
                          </Tooltip>
                        ))}
                      </Stack>
                    </Box>
                  ))}
                  {filteredSummaryProjectColumns.length > 0 && (
                    <Box>
                      <Typography variant="subtitle2">
                        {translateUi("Cột thông tin dự án chung")}
                      </Typography>
                      <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap", mt: 0.75 }}>
                        {filteredSummaryProjectColumns.map((col) => (
                          <Tooltip key={col.id} arrow title={col.label}>
                            <Chip
                              clickable
                              variant="outlined"
                              color="secondary"
                              label={col.label}
                              onClick={() => addSummaryProjectColumnReference(col)}
                            />
                          </Tooltip>
                        ))}
                      </Stack>
                    </Box>
                  )}
                  {filteredCalendarFields.length > 0 && (
                    <Box>
                      <Typography variant="subtitle2">{translateUi("Lịch làm việc")}</Typography>
                      <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap", mt: 0.75 }}>
                        {filteredCalendarFields.map((field) => (
                          <Tooltip
                            key={field.id}
                            arrow
                            title={`${field.label}${field.suffix ? ` · ${field.suffix}` : ""}`}
                          >
                            <Chip
                              clickable
                              variant="outlined"
                              label={`${field.label}${field.suffix ? ` · ${field.suffix}` : ""}`}
                              onClick={() => addProjectFieldReference(field)}
                            />
                          </Tooltip>
                        ))}
                      </Stack>
                    </Box>
                  )}
                  {!referenceFieldGroups.length &&
                    !projectReferenceFieldGroups.length &&
                    !filteredSummaryProjectColumns.length &&
                    !filteredCalendarFields.length && (
                      <Alert severity="info">{translateUi("Không tìm thấy trường phù hợp.")}</Alert>
                    )}
                </Stack>
              </Box>

              {(availableSummaryRowOptions.length > 0 || availableSummaryColumnOptions.length > 0) && (
                <Box sx={{ mt: 2, pt: 2, borderTop: 1, borderColor: "divider" }}>
                  <Typography variant="subtitle2">{translateUi("Kết quả tổng hợp")}</Typography>
                  <Typography variant="caption" color="text.secondary">{translateUi("Chèn kết quả đã tính của một dòng hoặc cột tổng hợp khác (hỗ trợ cả chỉ tiêu khác).")}</Typography>
                  {availableSummaryRowOptions.length > 0 && (
                    <Box sx={{ mt: 1 }}>
                      <Typography variant="caption" color="text.secondary">{translateUi("Dòng tổng hợp")}</Typography>
                      <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap", mt: 0.5 }}>
                        {availableSummaryRowOptions.map((option) => (
                          <Chip
                            key={option.key}
                            clickable
                            variant="outlined"
                            color={option.sameMetric ? "default" : "primary"}
                            disabled={
                              target.targetKind === "row" &&
                              target.summaryId === option.row.id &&
                              target.metricId === option.metricId &&
                              target.columnId === referenceColumn &&
                              periodKind !== "previous"
                            }
                            label={
                              option.sameMetric
                                ? option.row.label
                                : `${option.row.label} · ${option.metricLabel}`
                            }
                            onClick={() =>
                              addSummaryReference("row", option.row.id, option.metricId)
                            }
                          />
                        ))}
                      </Stack>
                    </Box>
                  )}
                  {availableSummaryColumnOptions.length > 0 && (
                    <Box sx={{ mt: 1 }}>
                      <Typography variant="caption" color="text.secondary">{translateUi("Cột tổng hợp")}</Typography>
                      <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap", mt: 0.5 }}>
                        {availableSummaryColumnOptions.map((option) => (
                          <Chip
                            key={option.key}
                            clickable
                            variant="outlined"
                            color={option.sameMetric ? "default" : "primary"}
                            disabled={
                              target.targetKind === "column" &&
                              target.summaryId === option.column.id &&
                              target.metricId === option.metricId &&
                              target.columnId === referenceColumn
                            }
                            label={
                              option.sameMetric
                                ? option.column.label
                                : `${option.column.label} · ${option.metricLabel}`
                            }
                            onClick={() =>
                              addSummaryReference("column", option.column.id, option.metricId)
                            }
                          />
                        ))}
                      </Stack>
                    </Box>
                  )}
                </Box>
              )}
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
                const items = functionCatalog.filter((item) => group.codes.has(item.code));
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
                            label={item.label}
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
      </FormulaEditorSurface>
      <DiscardChangesDialog
        open={discardOpen}
        onContinue={() => setDiscardOpen(false)}
        onDiscard={onClose}
      />

      <Dialog
        open={referenceDialogOpen}
        onClose={() => setReferenceDialogOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle sx={{ pr: 7 }}>
          <Typography variant="h6" component="div">{translateUi("Thay đổi tham chiếu")}</Typography>
          <Typography variant="body2" color="text.secondary">{translateUi("Thiết lập cột, thời điểm và phạm vi dự án cho trường dữ liệu được chèn tiếp theo.")}</Typography>
          <IconButton
            aria-label={translateUi("Đóng thay đổi tham chiếu")}
            onClick={() => setReferenceDialogOpen(false)}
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
              value={referenceColumn}
              onChange={(event) => setReferenceColumn(event.target.value)}
              helperText={translateUi(`Mặc định theo cột nhận kết quả: ${targetColumnLabel}. Chỉ đổi khi cần tham chiếu chéo.`)}
            >
              {state.monthlyColumns.map((column) => (
                <MenuItem key={column.id} value={column.id}>
                  {column.label}
                </MenuItem>
              ))}
            </TextField>

            {target.targetKind === "row" ? (
              <TextField
                select
                fullWidth
                label={translateUi("Thời điểm tham chiếu")}
                value={periodKind === "previous" || periodKind === "ytd" ? periodKind : "current"}
                onChange={(event) =>
                  setPeriodKind(event.target.value as "current" | "previous" | "ytd")
                }
                helperText={translateUi("Dòng lũy kế có thể lấy kết quả của chính nó ở tháng trước.")}
              >
                <MenuItem value="current">{translateUi("Tháng hiện tại")}</MenuItem>
                <MenuItem value="previous">{translateUi("Tháng trước")}</MenuItem>
                <MenuItem value="ytd">{translateUi("Từ đầu năm đến tháng hiện tại")}</MenuItem>
              </TextField>
            ) : (
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", md: "repeat(3, minmax(0, 1fr))" },
                  gap: 1.5,
                }}
              >
                <TextField
                  select
                  label={translateUi("Thời điểm tham chiếu")}
                  value={periodKind}
                  onChange={(event) => setPeriodKind(event.target.value as typeof periodKind)}
                >
                  <MenuItem value="current">{translateUi("Tháng hiện tại")}</MenuItem>
                  <MenuItem value="range">{translateUi("Khoảng tháng")}</MenuItem>
                  <MenuItem value="selected">{translateUi("Các tháng đã chọn")}</MenuItem>
                  <MenuItem value="ytd">{translateUi("Từ đầu năm đến hiện tại")}</MenuItem>
                </TextField>
                {periodKind === "range" && (
                  <>
                    <TextField
                      select
                      label={translateUi("Từ tháng")}
                      value={fromMonth}
                      onChange={(event) => setFromMonth(Number(event.target.value))}
                    >
                      {state.periods.map((item) => (
                        <MenuItem key={item.month} value={item.month}>
                          {item.label}
                        </MenuItem>
                      ))}
                    </TextField>
                    <TextField
                      select
                      label={translateUi("Đến tháng")}
                      value={toMonth}
                      onChange={(event) => setToMonth(Number(event.target.value))}
                    >
                      {state.periods.map((item) => (
                        <MenuItem key={item.month} value={item.month}>
                          {item.label}
                        </MenuItem>
                      ))}
                    </TextField>
                  </>
                )}
                {periodKind === "selected" && (
                  <FormControl fullWidth sx={{ gridColumn: { md: "span 2" } }}>
                    <InputLabel>{translateUi("Tháng được chọn")}</InputLabel>
                    <Select
                      multiple
                      label={translateUi("Tháng được chọn")}
                      value={selectedMonths}
                      onChange={(event) => setSelectedMonths(event.target.value as number[])}
                      renderValue={(items) =>
                        formatMonthRange(
                          items,
                          state.periods.map((period) => period.month),
                        )
                      }
                    >
                      {state.periods.map((item) => (
                        <MenuItem key={item.month} value={item.month}>
                          <Checkbox checked={selectedMonths.includes(item.month)} />
                          <ListItemText primary={item.label} />
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                )}
              </Box>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setReferenceDialogOpen(false)}>Xong</Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          {isProjectOverrideMode
            ? translateUi("Quay lại công thức chung?")
            : translateUi("Xóa công thức tổng hợp?")}
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            <Typography>
              {isProjectOverrideMode
                ? translateUi("Bạn sắp xóa công thức riêng của dự án tại:")
                : translateUi("Bạn sắp xóa công thức đã lưu tại:")}
            </Typography>
            <Paper variant="outlined" sx={{ p: 1.5, bgcolor: "action.hover" }}>
              <Typography sx={{ fontWeight: 700 }}>
                {summaryLabel} → {targetField?.label ?? target.metricId} → {targetColumnLabel}
              </Typography>
            </Paper>
            <Typography variant="body2" color="text.secondary">
              {isProjectOverrideMode
                ? translateUi("Sau khi xóa, ô này của dự án sẽ tự động tính lại theo công thức chung của hệ thống.")
                : translateUi("Sau khi xóa, ô này sẽ chuyển thành “Chưa cấu hình” và không còn được tính trong vùng tổng hợp. Thao tác này không xóa trường dữ liệu nguồn.")}
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button color="inherit" onClick={() => setDeleteConfirmOpen(false)}>{translateUi("Hủy")}</Button>
          <Button color="error" variant="contained" onClick={() => void removeFormula()} disabled={saving}>
            {isProjectOverrideMode
              ? translateUi("Quay lại công thức chung")
              : translateUi("Xóa công thức")}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

interface TraceMatrixRow {
  key: string;
  field: KkvState["fieldDefinitions"][number];
  columnLabel: string;
  commonValue?: unknown;
  monthlyValues: Map<number, unknown>;
}

function formulaUsesDynamicMonth(ast: FormulaAst, state: KkvState): boolean {
  if (ast.kind === "summaryReference") return ast.summaryKind === "row";
  if (ast.kind === "fieldReference" || ast.kind === "metricReference") {
    if (ast.kind === "fieldReference") {
      const field = state.fieldDefinitions.find((item) => item.id === ast.fieldId);
      if (field?.scope === "project") return false;
    }
    const kind = ast.period?.kind ?? "current";
    return ["current", "previous", "next", "offset", "ytd"].includes(kind);
  }
  if (ast.kind === "binary") {
    return formulaUsesDynamicMonth(ast.left, state) || formulaUsesDynamicMonth(ast.right, state);
  }
  if (ast.kind === "function") {
    return ast.args.some((argument) => formulaUsesDynamicMonth(argument, state));
  }
  return false;
}

function createTraceMatrix(trace: TraceEntry[], state: KkvState): TraceMatrixRow[] {
  const rows = new Map<string, TraceMatrixRow>();
  trace.forEach((entry) => {
    const field = state.fieldDefinitions.find((item) => item.id === entry.fieldId);
    if (!field) return;
    const key = `${entry.fieldId}|${entry.columnId ?? "project"}`;
    const row = rows.get(key) ?? {
      key,
      field,
      columnLabel: entry.columnId
        ? (state.monthlyColumns.find((column) => column.id === entry.columnId)?.label ??
          entry.columnId)
        : translateUi("Thông tin dự án"),
      monthlyValues: new Map<number, unknown>(),
    };
    if (entry.month == null) row.commonValue = entry.value;
    else row.monthlyValues.set(entry.month, entry.value);
    rows.set(key, row);
  });
  return [...rows.values()];
}

function scalarValue(result: CalculationResult | null) {
  return result?.value.kind === "scalar" ? result.value.value : null;
}

function previewStatus(result: CalculationResult) {
  if (result.state === "Error") return formulaErrorLabel(result.errorCode);
  if (result.state === "Null") return translateUi("Chưa có kết quả");
  if (result.state === "ErrorFallback") return translateUi("Đang dùng giá trị thay thế");
  return translateUi("Hợp lệ");
}

function TraceValue({ row, value }: { row: TraceMatrixRow; value: unknown }) {
  useI18n();
  if (value == null) {
    return (
      <Typography variant="caption" color="text.secondary">{translateUi("Chưa nhập")}</Typography>
    );
  }
  return <FieldValueDisplay field={row.field} value={value} />;
}

function SummaryFormulaPreview({
  state,
  target,
  targetField,
  ast,
  formulaOptions,
}: {
  state: KkvState;
  target: FormulaTarget;
  targetField: KkvState["fieldDefinitions"][number];
  ast: FormulaAst;
  formulaOptions?: Record<string, unknown>;
}) {
  useI18n();
  const projects = useMemo(
    () => state.projects.filter((project) => project.year === state.selectedYear),
    [state.projects, state.selectedYear],
  );
  const summaryColumn = state.summaryColumns.find((item) => item.id === target.summaryId);
  const summaryRow = state.summaryRows.find((item) => item.id === target.summaryId);
  const defaultMonth =
    target.targetKind === "column" && summaryColumn?.months.length
      ? Math.max(...summaryColumn.months)
      : (state.periods.at(-1)?.month ?? 12);
  const defaultPreviewProjectId = useMemo(() => {
    if (target.projectId) return target.projectId;
    const withData = projects.find((item) => {
      const mapped = monthlyFieldForSummaryMetric(state, item.id, target.metricId);
      return (
        mapped &&
        monthlyFieldAllowsColumn(state, item.id, mapped.id, target.columnId) &&
        state.monthlyValues.some(
          (v) =>
            v.projectId === item.id &&
            v.year === state.selectedYear &&
            v.fieldId === mapped.id &&
            v.columnId === target.columnId &&
            v.value != null,
        )
      );
    });
    const withMapping = projects.find((item) => {
      const mapped = monthlyFieldForSummaryMetric(state, item.id, target.metricId);
      return mapped && monthlyFieldAllowsColumn(state, item.id, mapped.id, target.columnId);
    });
    return withData?.id ?? withMapping?.id ?? projects[0]?.id ?? "";
  }, [projects, state, target.projectId, target.metricId, target.columnId]);
  const [projectId, setProjectId] = useState(defaultPreviewProjectId);
  const [contextMonth, setContextMonth] = useState(defaultMonth);
  const [showAllProjects, setShowAllProjects] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const project = projects.find((item) => item.id === projectId) ?? projects[0];
  const usesDynamicMonth = formulaUsesDynamicMonth(ast, state);
  const projectScope = aggregateProjectScope(ast);
  const previewProjects = showAllProjects ? projects : project ? [project] : [];
  const backendPreview = useBackendPreview(
    ast,
    previewProjects.map((item) => ({
      kind: target.targetKind === "column" ? "summaryColumn" : "summaryRow",
      projectId: item.id,
      fieldId: targetField.id,
      summaryId: target.summaryId,
      year: state.selectedYear,
      month: contextMonth,
      columnId: target.columnId,
    })),
    formulaOptions,
  );
  const preview =
    backendPreview.results[previewProjects.findIndex((item) => item.id === project?.id)] ?? null;
  const traceRows = preview ? createTraceMatrix(preview.trace, state) : [];
  const traceValues = traceRows.flatMap((row) => [
    ...(row.commonValue === undefined ? [] : [row.commonValue]),
    ...row.monthlyValues.values(),
  ]);
  const missingCount = traceValues.filter((value) => value == null).length;
  const zeroCount = traceValues.filter((value) => Number(value) === 0 && value != null).length;
  const columnLabel =
    state.monthlyColumns.find((item) => item.id === target.columnId)?.label ?? target.columnId;
  const summaryLabel =
    target.targetKind === "column"
      ? (summaryColumn?.label ?? translateUi("Cột tổng hợp"))
      : (summaryRow?.label ?? translateUi("Dòng tổng hợp"));
  const projectResults = showAllProjects
    ? projects.flatMap((item, index) =>
        backendPreview.results[index]
          ? [
              {
                project: item,
                result: backendPreview.results[index],
              },
            ]
          : [],
      )
    : [];

  const compactResult =
    preview?.state === "Error" ? (
      <Typography color="error" sx={{ fontWeight: 700 }}>
        {formulaErrorLabel(preview.errorCode)}
      </Typography>
    ) : (
      <FieldValueDisplay field={targetField} value={scalarValue(preview)} strong />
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
          <Stack direction="row" sx={{ gap: 1, alignItems: "center", flexWrap: "wrap" }}>
            <Typography variant="subtitle2">{translateUi("Kết quả xem thử")}</Typography>
            {compactResult}
            <Chip
              size="small"
              color={
                preview?.state === "Error"
                  ? "error"
                  : preview?.state === "Value"
                    ? "success"
                    : "warning"
              }
              label={
                backendPreview.error ||
                (backendPreview.loading
                  ? translateUi("Đang tính trên máy chủ…")
                  : preview
                    ? preview.state === "Error"
                      ? translateUi("Có lỗi")
                      : previewStatus(preview)
                    : translateUi("Chưa có dữ liệu"))
              }
            />
          </Stack>
          <Stack direction="row" sx={{ gap: 1, alignItems: "center", flexWrap: "wrap" }}>
            {!target.projectId && target.targetKind === "column" && projects.length > 1 && (
              <TextField
                select
                size="small"
                value={project?.id ?? ""}
                onChange={(event) => setProjectId(event.target.value)}
                aria-label={translateUi("Dự án xem thử")}
                sx={{
                  minWidth: 160,
                  maxWidth: 220,
                  bgcolor: "background.paper",
                  "& .MuiInputBase-input": { py: 0.4, fontSize: 12 },
                }}
              >
                {projects.map((item) => (
                  <MenuItem key={item.id} value={item.id} sx={{ fontSize: 12 }}>
                    {item.name}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <Button size="small" variant="outlined" onClick={() => setShowDetails(true)}>
              {translateUi("Xem chi tiết")}
            </Button>
          </Stack>
        </Stack>
      </Paper>

      <Dialog open={showDetails} onClose={() => setShowDetails(false)} fullWidth maxWidth="lg">
        <DialogTitle>
          <Typography variant="h6" component="div">{translateUi("Chi tiết kết quả xem thử")}</Typography>
          <Typography variant="body2" color="text.secondary">
            {summaryLabel} → {targetField.label} → {columnLabel}
          </Typography>
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            {showDetails && project && (target.targetKind === "row" || usesDynamicMonth) && (
              <MonthlyFormulaPreview
                ast={ast}
                context={{
                  kind: target.targetKind === "row" ? "summaryRow" : "summaryColumn",
                  projectId: project.id,
                  fieldId: targetField.id,
                  summaryId: target.summaryId,
                  year: state.selectedYear,
                  columnId: target.columnId,
                }}
                months={
                  target.targetKind === "row"
                    ? state.periods.map((item) => item.month)
                    : (summaryColumn?.months ?? [])
                }
                month={contextMonth}
                field={targetField}
                onMonth={setContextMonth}
                formulaOptions={formulaOptions}
              />
            )}
            <Box>
              <Typography variant="h6">{translateUi("Kiểm tra với dữ liệu thật")}</Typography>
              <Typography variant="body2" color="text.secondary">{translateUi("Vị trí nhận kết quả:")} {summaryLabel} → {targetField.label} → {columnLabel}
              </Typography>
            </Box>

            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", md: usesDynamicMonth ? "2fr 1fr" : "1fr" },
                gap: 1.5,
              }}
            >
              {target.targetKind === "column" ? (
                <TextField
                  select
                  size="small"
                  label={translateUi("Dự án kiểm tra")}
                  value={project?.id ?? ""}
                  onChange={(event) => setProjectId(event.target.value)}
                >
                  {projects.map((item) => (
                    <MenuItem key={item.id} value={item.id}>
                      {item.name}
                    </MenuItem>
                  ))}
                </TextField>
              ) : (
                <Alert severity="info">
                  {projectScope === "filtered"
                    ? translateUi("Ở bảng tổng hợp, công thức chỉ dùng các dự án theo bộ lọc. Trang cấu hình chưa áp dụng bộ lọc nên phần xem trước dùng toàn bộ dự án trong năm.")
                    : translateUi("Công thức này tổng hợp dữ liệu của tất cả dự án trong năm.")}
                </Alert>
              )}
              {usesDynamicMonth && (
                <TextField
                  select
                  size="small"
                  label={translateUi("Tháng ngữ cảnh")}
                  value={contextMonth}
                  onChange={(event) => setContextMonth(Number(event.target.value))}
                  helperText={translateUi("Dùng cho Tháng hiện tại, Tháng trước hoặc Từ đầu năm đến tháng này.")}
                >
                  {state.periods.map((item) => (
                    <MenuItem key={item.month} value={item.month}>
                      {item.label}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            </Box>

            <Box sx={{ p: 1.5, bgcolor: "action.hover", borderRadius: 1 }}>
              <Typography variant="caption" color="text.secondary">{translateUi("Công thức đang kiểm tra")}</Typography>
              <Typography variant="body2">{summaryBusinessExpression(ast, state)}</Typography>
              <Stack direction="row" sx={{ alignItems: "center", gap: 1, mt: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>{translateUi("Kết quả:")}</Typography>
                {preview?.state === "Error" ? (
                  <Typography color="error">{formulaErrorLabel(preview.errorCode)}</Typography>
                ) : (
                  <FieldValueDisplay field={targetField} value={scalarValue(preview)} strong />
                )}
              </Stack>
            </Box>

            <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap" }}>
              {preview?.state !== "Error" && (
                <Chip size="small" color="success" label={translateUi("Công thức hợp lệ")} />
              )}
              <Chip
                size="small"
                color={missingCount ? "warning" : "default"}
                label={translateUi(`${missingCount} giá trị chưa nhập được dùng như 0`)}
              />
              <Chip size="small" label={translateUi(`${zeroCount} giá trị bằng 0`)} />
            </Stack>

            {missingCount > 0 && (
              <Alert severity="warning">{translateUi("Công thức vẫn được tính và đang dùng")} {missingCount} {translateUi("giá trị chưa nhập như số 0.")}</Alert>
            )}

            {target.targetKind === "column" && traceRows.length > 0 && (
              <Box>
                <Typography variant="subtitle2" gutterBottom>{translateUi("Dữ liệu thực tế tham gia phép tính")}</Typography>
                <TableContainer sx={{ border: 1, borderColor: "divider", borderRadius: 1 }}>
                  <Table size="small" sx={{ minWidth: 1050 }}>
                    <TableHead>
                      <TableRow>
                        <TableCell sx={{ minWidth: 190 }}>{translateUi("Trường dữ liệu")}</TableCell>
                        <TableCell sx={{ minWidth: 110 }}>{translateUi("Cột")}</TableCell>
                        <TableCell align="right">{translateUi("Giá trị chung")}</TableCell>
                        {state.periods.map((item) => (
                          <TableCell key={item.month} align="right" sx={{ minWidth: 76 }}>
                            T{item.month}
                          </TableCell>
                        ))}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {traceRows.map((row) => (
                        <TableRow key={row.key}>
                          <TableCell>{row.field.label}</TableCell>
                          <TableCell>{row.columnLabel}</TableCell>
                          <TableCell align="right">
                            {row.commonValue === undefined ? (
                              "—"
                            ) : (
                              <TraceValue row={row} value={row.commonValue} />
                            )}
                          </TableCell>
                          {state.periods.map((item) => (
                            <TableCell key={item.month} align="right">
                              {row.monthlyValues.has(item.month) ? (
                                <TraceValue row={row} value={row.monthlyValues.get(item.month)} />
                              ) : (
                                "—"
                              )}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Box>
            )}

            {target.targetKind === "column" && (
              <Box>
                <Button size="small" onClick={() => setShowAllProjects((value) => !value)}>
                  {showAllProjects ? translateUi("Ẩn kết quả các dự án") : translateUi("Kiểm tra tất cả dự án")}
                </Button>
                {showAllProjects && (
                  <TableContainer
                    sx={{ mt: 1, border: 1, borderColor: "divider", borderRadius: 1 }}
                  >
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>{translateUi("Dự án")}</TableCell>
                          <TableCell align="right">{translateUi("Kết quả")}</TableCell>
                          <TableCell>{translateUi("Trạng thái")}</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {projectResults.map(({ project: item, result }) => (
                          <TableRow key={item.id}>
                            <TableCell>{item.name}</TableCell>
                            <TableCell align="right">
                              <FieldValueDisplay field={targetField} value={scalarValue(result)} />
                            </TableCell>
                            <TableCell>
                              <Typography
                                variant="body2"
                                color={result.state === "Error" ? "error" : "text.primary"}
                              >
                                {previewStatus(result)}
                              </Typography>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )}
              </Box>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowDetails(false)}>{translateUi("Đóng")}</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

function ProjectOverridesDialog({
  state,
  target,
  updateState,
  onClose,
  onEditProjectOverride,
}: {
  state: KkvState;
  target: FormulaTarget;
  updateState: UpdateState;
  onClose: () => void;
  onEditProjectOverride: (projectId: string) => void;
}) {
  useI18n();
  const { saveChanges } = useKkv();
  const { showToast } = useToast();
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const summaryColumn = state.summaryColumns.find((item) => item.id === target.summaryId);
  const metric = state.monthlySummaryMetrics.find((item) => item.id === target.metricId);
  const column = state.monthlyColumns.find((item) => item.id === target.columnId);

  const overrides = state.summaryFormulas.filter(
    (formula) =>
      formula.targetKind === "column" &&
      formula.summaryId === target.summaryId &&
      formula.metricId === target.metricId &&
      formula.columnId === target.columnId &&
      Boolean(formula.projectId),
  );
  const overriddenIds = new Set(overrides.map((item) => item.projectId!));
  const yearProjects = state.projects
    .filter((project) => project.year === state.selectedYear)
    .sort((a, b) => a.name.localeCompare(b.name, "vi"));
  const availableProjects = yearProjects.filter((project) => !overriddenIds.has(project.id));

  const removeOverride = async (formula: SummaryFormulaDefinition) => {
    setBusyId(formula.id);
    try {
      updateState((current) => ({
        ...current,
        summaryFormulas: current.summaryFormulas.filter((item) => item.id !== formula.id),
      }));
      await saveChanges();
      showToast(translateUi("Đã xóa công thức riêng và quay lại công thức chung."));
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : translateUi("Không thể xóa công thức."), {
        severity: "error",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle sx={{ pr: 7 }}>
        <Typography variant="h6" component="div">{translateUi("Quản lý công thức riêng theo dự án")}</Typography>
        <Typography variant="body2" color="text.secondary">
          {[
            summaryColumn?.label ?? target.summaryId,
            metric?.label ?? target.metricId,
            summaryColumn?.singleColumn ? translateUi("Giá trị (Cột đơn)") : (column?.label ?? target.columnId),
          ].join(" · ")}
        </Typography>
        <IconButton
          aria-label={translateUi("Đóng")}
          onClick={onClose}
          sx={{ position: "absolute", right: 12, top: 12 }}
        >
          <CloseRounded />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {overrides.length === 0 ? (
            <Alert severity="info">
              {translateUi("Chưa có dự án nào dùng công thức riêng cho ô này.")}
            </Alert>
          ) : (
            <Stack spacing={1}>
              {overrides.map((formula) => {
                const project = state.projects.find((item) => item.id === formula.projectId);
                return (
                  <Paper key={formula.id} variant="outlined" sx={{ p: 1.5, borderRadius: 1.5 }}>
                    <Stack
                      direction={{ xs: "column", sm: "row" }}
                      spacing={1}
                      sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}
                    >
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                          {project?.name ?? formula.projectId}
                        </Typography>
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ display: "block", overflowWrap: "anywhere", mt: 0.25 }}
                        >
                          {astToBusinessExpression(
                            formula.formula.ast,
                            state,
                            formula.projectId,
                            formula.columnId,
                          )}
                        </Typography>
                      </Box>
                      <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<EditOutlined fontSize="small" />}
                          onClick={() => onEditProjectOverride(formula.projectId!)}
                        >
                          {translateUi("Sửa")}
                        </Button>
                        <Button
                          size="small"
                          color="error"
                          disabled={busyId === formula.id}
                          onClick={() => void removeOverride(formula)}
                        >
                          {translateUi("Quay lại công thức chung")}
                        </Button>
                      </Stack>
                    </Stack>
                  </Paper>
                );
              })}
            </Stack>
          )}

          {availableProjects.length > 0 && (
            <Paper variant="outlined" sx={{ p: 1.5, bgcolor: "grey.50", borderRadius: 1.5 }}>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                {translateUi("Thêm công thức riêng cho dự án")}
              </Typography>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <TextField
                  select
                  size="small"
                  fullWidth
                  label={translateUi("Chọn dự án")}
                  value={selectedProjectId}
                  onChange={(event) => setSelectedProjectId(event.target.value)}
                >
                  {availableProjects.map((project) => (
                    <MenuItem key={project.id} value={project.id}>
                      {project.name}
                    </MenuItem>
                  ))}
                </TextField>
                <Button
                  variant="contained"
                  startIcon={<AddRounded />}
                  disabled={!selectedProjectId}
                  onClick={() => onEditProjectOverride(selectedProjectId)}
                  sx={{ whiteSpace: "nowrap" }}
                >
                  {translateUi("Thêm")}
                </Button>
              </Stack>
            </Paper>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{translateUi("Đóng")}</Button>
      </DialogActions>
    </Dialog>
  );
}
