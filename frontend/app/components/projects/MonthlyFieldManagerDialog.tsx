import { useEffect, useId, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import RestoreFromTrashRounded from "@mui/icons-material/RestoreFromTrashRounded";
import IconButton from "@mui/material/IconButton";
import type {
  DisplayMode,
  InputMode,
  KkvState,
  ProjectFieldDefinition,
  ProjectMonthlyLayout,
  ProjectMonthlyFieldConfig,
  SemanticType,
} from "../../domain/types";
import {
  monthlyFieldDefinitionsForProject,
  monthlyFieldsForProject,
  monthlyLayoutForProject,
  monthlySummaryMetricSources,
  projectMonthlyFieldConfig,
} from "../../domain/metadata";
import {
  displayModesForField,
  normalizeFieldBehavior,
  semanticTypes,
} from "../../domain/field-behavior";
import { displayModeLabel, semanticTypeLabel } from "../../domain/field-labels";
import { createTechnicalCode } from "../../utils/technical-code";
import { createClientId } from "../../utils/id";
import { ProjectFieldEditor } from "../project-field-config/ProjectFieldEditor";
import { ProjectFieldList } from "../project-field-config/ProjectFieldList";
import { MonthlyLayoutPreview } from "../project-field-config/MonthlyLayoutPreview";
import { useToast } from "../../context/toast-context";
import {
  addMonthlyRow,
  deleteEmptyMonthlyRow,
  moveMonthlyField,
  moveMonthlyRow,
} from "../../domain/monthly-layout";
import { isProjectOwnedField } from "../../domain/field-ownership";
import { dependentFormulaLabels } from "../../domain/field-deletion";
import { translateUi } from "../../i18n/ui-translate";
import { useI18n } from "../../i18n/i18n-context";

type UpdateKkvState = (updater: (state: KkvState) => KkvState) => void;

interface MonthlyFieldManagerDialogProps {
  open: boolean;
  state: KkvState;
  projectId: string;
  initialFieldId?: string;
  updateState: UpdateKkvState;
  onClose: () => void;
  onConfigureFormula: (fieldId: string) => void;
}

export function MonthlyFieldManagerDialog({
  open,
  state,
  projectId,
  initialFieldId,
  updateState,
  onClose,
  onConfigureFormula,
}: MonthlyFieldManagerDialogProps) {
  useI18n();
  const titleId = useId();
  const { showToast } = useToast();
  const fields = monthlyFieldDefinitionsForProject(state, projectId);
  const [selectedFieldId, setSelectedFieldId] = useState(initialFieldId ?? "");
  const [activeTab, setActiveTab] = useState(0);
  const [creating, setCreating] = useState(false);
  const [deleteFieldId, setDeleteFieldId] = useState("");
  const deletedFields = state.fieldDefinitions
    .filter(
      (field) =>
        field.scope === "monthly" && field.deletedAt && isProjectOwnedField(field, projectId),
    )
    .sort((first, second) => first.sortOrder - second.sortOrder);
  const deleteField = state.fieldDefinitions.find((field) => field.id === deleteFieldId);
  const deleteDependencies = useMemo(
    () => (deleteFieldId ? dependentFormulaLabels(state, deleteFieldId, projectId) : []),
    [deleteFieldId, projectId, state],
  );

  useEffect(() => {
    if (!open) return;
    setSelectedFieldId(initialFieldId || fields[0]?.id || "");
    setActiveTab(0);
  }, [initialFieldId, open, projectId]);

  const selectedField = fields.find((field) => field.id === selectedFieldId) ?? fields[0];

  const canActivateMapping = (next: KkvState, field: ProjectFieldDefinition) => {
    const sources = monthlySummaryMetricSources(next, projectId);
    const source = sources.find((item) => item.field.id === field.id);
    if (!source) return true;
    const metric = next.monthlySummaryMetrics.find((item) => item.id === source.metricId);
    const conflict = sources.find(
      (item) => item.metricId === source.metricId && item.field.id !== field.id,
    );
    if (conflict) {
      showToast(
        translateUi("Chỉ tiêu “") +
          (metric?.label ?? source.metricId) +
          translateUi("” đang lấy dữ liệu từ hàng “") +
          conflict.field.label +
          translateUi("”. Hãy đổi ánh xạ hoặc ẩn hàng đó trước."),
        { severity: "warning" },
      );
      return false;
    }
    if (metric && metric.semanticType !== field.semanticType) {
      showToast(translateUi("Hàng này và chỉ tiêu “") + metric.label + translateUi("” phải có cùng kiểu dữ liệu."), {
        severity: "warning",
      });
      return false;
    }
    return true;
  };

  const updateConfig = (
    field: ProjectFieldDefinition,
    patch: Partial<ProjectMonthlyFieldConfig>,
  ) => {
    updateState((current) => {
      const existing = projectMonthlyFieldConfig(current, projectId, field.id);
      const saved = { projectId, fieldId: field.id, ...existing, ...patch };
      const next = {
        ...current,
        projectMonthlyFieldConfigs: [
          ...current.projectMonthlyFieldConfigs.filter(
            (config) => !(config.projectId === projectId && config.fieldId === field.id),
          ),
          saved,
        ],
      };
      const affectsMapping =
        patch.visible === true ||
        Boolean(patch.summaryMetricId) ||
        Boolean(patch.allowedColumnIds?.length);
      return !affectsMapping || canActivateMapping(next, field) ? next : current;
    });
  };

  const updatePrivateDefinition = (
    field: ProjectFieldDefinition,
    patch: Partial<ProjectFieldDefinition>,
  ) => {
    if (!isProjectOwnedField(field, projectId)) return;
    updateState((current) => {
      const clearFormula = patch.inputMode != null && patch.inputMode !== "formula";
      return {
        ...current,
        fieldDefinitions: current.fieldDefinitions.map((candidate) =>
          candidate.id === field.id
            ? normalizeFieldBehavior({
                ...candidate,
                ...patch,
                ownerType: "project",
                ownerId: projectId,
                scope: "monthly",
                formula: clearFormula ? undefined : candidate.formula,
                columnFormulas: clearFormula ? undefined : candidate.columnFormulas,
              })
            : candidate,
        ),
        formulaOverrides: clearFormula
          ? current.formulaOverrides.filter(
              (override) => !(override.projectId === projectId && override.fieldId === field.id),
            )
          : current.formulaOverrides,
      };
    });
  };

  const resetToTemplate = (field: ProjectFieldDefinition) => {
    updateState((current) => {
      const next = {
        ...current,
        projectMonthlyFieldConfigs: current.projectMonthlyFieldConfigs.filter(
          (config) => !(config.projectId === projectId && config.fieldId === field.id),
        ),
        formulaOverrides: current.formulaOverrides.filter(
          (override) => !(override.projectId === projectId && override.fieldId === field.id),
        ),
      };
      return canActivateMapping(next, field) ? next : current;
    });
  };

  const updateLayout = (
    current: KkvState,
    updater: (layout: ProjectMonthlyLayout) => ProjectMonthlyLayout,
  ) => {
    const effective = monthlyLayoutForProject(current, projectId, true);
    const next = updater({
      projectId,
      rows: effective.rows.map((row) => ({ ...row })),
      placements: effective.placements.map((placement) => ({ ...placement })),
    });
    return {
      ...current,
      projectMonthlyLayouts: [
        ...current.projectMonthlyLayouts.filter((layout) => layout.projectId !== projectId),
        next,
      ],
    };
  };

  const moveLayoutField = (fieldId: string, rowId: string, beforeFieldId?: string) =>
    updateState((current) =>
      updateLayout(current, (layout) => moveMonthlyField(layout, fieldId, rowId, beforeFieldId)),
    );

  const moveLayoutRow = (rowId: string, beforeRowId: string) =>
    updateState((current) =>
      updateLayout(current, (layout) => moveMonthlyRow(layout, rowId, beforeRowId)),
    );

  const addLayoutRow = () =>
    updateState((current) =>
      updateLayout(current, (layout) => addMonthlyRow(layout, createClientId("layout-row"))),
    );

  const deleteLayoutRow = (rowId: string) =>
    updateState((current) =>
      updateLayout(current, (layout) => deleteEmptyMonthlyRow(layout, rowId)),
    );

  const resetLayout = () => {
    updateState((current) => ({
      ...current,
      projectMonthlyLayouts: current.projectMonthlyLayouts.filter(
        (layout) => layout.projectId !== projectId,
      ),
    }));
    showToast(translateUi("Đã khôi phục bố cục hàng theo mẫu đang áp dụng."));
  };

  const softDeleteField = () => {
    if (!deleteField || !isProjectOwnedField(deleteField, projectId)) return;
    if (deleteDependencies.length > 0) return;
    updateState((current) => ({
      ...current,
      fieldDefinitions: current.fieldDefinitions.map((field) =>
        field.id === deleteField.id ? { ...field, deletedAt: new Date().toISOString() } : field,
      ),
    }));
    setDeleteFieldId("");
    setSelectedFieldId(fields.find((field) => field.id !== deleteField.id)?.id ?? "");
    showToast(translateUi(`Đã chuyển “${deleteField.label}” vào mục Đã xóa. Dữ liệu vẫn được giữ.`));
  };

  const restoreField = (field: ProjectFieldDefinition) => {
    const restore = (current: KkvState) => ({
      ...current,
      fieldDefinitions: current.fieldDefinitions.map((candidate) =>
        candidate.id === field.id ? { ...candidate, deletedAt: undefined } : candidate,
      ),
    });
    if (!canActivateMapping(restore(state), field)) return;
    updateState(restore);
    setActiveTab(0);
    setSelectedFieldId(field.id);
    showToast(translateUi(`Đã khôi phục “${field.label}”.`));
  };

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        aria-labelledby={titleId}
        fullWidth
        maxWidth="lg"
        scroll="paper"
        slotProps={{
          paper: {
            sx: {
              m: { xs: 1.5, sm: 4 },
              width: { xs: "calc(100% - 24px)", sm: "calc(100% - 64px)" },
              height: "min(820px, 88dvh)",
              maxHeight: "calc(100dvh - 24px)",
            },
          },
        }}
      >
        <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          <Box component="span" id={titleId} sx={{ minWidth: 0, flex: 1 }}>{translateUi("Quản lý hàng dữ liệu 12 tháng")}</Box>
          {activeTab === 0 && (
            <Button
              startIcon={<AddRounded />}
              variant="contained"
              onClick={() => setCreating(true)}
            >{translateUi("Tạo trường riêng")}</Button>
          )}
          <IconButton aria-label={translateUi("Đóng")} onClick={onClose}>
            <CloseRounded />
          </IconButton>
        </DialogTitle>

        <Tabs
          value={activeTab}
          onChange={(_, value: number) => setActiveTab(value)}
          aria-label={translateUi("Nội dung quản lý hàng dữ liệu 12 tháng")}
          variant="scrollable"
          scrollButtons="auto"
          sx={{ px: { xs: 1, sm: 2 }, flexShrink: 0 }}
        >
          <Tab label={translateUi(`Cấu hình hàng (${fields.length})`)} />
          <Tab label={translateUi("Sắp xếp hiển thị")} />
          <Tab label={translateUi(`Đã xóa (${deletedFields.length})`)} />
        </Tabs>

        <DialogContent dividers sx={{ p: 2 }}>
          {activeTab === 0 && (
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", md: "330px minmax(0, 1fr)" },
                gap: 2,
              }}
            >
              <ProjectFieldList
                state={state}
                projectId={projectId}
                fields={fields}
                selectedFieldId={selectedField?.id ?? ""}
                onSelect={setSelectedFieldId}
                onVisibilityChange={(field, visible) => updateConfig(field, { visible })}
              />
              <ProjectFieldEditor
                state={state}
                projectId={projectId}
                field={selectedField}
                onChange={updateConfig}
                onDefinitionChange={updatePrivateDefinition}
                onConfigureFormula={(field) => onConfigureFormula(field.id)}
                onResetToTemplate={resetToTemplate}
                onDelete={(field) => setDeleteFieldId(field.id)}
              />
            </Box>
          )}

          {activeTab === 1 && (
            <Box>
              <MonthlyLayoutPreview
                state={state}
                projectId={projectId}
                onMoveField={moveLayoutField}
                onMoveRow={moveLayoutRow}
                onAddRow={addLayoutRow}
                onDeleteRow={deleteLayoutRow}
                onResetLayout={resetLayout}
              />
            </Box>
          )}

          {activeTab === 2 && (
            <Box>
              <Stack spacing={1.5}>
                <Alert severity="info">{translateUi("Chỉ hàng riêng của dự án mới có thể xóa. Dữ liệu và công thức được giữ cho đến khi hàng được khôi phục.")}</Alert>
                {!deletedFields.length ? (
                  <Alert severity="info">{translateUi("Chưa có hàng dữ liệu riêng nào đã xóa.")}</Alert>
                ) : (
                  deletedFields.map((field) => (
                    <Paper
                      key={field.id}
                      variant="outlined"
                      sx={{ p: 1.5, display: "flex", gap: 1.5, alignItems: "center" }}
                    >
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: 750 }}>
                          {field.label}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">{translateUi("Hàng riêng · Đã xóa mềm")}</Typography>
                      </Box>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<RestoreFromTrashRounded />}
                        onClick={() => restoreField(field)}
                      >{translateUi("Khôi phục")}</Button>
                    </Paper>
                  ))
                )}
              </Stack>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Xong</Button>
        </DialogActions>
      </Dialog>

      {creating && (
        <CreateMonthlyFieldDialog
          state={state}
          projectId={projectId}
          updateState={updateState}
          onClose={() => setCreating(false)}
          onCreated={(field) => {
            setCreating(false);
            setSelectedFieldId(field.id);
          }}
        />
      )}

      <Dialog
        open={Boolean(deleteField)}
        onClose={() => setDeleteFieldId("")}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{translateUi("Xóa hàng dữ liệu riêng?")}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={1.5}>
            <Typography>
              <strong>{deleteField?.label}</strong>
            </Typography>
            <Alert severity="warning">{translateUi("Hàng sẽ được chuyển vào mục Đã xóa. Giá trị, cấu hình và công thức vẫn được giữ để có thể khôi phục.")}</Alert>
            {deleteDependencies.length > 0 && (
              <Alert severity="error">
                <Typography variant="body2" sx={{ fontWeight: 700 }}>{translateUi("Các công thức sau vẫn đang tham chiếu hàng này:")}</Typography>
                <Box component="ul" sx={{ mt: 0.75, mb: 0, pl: 2.25 }}>
                  {deleteDependencies.map((label) => (
                    <li key={label}>
                      <Typography variant="body2">{label}</Typography>
                    </li>
                  ))}
                </Box>
                <Typography variant="body2" sx={{ mt: 0.75 }}>{translateUi("Hãy sửa các công thức này trước khi xóa hàng.")}</Typography>
              </Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteFieldId("")}>{translateUi("Hủy")}</Button>
          <Button
            color="error"
            variant="contained"
            startIcon={<DeleteOutlineRounded />}
            disabled={deleteDependencies.length > 0}
            onClick={softDeleteField}
          >{translateUi("Chuyển vào Đã xóa")}</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

function CreateMonthlyFieldDialog({
  state,
  projectId,
  updateState,
  onClose,
  onCreated,
}: {
  state: KkvState;
  projectId: string;
  updateState: UpdateKkvState;
  onClose: () => void;
  onCreated: (field: ProjectFieldDefinition) => void;
}) {
  useI18n();
  const project = state.projects.find((item) => item.id === projectId);
  const [label, setLabel] = useState("");
  const [semanticType, setSemanticType] = useState<SemanticType>("Number");
  const [displayMode, setDisplayMode] = useState<DisplayMode>("number");
  const [suffix, setSuffix] = useState("");
  const [inputMode, setInputMode] = useState<InputMode>("manual");
  const [summaryMetricId, setSummaryMetricId] = useState("");
  const [error, setError] = useState("");
  const existingCodes = useMemo(
    () => state.fieldDefinitions.map((field) => field.code),
    [state.fieldDefinitions],
  );
  const usedSummaryMetricIds = useMemo(
    () => new Set(monthlySummaryMetricSources(state, projectId).map((source) => source.metricId)),
    [projectId, state],
  );

  const save = () => {
    const normalizedLabel = label.trim();
    if (!normalizedLabel) {
      setError(translateUi("Tên hàng không được để trống."));
      return;
    }
    const visibleFields = monthlyFieldsForProject(state, projectId);
    const sortOrder = Math.max(0, ...visibleFields.map((field) => field.sortOrder)) + 10;
    const rowIndex = Math.max(0, ...visibleFields.map((field) => field.rowIndex)) + 1;
    const code = createTechnicalCode(
      `${project?.name ?? "project"} ${normalizedLabel}`,
      existingCodes,
    );
    const field = normalizeFieldBehavior({
      id: createClientId("monthly-field"),
      code,
      label: normalizedLabel,
      scope: "monthly",
      ownerType: "project",
      ownerId: projectId,
      columnType: "standalone",
      semanticType,
      displayMode,
      inputMode,
      suffix: suffix.trim() || undefined,
      rowIndex,
      sortOrder,
      errorPolicy: { useDefaultValue: false, defaultValue: 0 },
    });
    const config: ProjectMonthlyFieldConfig = {
      projectId,
      fieldId: field.id,
      visible: true,
      allowedColumnIds: state.monthlyColumns.map((column) => column.id),
      summaryMetricId: summaryMetricId || null,
    };
    const rowId = createClientId("layout-row");
    updateState((current) => {
      const effectiveLayout = monthlyLayoutForProject(current, projectId, true);
      const layout: ProjectMonthlyLayout = {
        ...addMonthlyRow(effectiveLayout, rowId),
        placements: [...effectiveLayout.placements, { fieldId: field.id, rowId, sortOrder: 10 }],
      };
      return {
        ...current,
        fieldDefinitions: [...current.fieldDefinitions, field],
        projectMonthlyFieldConfigs: [...current.projectMonthlyFieldConfigs, config],
        projectMonthlyLayouts: [
          ...current.projectMonthlyLayouts.filter((item) => item.projectId !== projectId),
          layout,
        ],
      };
    });
    onCreated(field);
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{translateUi("Tạo trường dữ liệu riêng cho dự án")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="warning">{error}</Alert>}
          <TextField
            autoFocus
            label={translateUi("Tên hàng")}
            value={label}
            onChange={(event) => setLabel(event.target.value)}
          />
          <TextField
            select
            label={translateUi("Kiểu dữ liệu")}
            value={semanticType}
            onChange={(event) => {
              const nextType = event.target.value as SemanticType;
              setSemanticType(nextType);
              setSummaryMetricId("");
              setDisplayMode(displayModesForField(nextType, "monthly")[0]);
            }}
          >
            {semanticTypes.map((type) => (
              <MenuItem key={type} value={type}>
                {semanticTypeLabel(type)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label={translateUi("Định dạng hiển thị")}
            value={displayMode}
            onChange={(event) => setDisplayMode(event.target.value as DisplayMode)}
          >
            {displayModesForField(semanticType, "monthly").map((mode) => (
              <MenuItem key={mode} value={mode}>
                {displayModeLabel(mode)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label={translateUi("Hậu tố")}
            value={suffix}
            onChange={(event) => setSuffix(event.target.value)}
            placeholder={translateUi("Ví dụ: %, USD, pcs, giờ")}
          />
          <TextField
            select
            label={translateUi("Cách nhập dữ liệu")}
            value={inputMode}
            onChange={(event) => setInputMode(event.target.value as InputMode)}
          >
            <MenuItem value="manual">{translateUi("Nhập trực tiếp theo tháng")}</MenuItem>
            <MenuItem value="formula">{translateUi("Tính bằng công thức")}</MenuItem>
          </TextField>
          <TextField
            select
            label={translateUi("Chỉ tiêu trên bảng tổng hợp")}
            value={summaryMetricId}
            onChange={(event) => setSummaryMetricId(event.target.value)}
            helperText={translateUi("Có thể để trống nếu hàng này chỉ dùng riêng trong dự án.")}
          >
            <MenuItem value="">{translateUi("Không đưa lên bảng tổng hợp")}</MenuItem>
            {[...state.monthlySummaryMetrics]
              .filter((metric) => metric.enabled && metric.semanticType === semanticType)
              .sort((first, second) => first.sortOrder - second.sortOrder)
              .map((metric) => (
                <MenuItem
                  key={metric.id}
                  value={metric.id}
                  disabled={usedSummaryMetricIds.has(metric.id)}
                >
                  {metric.label}
                  {usedSummaryMetricIds.has(metric.id) ? translateUi(" · Đã được sử dụng") : ""}
                </MenuItem>
              ))}
          </TextField>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{translateUi("Hủy")}</Button>
        <Button variant="contained" onClick={save}>{translateUi("Tạo trường")}</Button>
      </DialogActions>
    </Dialog>
  );
}
