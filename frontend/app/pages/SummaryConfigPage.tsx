import { Box, Stack, Typography } from "@mui/material";
import { SummaryConfigTab } from "../components/summary-config/SummaryConfigTab";
import { useKkv } from "../context/kkv-context";
import { useI18n, useLocalizedState } from "../i18n/i18n-context";

export function SummaryConfigPage() {
  const { state: rawState, updateState, monthlySummaryMetricProjectCounts } = useKkv();
  const state = useLocalizedState(rawState);
  const { t } = useI18n();

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h4">{t("summary.title")}</Typography>
        <Typography color="text.secondary">{t("summary.subtitle")}</Typography>
      </Box>
      <SummaryConfigTab
        state={state}
        updateState={updateState}
        projectCounts={monthlySummaryMetricProjectCounts}
      />
    </Stack>
  );
}
