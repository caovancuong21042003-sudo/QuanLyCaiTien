import { useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
} from "@mui/material";
import type { KkvState, ProjectFieldDefinition } from "../../domain/types";
import { summaryMetricAsField } from "../../domain/metadata";
import type { FormulaAst, PeriodSelector } from "../../formula/ast";
import { astToTokens, periodLabel, type DisplayToken } from "../../formula/ast-utils";
import { translateUi } from "../../i18n/ui-translate";
import { useI18n } from "../../i18n/i18n-context";

export type ReferenceAst = Extract<
  FormulaAst,
  { kind: "fieldReference" | "metricReference" | "summaryReference" }
>;

export interface ReferenceEditorContext {
  state: KkvState;
  fields: ProjectFieldDefinition[];
  columnId: string;
  projectId?: string;
  validate?: (reference: ReferenceAst) => string | undefined;
}

export function FormulaReferenceDialog({
  reference,
  context,
  onCancel,
  onSave,
}: {
  reference: ReferenceAst;
  context: ReferenceEditorContext;
  onCancel: () => void;
  onSave: (token: DisplayToken) => void;
}) {
  useI18n();
  const originalFieldId =
    reference.kind === "fieldReference" ? reference.fieldId : reference.metricId;
  const [fieldId, setFieldId] = useState(originalFieldId);
  const [columnId, setColumnId] = useState(reference.columnId ?? "");
  const initialPeriod = reference.period;
  const [periodKind, setPeriodKind] = useState<PeriodSelector["kind"]>(
    initialPeriod?.kind ?? "current",
  );
  const [month, setMonth] = useState(initialPeriod?.kind === "specific" ? initialPeriod.month : 1);
  const [offset, setOffset] = useState(
    initialPeriod?.kind === "offset" ? initialPeriod.amount : -1,
  );
  const [from, setFrom] = useState(initialPeriod?.kind === "range" ? initialPeriod.from : 1);
  const [to, setTo] = useState(initialPeriod?.kind === "range" ? initialPeriod.to : 12);
  const [months, setMonths] = useState(
    initialPeriod?.kind === "selected"
      ? initialPeriod.months
      : context.state.periods.map((item) => item.month),
  );
  const [error, setError] = useState("");
  const fields = [...context.fields];
  if (!fields.some((field) => field.id === originalFieldId)) {
    const metric =
      reference.kind === "fieldReference"
        ? undefined
        : context.state.monthlySummaryMetrics.find((item) => item.id === originalFieldId);
    const original = metric
      ? summaryMetricAsField(metric)
      : context.state.fieldDefinitions.find((field) => field.id === originalFieldId);
    if (original) fields.push(original);
  }
  const field = fields.find((item) => item.id === fieldId);
  const hasColumn = reference.kind !== "fieldReference" || field?.scope === "monthly";
  const hasPeriod =
    reference.kind === "summaryReference"
      ? reference.summaryKind === "row"
      : field?.scope !== "project";
  const save = () => {
    if (!field) return setError(translateUi("Chọn trường dữ liệu."));
    if (hasPeriod && periodKind === "selected" && !months.length)
      return setError(translateUi("Chọn ít nhất một tháng."));
    if (hasPeriod && periodKind === "range" && from > to)
      return setError(translateUi("Tháng bắt đầu phải đứng trước hoặc trùng tháng kết thúc."));
    if (
      hasPeriod &&
      periodKind === "offset" &&
      (!Number.isInteger(offset) || Math.abs(offset) > 12)
    )
      return setError(translateUi("Độ lệch phải là số nguyên từ -12 đến 12."));
    const period: PeriodSelector | undefined = !hasPeriod
      ? undefined
      : periodKind === "selected"
        ? { kind: periodKind, months }
        : periodKind === "specific"
          ? { kind: periodKind, month }
          : periodKind === "offset"
            ? { kind: periodKind, amount: offset }
            : periodKind === "range"
              ? { kind: periodKind, from, to }
              : periodKind === "current" && !initialPeriod
                ? undefined
                : { kind: periodKind };
    const column = hasColumn ? columnId || undefined : undefined;
    const next: ReferenceAst =
      reference.kind === "fieldReference"
        ? { ...reference, fieldId, columnId: column, period }
        : reference.kind === "metricReference"
          ? { ...reference, metricId: fieldId, columnId: column, period }
          : { ...reference, metricId: fieldId, columnId: column ?? context.columnId, period };
    const message = context.validate?.(next);
    if (message) return setError(message);
    const token = astToTokens(next, context.state, context.projectId, context.columnId)[0];
    const label =
      next.kind !== "fieldReference"
        ? token.label
        : field.scope === "project"
          ? "[" + field.label + "]"
          : "[" +
            [
              field.label,
              hasColumn
                ? context.state.monthlyColumns.find(
                    (item) => item.id === (column ?? context.columnId),
                  )?.label
                : undefined,
              periodLabel(period),
            ]
              .filter(Boolean)
              .join(" · ") +
            "]";
    onSave({ ...token, label });
  };
  const monthPicker = (label: string, value: number, setter: (value: number) => void) => (
    <TextField
      select
      label={label}
      value={value}
      onChange={(event) => setter(Number(event.target.value))}
      fullWidth
    >
      {context.state.periods.map((item) => (
        <MenuItem key={item.month} value={item.month}>
          {item.label}
        </MenuItem>
      ))}
    </TextField>
  );
  return (
    <Dialog open onClose={onCancel} fullWidth maxWidth="xs">
      <DialogTitle>{translateUi("Sửa tham chiếu")}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {error && <Alert severity="warning">{error}</Alert>}
          <TextField
            select
            label={translateUi("Trường dữ liệu")}
            value={fieldId}
            onChange={(event) => setFieldId(event.target.value)}
          >
            {!field && (
              <MenuItem value={fieldId} disabled>{translateUi("Trường hiện tại không khả dụng")}</MenuItem>
            )}
            {fields.map((item) => (
              <MenuItem key={item.id} value={item.id}>
                {item.label}
                {item.suffix ? " · " + item.suffix : ""}
              </MenuItem>
            ))}
          </TextField>
          {hasColumn && (
            <TextField
              select
              label={translateUi("Cột tham chiếu")}
              value={columnId || context.columnId}
              onChange={(event) =>
                setColumnId(
                  event.target.value === context.columnId && reference.kind !== "summaryReference"
                    ? ""
                    : event.target.value,
                )
              }
            >
              {context.state.monthlyColumns.map((item) => (
                <MenuItem key={item.id} value={item.id}>
                  {item.label}
                </MenuItem>
              ))}
            </TextField>
          )}
          {hasPeriod && (
            <TextField
              select
              label={translateUi("Thời điểm")}
              value={periodKind}
              onChange={(event) => setPeriodKind(event.target.value as PeriodSelector["kind"])}
            >
              {(["current", "previous", "next", "ytd", "even", "odd"] as const).map((kind) => (
                <MenuItem key={kind} value={kind}>
                  {periodLabel({ kind })}
                </MenuItem>
              ))}
              <MenuItem value="specific">{translateUi("Tháng cố định")}</MenuItem>
              <MenuItem value="range">{translateUi("Khoảng tháng")}</MenuItem>
              <MenuItem value="selected">{translateUi("Các tháng được chọn")}</MenuItem>
              <MenuItem value="offset">{translateUi("Lệch số tháng")}</MenuItem>
            </TextField>
          )}
          {hasPeriod && periodKind === "specific" && monthPicker(translateUi("Tháng"), month, setMonth)}
          {hasPeriod && periodKind === "range" && (
            <Stack direction="row" spacing={1}>
              {monthPicker(translateUi("Từ"), from, setFrom)}
              {monthPicker(translateUi("Đến"), to, setTo)}
            </Stack>
          )}
          {hasPeriod && periodKind === "selected" && (
            <TextField
              select
              label={translateUi("Tháng được chọn")}
              value={months}
              slotProps={{ select: { multiple: true } }}
              onChange={(event) =>
                setMonths(
                  Array.isArray(event.target.value)
                    ? event.target.value.map(Number).sort((a, b) => a - b)
                    : [],
                )
              }
            >
              {context.state.periods.map((item) => (
                <MenuItem key={item.month} value={item.month}>
                  {item.label}
                </MenuItem>
              ))}
            </TextField>
          )}
          {hasPeriod && periodKind === "offset" && (
            <TextField
              type="number"
              label={translateUi("Số tháng lệch")}
              value={offset}
              onChange={(event) => setOffset(Number(event.target.value))}
            />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel}>{translateUi("Hủy")}</Button>
        <Button variant="contained" onClick={save}>{translateUi("Cập nhật tham chiếu")}</Button>
      </DialogActions>
    </Dialog>
  );
}
