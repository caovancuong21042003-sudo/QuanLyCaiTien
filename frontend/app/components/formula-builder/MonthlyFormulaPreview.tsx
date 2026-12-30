import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import type { ProjectFieldDefinition } from "../../domain/types";
import { formatFieldValue } from "../../domain/metadata";
import { formulaErrorLabel } from "../../domain/field-labels";
import type { FormulaAst } from "../../formula/ast";
import type { CalculationQuery } from "../../services/calculations-api";
import { useBackendPreview } from "../../services/use-backend-preview";
import { translateUi } from "../../i18n/ui-translate";
import { useI18n } from "../../i18n/i18n-context";

export function MonthlyFormulaPreview({
  ast,
  context,
  months,
  month,
  field,
  onMonth,
  formulaOptions,
}: {
  ast?: FormulaAst | null;
  context: Omit<CalculationQuery, "month">;
  months: number[];
  month: number;
  field: ProjectFieldDefinition;
  onMonth: (month: number) => void;
  formulaOptions?: Record<string, unknown>;
}) {
  useI18n();
  const { results, loading, error } = useBackendPreview(
    ast,
    months.map((item) => ({ ...context, month: item })),
    formulaOptions,
  );
  if (!ast || !context.projectId || !months.length) return null;
  return (
    <Box sx={{ mt: 1.5 }}>
      <Typography variant="subtitle2" sx={{ mb: 0.75 }}>{translateUi("Kết quả theo tháng")}</Typography>
      {error && <Alert severity="warning">{error}</Alert>}
      {loading && (
        <Typography role="status" variant="body2">{translateUi("Đang tính kết quả theo tháng…")}</Typography>
      )}
      <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap" }}>
        {results.map((result, index) => {
          const item = months[index];
          const value = result.value.kind === "scalar" ? result.value.value : null;
          return (
            <Button
              key={item}
              variant={month === item ? "contained" : "outlined"}
              color={result.state === "Error" ? "error" : "primary"}
              aria-pressed={month === item}
              onClick={() => onMonth(item)}
              size="small"
              sx={{ textTransform: "none", gap: 0.5 }}
            >
              T{item} ·{" "}
              {result.state === "Error"
                ? formulaErrorLabel(result.errorCode)
                : value == null
                  ? translateUi("Chưa có dữ liệu")
                  : formatFieldValue(value, field)}
            </Button>
          );
        })}
      </Stack>
    </Box>
  );
}
