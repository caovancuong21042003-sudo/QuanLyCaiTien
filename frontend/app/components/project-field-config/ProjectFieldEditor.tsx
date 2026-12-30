import {
  Alert,
  Box,
  Button,
  Chip,
  FormControlLabel,
  MenuItem,
  Paper,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded";
import type {
  DisplayMode,
  InputMode,
  KkvState,
  ProjectFieldDefinition,
  ProjectMonthlyFieldConfig,
} from "../../domain/types";
import {
  effectiveMonthlyField,
  effectiveMonthlySummaryMetricId,
  monthlyFieldHasFormula,
  monthlyFieldColumns,
  monthlySummaryMetricSources,
  projectMonthlyFieldConfig,
  monthlyFieldVisible,
  projectTemplateForProject,
} from "../../domain/metadata";
import { displayModesForField } from "../../domain/field-behavior";
import { displayModeLabel } from "../../domain/field-labels";
import { BufferedTextField } from "../BufferedTextField";
import { sourceLabel } from "./project-field-presets";
import { isProjectOwnedField } from "../../domain/field-ownership";
import { translateUi } from "../../i18n/ui-translate";
import { useI18n } from "../../i18n/i18n-context";

interface ProjectFieldEditorProps {
  state: KkvState;
  projectId: string;
  field?: ProjectFieldDefinition;
  onChange: (field: ProjectFieldDefinition, patch: Partial<ProjectMonthlyFieldConfig>) => void;
  onDefinitionChange: (
    field: ProjectFieldDefinition,
    patch: Partial<ProjectFieldDefinition>,
  ) => void;
  onConfigureFormula?: (field: ProjectFieldDefinition) => void;
  onResetToTemplate?: (field: ProjectFieldDefinition) => void;
  onDelete?: (field: ProjectFieldDefinition) => void;
}

export function ProjectFieldEditor({
  state,
  projectId,
  field,
  onChange,
  onDefinitionChange,
  onConfigureFormula,
  onResetToTemplate,
  onDelete,
}: ProjectFieldEditorProps) {
  useI18n();
  if (!field) {
    return <Alert severity="info">{translateUi("Chọn một trường ở danh sách bên trái để cấu hình.")}</Alert>;
  }

  const config = projectMonthlyFieldConfig(state, projectId, field.id);
  const templateItem = projectTemplateForProject(state, projectId)?.fields.find(
    (item) => item.fieldId === field.id,
  );
  const inheritedLabel = templateItem?.displayLabel?.trim() || field.label;
  const inheritedSuffix = templateItem?.displaySuffix?.trim() || field.suffix;
  const isPrivate = isProjectOwnedField(field, projectId);
  const effectiveField = effectiveMonthlyField(state, projectId, field);
  const visible = monthlyFieldVisible(state, projectId, field.id);
  const allowedColumns = monthlyFieldColumns(state, projectId, field.id);
  const allowedColumnIds = allowedColumns.map((column) => column.id);
  const hasConfiguredFormula = monthlyFieldHasFormula(state, projectId, field.id);
  const summaryMetricId = effectiveMonthlySummaryMetricId(state, projectId, field.id) ?? "";
  const usedMetricIds = new Set(
    monthlySummaryMetricSources(state, projectId)
      .filter((candidate) => candidate.field.id !== field.id)
      .map((candidate) => candidate.metricId),
  );

  const toggleColumn = (columnId: string, enabled: boolean) => {
    const nextIds = enabled
      ? [...new Set([...allowedColumnIds, columnId])]
      : allowedColumnIds.filter((id) => id !== columnId);

    onChange(field, { allowedColumnIds: nextIds });
  };

  return (
    <Stack spacing={2}>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        sx={{ justifyContent: "space-between", gap: 1, alignItems: { sm: "center" } }}
      >
        <Box>
          <Typography variant="overline" color="primary">{translateUi("Trường đang cấu hình")}</Typography>
          <Typography variant="h6">{effectiveField.label}</Typography>
          <Chip
            size="small"
            sx={{ mt: 0.75 }}
            color={
              isProjectOwnedField(field, projectId) ? "secondary" : config ? "warning" : "default"
            }
            label={
              isProjectOwnedField(field, projectId)
                ? translateUi("Chỉ tiêu riêng")
                : config
                  ? translateUi("Đã tùy chỉnh so với mẫu")
                  : translateUi("Theo mẫu")
            }
          />
        </Box>

        <FormControlLabel
          control={
            <Switch
              checked={visible}
              onChange={(event) => onChange(field, { visible: event.target.checked })}
            />
          }
          label={visible ? translateUi("Đang hiển thị") : translateUi("Đang ẩn")}
        />
      </Stack>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "minmax(0, 2fr) minmax(140px, 1fr)" },
          gap: 1.5,
        }}
      >
        <BufferedTextField
          label={translateUi("Tên người dùng nhìn thấy")}
          value={config?.displayLabel ?? ""}
          placeholder={inheritedLabel}
          slotProps={{ inputLabel: { shrink: true } }}
          helperText={translateUi("Chỉ đổi tên trong dự án này, không làm hỏng công thức.")}
          disabled={!visible}
          onCommit={(value) => onChange(field, { displayLabel: value.trim() || undefined })}
        />

        <BufferedTextField
          label={translateUi("Hậu tố hiển thị")}
          value={config?.displaySuffix ?? ""}
          placeholder={inheritedSuffix ?? translateUi("Không có")}
          slotProps={{ inputLabel: { shrink: true } }}
          disabled={!visible}
          onCommit={(value) => onChange(field, { displaySuffix: value.trim() || undefined })}
        />
      </Box>

      {isPrivate && (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" },
            gap: 1.5,
          }}
        >
          <TextField
            select
            size="small"
            label={translateUi("Định dạng hiển thị")}
            value={field.displayMode}
            disabled={!visible}
            onChange={(event) =>
              onDefinitionChange(field, { displayMode: event.target.value as DisplayMode })
            }
          >
            {displayModesForField(field.semanticType, "monthly").map((mode) => (
              <MenuItem key={mode} value={mode}>
                {displayModeLabel(mode)}
              </MenuItem>
            ))}
          </TextField>

          <TextField
            size="small"
            type="number"
            label={translateUi("Số chữ số thập phân")}
            value={field.displayPrecision ?? 2}
            disabled={!visible || field.semanticType !== "Number"}
            slotProps={{ htmlInput: { min: 0, max: 8, step: 1 } }}
            onChange={(event) =>
              onDefinitionChange(field, {
                displayPrecision: Math.min(8, Math.max(0, Math.trunc(Number(event.target.value) || 0))),
              })
            }
          />

          <TextField
            select
            size="small"
            label={translateUi("Cách tạo dữ liệu")}
            value={field.inputMode === "fixed" ? "manual" : field.inputMode}
            disabled={!visible}
            onChange={(event) =>
              onDefinitionChange(field, { inputMode: event.target.value as InputMode })
            }
          >
            <MenuItem value="manual">{translateUi("Nhập trực tiếp")}</MenuItem>
            <MenuItem value="formula" disabled={field.semanticType !== "Number"}>{translateUi("Tính bằng công thức")}</MenuItem>
          </TextField>
        </Box>
      )}

      <TextField
        select
        label={translateUi("Chỉ tiêu trên bảng tổng hợp")}
        value={summaryMetricId}
        disabled={!visible}
        helperText={translateUi("Chọn chỉ tiêu chung mà hàng này đóng góp vào. Không ánh xạ thì hàng chỉ dùng trong dự án.")}
        onChange={(event) => onChange(field, { summaryMetricId: event.target.value || null })}
      >
        <MenuItem value="">{translateUi("Không đưa lên bảng tổng hợp")}</MenuItem>
        {[...state.monthlySummaryMetrics]
          .filter(
            (metric) =>
              (metric.enabled && metric.semanticType === field.semanticType) ||
              metric.id === summaryMetricId,
          )
          .sort((first, second) => first.sortOrder - second.sortOrder)
          .map((metric) => (
            <MenuItem key={metric.id} value={metric.id} disabled={usedMetricIds.has(metric.id)}>
              {metric.label}
              {!metric.enabled ? translateUi(" · Ngừng chọn mới") : ""}
              {usedMetricIds.has(metric.id) ? translateUi(" · Đã được một hàng khác sử dụng") : ""}
            </MenuItem>
          ))}
      </TextField>

      <Box>
        <Typography variant="subtitle2" gutterBottom>{translateUi("Dùng ở cột nào?")}</Typography>
        <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 1 }}>
          {state.monthlyColumns.map((column) => {
            const checked = allowedColumnIds.includes(column.id);

            return (
              <Paper
                key={column.id}
                variant="outlined"
                sx={{
                  px: 1.5,
                  py: 0.75,
                  flex: 1,
                  bgcolor: checked ? "primary.50" : "background.paper",
                }}
              >
                <FormControlLabel
                  sx={{ width: "100%", m: 0 }}
                  control={
                    <Switch
                      checked={checked}
                      disabled={!visible}
                      onChange={(event) => toggleColumn(column.id, event.target.checked)}
                    />
                  }
                  label={column.label}
                />
              </Paper>
            );
          })}
        </Stack>
        {visible && allowedColumns.length === 0 && (
          <Alert severity="warning" sx={{ mt: 1 }}>{translateUi("Trường đang hiển thị nhưng chưa được bật cho Kế hoạch hoặc Thực tế.")}</Alert>
        )}
      </Box>

      <TextField
        label={translateUi("Cách tạo dữ liệu")}
        value={hasConfiguredFormula ? translateUi("Tính bằng công thức") : sourceLabel(field)}
        helperText={
          hasConfiguredFormula
            ? translateUi("Công thức được quản lý trong Trình tạo công thức.")
            : translateUi("Người dùng nhập trực tiếp trong chi tiết dự án.")
        }
        slotProps={{ input: { readOnly: true } }}
      />

      {onConfigureFormula ? (
        <Button
          variant="outlined"
          startIcon={<OpenInNewRounded />}
          onClick={() => onConfigureFormula(field)}
          sx={{ alignSelf: "flex-start" }}
        >{translateUi("Cấu hình công thức cho hàng này")}</Button>
      ) : field.inputMode === "formula" ? (
        <Button
          href="/formulas"
          variant="outlined"
          startIcon={<OpenInNewRounded />}
          sx={{ alignSelf: "flex-start" }}
        >{translateUi("Mở Trình tạo công thức")}</Button>
      ) : null}

      {!isProjectOwnedField(field, projectId) && config && onResetToTemplate && (
        <Button
          color="inherit"
          variant="outlined"
          onClick={() => onResetToTemplate(field)}
          sx={{ alignSelf: "flex-start" }}
        >{translateUi("Khôi phục theo mẫu")}</Button>
      )}

      {isProjectOwnedField(field, projectId) && onDelete && (
        <Button
          color="error"
          variant="outlined"
          startIcon={<DeleteOutlineRounded />}
          onClick={() => onDelete(field)}
          sx={{ alignSelf: "flex-start" }}
        >{translateUi("Xóa hàng riêng")}</Button>
      )}
    </Stack>
  );
}
