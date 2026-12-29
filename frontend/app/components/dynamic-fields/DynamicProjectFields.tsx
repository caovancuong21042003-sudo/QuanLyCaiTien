import { Box, Button, Grid, Stack, TextField, Typography } from "@mui/material";
import type { ReactNode } from "react";
import FunctionsRounded from "@mui/icons-material/FunctionsRounded";
import type { NumericValue, ProjectFieldDefinition } from "../../domain/types";
import { useFormulaHoverCard } from "../formula-hover/useFormulaHoverCard";
import { RichTextEditor } from "../rich-text/RichTextEditor";
import { BufferedTextField } from "../BufferedTextField";
import { FieldValueDisplay } from "./FieldValueDisplay";
import { TypedFieldInput } from "./TypedFieldInput";
import { formatFieldValue } from "../../domain/metadata";
import { translateUi } from "../../i18n/ui-translate";
import { useI18n } from "../../i18n/i18n-context";

const emptyRichTextDocument: Record<string, unknown> = {
  type: "doc",
  content: [{ type: "paragraph" }],
};
const isRichTextDocument = (value: unknown): value is Record<string, unknown> =>
  Boolean(
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    (value as Record<string, unknown>).type === "doc",
  );

export function DynamicProjectFields({
  fields,
  values,
  valueNotes,
  formulaExpressions,
  onChange,
  onNotesChange,
  onConfigureFormula,
  attachmentAction,
}: {
  fields: ProjectFieldDefinition[];
  values: Record<string, unknown>;
  valueNotes?: Record<string, Pick<NumericValue, "leftNote" | "rightNote">>;
  formulaExpressions?: Record<string, string | undefined>;
  onChange: (code: string, value: unknown) => void;
  onConfigureFormula?: (fieldId: string) => void;
  attachmentAction?: (fieldId: string, label: string) => ReactNode;
  onNotesChange?: (
    code: string,
    patch: Pick<NumericValue, "leftNote"> | Pick<NumericValue, "rightNote">,
  ) => void;
}) {
  useI18n();
  const { formulaHoverProps, formulaHoverCard } = useFormulaHoverCard();
  return (
    <Grid container spacing={2}>
      {fields.map((field) => {
        const value = values[field.id] ?? field.fixedValue ?? null;
        const expression = formulaExpressions?.[field.id];
        const readOnly = field.inputMode !== "manual" || Boolean(expression);
        const numeric = field.semanticType === "Number";
        const notes = valueNotes?.[field.id];
        const heading = (
          <Stack
            direction="row"
            sx={{ alignItems: "center", justifyContent: "space-between", gap: 1, mb: 1 }}
          >
            <Typography variant="subtitle2">{field.label}</Typography>
            <Stack direction="row" sx={{ alignItems: "center", flexShrink: 0 }}>
              {attachmentAction?.(field.id, field.label)}
              {onConfigureFormula && (
                <Button
                  size="small"
                  startIcon={<FunctionsRounded />}
                  aria-label={translateUi(`Cấu hình công thức: ${field.label}`)}
                  onClick={() => onConfigureFormula(field.id)}
                >{translateUi("Công thức")}</Button>
              )}
            </Stack>
          </Stack>
        );
        if (field.displayMode === "richText")
          return (
            <Grid key={field.id} size={{ xs: 12 }}>
              <Box
                {...formulaHoverProps(expression)}
                sx={expression ? { cursor: "help" } : undefined}
              >
                {heading}
                <RichTextEditor
                  value={isRichTextDocument(value) ? value : emptyRichTextDocument}
                  readOnly={readOnly}
                  onChange={(nextValue) => onChange(field.id, nextValue)}
                />
                {readOnly && (
                  <Typography variant="caption" color="text.secondary">
                    {expression ? translateUi("Tự tính theo công thức") : translateUi("Chỉ đọc")}
                  </Typography>
                )}
              </Box>
            </Grid>
          );
        if (readOnly && numeric)
          return (
            <Grid key={field.id} size={{ xs: 12, md: 6 }}>
              <Box
                {...formulaHoverProps(expression)}
                sx={expression ? { cursor: "help" } : undefined}
              >
                {heading}
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                  <BufferedTextField
                    size="small"
                    label={translateUi("Tiền tố / chú thích trái")}
                    value={notes?.leftNote ?? field.prefix ?? ""}
                    onCommit={(raw) => onNotesChange?.(field.id, { leftNote: raw })}
                    sx={{ flex: 1 }}
                  />
                  <TextField
                    size="small"
                    label={
                      expression || field.inputMode === "formula"
                        ? translateUi("Giá trị tự tính")
                        : translateUi("Giá trị cố định")
                    }
                    value={formatFieldValue(value, field, { leftNote: "", rightNote: "" })}
                    slotProps={{ input: { readOnly: true } }}
                    sx={{ flex: 1 }}
                  />
                  <BufferedTextField
                    size="small"
                    label={translateUi("Hậu tố")}
                    value={notes?.rightNote ?? field.suffix ?? ""}
                    onCommit={(raw) => onNotesChange?.(field.id, { rightNote: raw })}
                    sx={{ flex: 1 }}
                  />
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  {expression || field.inputMode === "formula"
                    ? translateUi("Giá trị do công thức tính; tiền tố và hậu tố vẫn sửa riêng theo dự án")
                    : translateUi("Giá trị cố định; cách hiển thị vẫn sửa riêng theo dự án")}
                </Typography>
              </Box>
            </Grid>
          );
        if (readOnly)
          return (
            <Grid key={field.id} size={{ xs: 12, md: 6 }}>
              <Box
                {...formulaHoverProps(expression)}
                sx={expression ? { cursor: "help" } : undefined}
              >
                {heading}
                <FieldValueDisplay field={field} value={value} strong />
                <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                  {expression || field.inputMode === "formula"
                    ? translateUi("Tự tính theo công thức")
                    : translateUi("Giá trị cố định")}
                </Typography>
              </Box>
            </Grid>
          );
        if (numeric)
          return (
            <Grid key={field.id} size={{ xs: 12, md: 6 }}>
              <Box
                {...formulaHoverProps(expression)}
                sx={expression ? { cursor: "help" } : undefined}
              >
                {heading}
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                  <BufferedTextField
                    size="small"
                    label={translateUi("Tiền tố / chú thích trái")}
                    value={notes?.leftNote ?? field.prefix ?? ""}
                    onCommit={(raw) => onNotesChange?.(field.id, { leftNote: raw })}
                    sx={{ flex: 1 }}
                  />
                  <TypedFieldInput
                    field={field}
                    label={translateUi("Giá trị")}
                    value={value}
                    onCommit={(nextValue) => onChange(field.id, nextValue)}
                    sx={{ flex: 1 }}
                  />
                  <BufferedTextField
                    size="small"
                    label={translateUi("Hậu tố")}
                    value={notes?.rightNote ?? field.suffix ?? ""}
                    onCommit={(raw) => onNotesChange?.(field.id, { rightNote: raw })}
                    sx={{ flex: 1 }}
                  />
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  {expression || field.inputMode === "formula"
                    ? translateUi("Giá trị tự tính; tiền tố và hậu tố vẫn sửa riêng theo dự án")
                    : field.inputMode === "fixed"
                      ? translateUi("Giá trị cố định; cách hiển thị có thể sửa theo dự án")
                      : translateUi("Tiền tố và hậu tố chỉ áp dụng cho dự án này")}
                </Typography>
              </Box>
            </Grid>
          );
        return (
          <Grid key={field.id} size={{ xs: 12, md: 6 }}>
            <Box
              {...formulaHoverProps(expression)}
              sx={expression ? { cursor: "help" } : undefined}
            >
              {onConfigureFormula && heading}
              <TypedFieldInput
                field={field}
                fullWidth
                label={onConfigureFormula ? undefined : field.label}
                value={value}
                onCommit={(nextValue) => onChange(field.id, nextValue)}
              />
            </Box>
          </Grid>
        );
      })}
      {formulaHoverCard}
    </Grid>
  );
}
