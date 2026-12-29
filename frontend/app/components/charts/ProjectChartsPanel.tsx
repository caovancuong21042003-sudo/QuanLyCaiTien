import { useMemo, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import InsightsRounded from "@mui/icons-material/InsightsRounded";
import { createChartDefinition } from "../../domain/chart-definition";
import { monthlyFieldsForProject } from "../../domain/metadata";
import type { ChartDefinition, KkvState, Project } from "../../domain/types";
import { ChartCard } from "./ChartCard";
import { ChartEditorDialog } from "./ChartEditorDialog";
import { useKkv } from "../../context/kkv-context";
import { translateUi } from "../../i18n/ui-translate";
import { useI18n } from "../../i18n/i18n-context";

export function ProjectChartsPanel({
  state,
  project,
  updateState,
}: {
  state: KkvState;
  project: Project;
  updateState: (updater: (state: KkvState) => KkvState) => void;
}) {
  useI18n();
  const { saveChanges } = useKkv();
  const [draft, setDraft] = useState<ChartDefinition | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ChartDefinition | null>(null);
  const scopedProjects = useMemo(() => [project], [project]);
  const charts = useMemo(
    () =>
      [...(state.chartDefinitions ?? [])]
        .filter((chart) => (chart.dashboardScope ?? "summary") === "project")
        .sort((left, right) => left.sortOrder - right.sortOrder),
    [state.chartDefinitions],
  );

  const saveDraft = async () => {
    if (!draft) return;
    updateState((current) => ({
      ...current,
      chartDefinitions: current.chartDefinitions.some((item) => item.id === draft.id)
        ? current.chartDefinitions.map((item) => (item.id === draft.id ? draft : item))
        : [...current.chartDefinitions, draft],
    }));
    await saveChanges();
    setDraft(null);
  };

  const createProjectChart = () => {
    const next = createChartDefinition(state, "project");
    const numericFields = monthlyFieldsForProject(state, project.id).filter(
      (field) => field.semanticType === "Number",
    );
    const initialField =
      numericFields.find((field) => field.code === "savingUsd") ?? numericFields[0];
    next.series = next.series.map((series, index) =>
      index === 0 ? { ...series, fieldId: initialField?.id ?? "" } : series,
    );
    setDraft(next);
  };

  return (
    <Stack spacing={2}>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1 }}
      >
        <Box>
          <Typography variant="h5">{translateUi("Biểu đồ dự án")}</Typography>
          <Typography color="text.secondary">{translateUi("Dữ liệu của")} {project.name}{translateUi("; bố cục biểu đồ dùng chung cho màn hình chi tiết dự án.")}</Typography>
        </Box>
        <Button variant="contained" startIcon={<AddRounded />} onClick={createProjectChart}>{translateUi("Thêm biểu đồ")}</Button>
      </Stack>

      {charts.length ? (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "minmax(0, 1fr)", xl: "repeat(2, minmax(0, 1fr))" },
            gap: 2,
          }}
        >
          {charts.map((chart) => (
            <ChartCard
              key={chart.id}
              definition={chart}
              state={state}
              scopedProjects={scopedProjects}
              onEdit={() => setDraft(structuredClone(chart))}
              onDelete={() => setDeleteTarget(chart)}
            />
          ))}
        </Box>
      ) : (
        <Card variant="outlined">
          <CardContent sx={{ py: 8, textAlign: "center" }}>
            <InsightsRounded color="disabled" sx={{ fontSize: 56 }} />
            <Typography variant="h6" sx={{ mt: 1 }}>{translateUi("Chưa có biểu đồ dự án")}</Typography>
            <Typography color="text.secondary" sx={{ mb: 2 }}>{translateUi("Tạo biểu đồ từ các hàng dữ liệu 12 tháng của dự án.")}</Typography>
            <Button variant="contained" startIcon={<AddRounded />} onClick={createProjectChart}>{translateUi("Thêm biểu đồ")}</Button>
          </CardContent>
        </Card>
      )}

      {draft && (
        <ChartEditorDialog
          open
          state={state}
          draft={draft}
          filteredProjects={scopedProjects}
          selectedProject={project}
          onChange={setDraft}
          onClose={() => setDraft(null)}
          onSave={saveDraft}
        />
      )}

      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} maxWidth="xs">
        <DialogTitle>{translateUi("Xóa biểu đồ?")}</DialogTitle>
        <DialogContent>
          <Typography>{translateUi("Biểu đồ “")}{deleteTarget?.name}{translateUi("” sẽ bị xóa. Dữ liệu và công thức nguồn không bị ảnh hưởng.")}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)}>{translateUi("Hủy")}</Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              if (!deleteTarget) return;
              updateState((current) => ({
                ...current,
                chartDefinitions: current.chartDefinitions.filter(
                  (item) => item.id !== deleteTarget.id,
                ),
              }));
              setDeleteTarget(null);
            }}
          >{translateUi("Xóa")}</Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
