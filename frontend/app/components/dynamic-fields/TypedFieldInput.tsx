import { InputAdornment, MenuItem, TextField, type SxProps, type Theme } from "@mui/material";
import type { ProjectFieldDefinition } from "../../domain/types";
import {
  editorValue,
  numericDisplayPrecision,
  parseEditorValue,
} from "../../domain/field-behavior";
import { BufferedTextField } from "../BufferedTextField";
import { translateUi } from "../../i18n/ui-translate";
import { useI18n } from "../../i18n/i18n-context";

const inputFormatters = new Map<number, Intl.NumberFormat>();

function formatNumberInput(value: string, precision: number): string {
  const number = Number(value);
  if (value.trim() === "" || !Number.isFinite(number)) return value;
  const normalized = Object.is(number, -0) || number === 0 ? 0 : number;
  let formatter = inputFormatters.get(precision);
  if (!formatter) {
    // input type="number" dùng dấu chấm và không nhận dấu phân nhóm hàng nghìn.
    formatter = new Intl.NumberFormat("en-US", {
      useGrouping: false,
      maximumFractionDigits: precision,
    });
    inputFormatters.set(precision, formatter);
  }
  return formatter.format(normalized);
}

interface TypedFieldInputProps {
  field: ProjectFieldDefinition;
  value: unknown;
  onCommit: (value: unknown) => void;
  label?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  size?: "small" | "medium";
  fullWidth?: boolean;
  sx?: SxProps<Theme>;
  ariaLabel?: string;
  min?: number;
  max?: number;
  step?: number | "any";
  startText?: string;
  endText?: string;
}

export function TypedFieldInput({
  field,
  value,
  onCommit,
  label,
  disabled,
  autoFocus,
  size = "small",
  fullWidth,
  sx,
  ariaLabel,
  min,
  max,
  step = "any",
  startText,
  endText,
}: TypedFieldInputProps) {
  useI18n();
  if (field.semanticType === "Boolean") {
    const selectValue = value === true ? "true" : value === false ? "false" : "";
    return (
      <TextField
        select
        label={label}
        value={selectValue}
        disabled={disabled}
        autoFocus={autoFocus}
        size={size}
        fullWidth={fullWidth}
        sx={sx}
        slotProps={{ htmlInput: { "aria-label": ariaLabel } }}
        onChange={(event) => onCommit(parseEditorValue(event.target.value, field))}
      >
        <MenuItem value="">{translateUi("Chưa chọn")}</MenuItem>
        <MenuItem value="true">{translateUi("Có")}</MenuItem>
        <MenuItem value="false">{translateUi("Không")}</MenuItem>
      </TextField>
    );
  }

  const numeric = field.semanticType === "Number";
  const clampNumeric = (parsed: unknown) => {
    if (!numeric || typeof parsed !== "number" || !Number.isFinite(parsed)) return parsed;
    let next = parsed;
    if (min != null && next < min) next = min;
    if (max != null && next > max) next = max;
    return Object.is(next, -0) || next === 0 ? 0 : next;
  };
  return (
    <BufferedTextField
      label={label}
      type={numeric ? "number" : field.semanticType === "Date" ? "date" : "text"}
      value={editorValue(value, field)}
      formatDisplay={
        numeric ? (raw) => formatNumberInput(raw, numericDisplayPrecision(field)) : undefined
      }
      normalizeOnBlur={
        numeric && (min != null || max != null)
          ? (raw) => {
              const trimmed = raw.trim();
              if (!trimmed) return "";
              const parsed = Number(trimmed);
              if (!Number.isFinite(parsed)) return raw;
              const clamped = clampNumeric(parsed);
              return String(clamped);
            }
          : undefined
      }
      disabled={disabled}
      autoFocus={autoFocus}
      size={size}
      fullWidth={fullWidth}
      sx={sx}
      slotProps={{
        inputLabel: field.semanticType === "Date" ? { shrink: true } : undefined,
        input:
          startText || endText
            ? {
                ...(startText
                  ? {
                      startAdornment: (
                        <InputAdornment position="start">{startText}</InputAdornment>
                      ),
                    }
                  : {}),
                ...(endText
                  ? {
                      endAdornment: <InputAdornment position="end">{endText}</InputAdornment>,
                    }
                  : {}),
              }
            : undefined,
        htmlInput: {
          "aria-label": ariaLabel,
          ...(numeric ? { min, max, step } : {}),
        },
      }}
      onCommit={(raw) => onCommit(clampNumeric(parseEditorValue(raw, field)))}
    />
  );
}
