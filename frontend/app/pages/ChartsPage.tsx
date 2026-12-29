import { ProjectFilters, useProjectFiltering } from "../components/projects/ProjectFilters";
import { useMemo, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import InsightsRounded from "@mui/icons-material/InsightsRounded";
import { ChartCard } from "../components/charts/ChartCard";
import { ChartEditorDialog } from "../components/charts/ChartEditorDialog";
import { useKkv, usePageState } from "../context/kkv-context";
import { useI18n, useLocalizedState } from "../i18n/i18n-context";
import { createChartDefinition } from "../domain/chart-definition";
import type { ChartDefinition } from "../domain/types";
import { projectChartsVisible } from "../domain/ui-features";
import { translateUi } from "../i18n/ui-translate";

export function ChartsPage() {
  const { state, updateState, saveChanges } = useKkv();
  const displayState = useLocalizedState(state);
  const { t } = useI18n();
  const filtering = useProjectFiltering(displayState, "charts");
  const { allProjects, projects: filteredProjects } = filtering;
  const [savedTab, setActiveTab] = usePageState<"summary" | "project">("charts:tab", "summary");
  const activeTab = projectChartsVisible ? savedTab : "summary";
  const [selectedProjectId, setSelectedProjectId] = usePageState("charts:project", "");
  const [draft, setDraft] = useState<ChartDefinition | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ChartDefinition | null>(null);
  const selectedProject =
    allProjects.find((project) => project.id === selectedProjectId) ?? allProjects[0];
  const projectChartScope = useMemo(
    () => (selectedProject ? [selectedProject] : []),
    [selectedProject],
  );
  const charts = [...(displayState.chartDefinitions ?? [])]
    .filter((chart) => (chart.dashboardScope ?? "summary") === activeTab)
    .sort((left, right) => left.sortOrder - right.sortOrder);
  const rawChartById = new Map((state.chartDefinitions ?? []).map((item) => [item.id, item]));

  const saveDraft = async () => {
    if (!draft) return;
    updateState((current) => ({
      ...current,
      chartDefinitions: (current.chartDefinitions ?? []).some((item) => item.id === draft.id)
        ? (current.chartDefinitions ?? []).map((item) => (item.id === draft.id ? draft : item))
        : [...(current.chartDefinitions ?? []), draft],
    }));
    await saveChanges();
    setDraft(null);
  };

  return (
    <Stack spacing={2.25}>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1.5 }}
      >
        <Box>
          <Typography variant="h4">{t("charts.title")}</Typography>
          <Typography color="text.secondary">
            {activeTab === "summary"
              ? t("charts.subtitleSummary", {
                  total: allProjects.length,
                  year: state.selectedYear,
                })
              : selectedProject
                ? `${selectedProject.name} · ${t("app.yearPrefix", { year: state.selectedYear })}`
                : t("charts.subtitleNoProject", { year: state.selectedYear })}
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddRounded />}
          onClick={() => setDraft(createChartDefinition(state, activeTab))}
        >
          {t("charts.addChart")}
        </Button>
      </Stack>

      {projectChartsVisible && (
        <Card variant="outlined">
          <Tabs
            value={activeTab}
            onChange={(_, value: "summary" | "project") => setActiveTab(value)}
            aria-label={translateUi("Phạm vi biểu đồ")}
            sx={{ px: 1.5 }}
          >
            <Tab value="summary" label={t("charts.tabSummary")} />
            <Tab value="project" label={t("charts.tabProject")} />
          </Tabs>
        </Card>
      )}

      {activeTab === "summary" ? (
        <Card variant="outlined">
          <CardContent sx={{ py: "16px !important" }}>
            <ProjectFilters state={displayState} control={filtering} />
          </CardContent>
        </Card>
      ) : (
        <Card variant="outlined">
          <CardContent sx={{ py: "16px !important" }}>
            <Stack
              direction={{ xs: "column", md: "row" }}
              sx={{ alignItems: { md: "center" }, gap: 1.5 }}
            >
              <TextField
                select
                label={t("charts.viewingProject")}
                value={selectedProject?.id ?? ""}
                onChange={(event) => setSelectedProjectId(event.target.value)}
                sx={{ minWidth: { md: 420 } }}
              >
                {allProjects.map((project) => (
                  <MenuItem key={project.id} value={project.id}>
                    {project.name}
                  </MenuItem>
                ))}
              </TextField>
              {selectedProject && (
                <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap" }}>
                  <Chip label={selectedProject.department} />
                  <Chip label={selectedProject.strategicMeasure} />
                  <Chip label={t("charts.ownerChip", { owner: selectedProject.owner })} />
                </Stack>
              )}
            </Stack>
          </CardContent>
        </Card>
      )}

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
              state={displayState}
              scopedProjects={
                activeTab === "project"
                  ? projectChartScope
                  : chart.filterScope === "followPageFilters"
                    ? filteredProjects
                    : allProjects
              }
              onEdit={() => setDraft(structuredClone(rawChartById.get(chart.id) ?? chart))}
              onDelete={() => setDeleteTarget(chart)}
            />
          ))}
        </Box>
      ) : (
        <Card variant="outlined">
          <CardContent sx={{ py: 8, textAlign: "center" }}>
            <InsightsRounded color="disabled" sx={{ fontSize: 56 }} />
            <Typography variant="h6" sx={{ mt: 1 }}>
              {t("charts.emptyTitle")}
            </Typography>
            <Typography color="text.secondary" sx={{ mb: 2 }}>
              {t("charts.emptyDesc")}
            </Typography>
            <Button
              variant="contained"
              startIcon={<AddRounded />}
              onClick={() => setDraft(createChartDefinition(state, activeTab))}
            >
              {t("charts.addChart")}
            </Button>
          </CardContent>
        </Card>
      )}

      {draft && (
        <ChartEditorDialog
          open
          state={state}
          draft={draft}
          filteredProjects={filteredProjects}
          selectedProject={selectedProject}
          onChange={setDraft}
          onClose={() => setDraft(null)}
          onSave={saveDraft}
        />
      )}

      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} maxWidth="xs">
        <DialogTitle>{t("charts.deleteTitle")}</DialogTitle>
        <DialogContent>
          <Typography>{t("charts.deleteDesc", { name: deleteTarget?.name ?? "" })}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)}>{t("common.cancel")}</Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              if (!deleteTarget) return;
              updateState((current) => ({
                ...current,
                chartDefinitions: (current.chartDefinitions ?? []).filter(
                  (item) => item.id !== deleteTarget.id,
                ),
              }));
              setDeleteTarget(null);
            }}
          >
            {t("common.delete")}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
