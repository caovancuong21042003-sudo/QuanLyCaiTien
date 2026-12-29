import { ProjectFilters, useProjectFiltering } from "../components/projects/ProjectFilters";
import { projectInformationLabel } from "../domain/project-information";
import { useState } from "react";
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import RefreshRounded from "@mui/icons-material/RefreshRounded";
import type { Project } from "../domain/types";
import { useToast } from "../context/toast-context";
import { CreateProjectDialog } from "../components/projects/CreateProjectDialog";
import { useKkv } from "../context/kkv-context";
import { useI18n, useLocalizedState } from "../i18n/i18n-context";

export function ProjectManagementPage({
  onOpenProject,
}: {
  onOpenProject: (projectId: string) => void;
}) {
  const { state: rawState, deleteProject, reloadProjects } = useKkv();
  const state = useLocalizedState(rawState);
  const { t } = useI18n();
  const { showToast } = useToast();
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const filtering = useProjectFiltering(state, "management");
  const { allProjects: projects, projects: filteredProjects, hasFilters } = filtering;
  const visibleRoles = new Set(
    state.projectInformationFields.filter((field) => field.visible).map((field) => field.id),
  );
  const templateLabelById = new Map(
    state.projectFieldTemplates.map((template) => [template.id, template.label]),
  );
  const columnCount =
    2 +
    (visibleRoles.has("strategicMeasureId") ? 1 : 0) +
    (visibleRoles.has("departmentId") ? 1 : 0) +
    (visibleRoles.has("owner") ? 1 : 0);
  const refresh = async () => {
    setBusy(true);
    try {
      await reloadProjects();
    } catch (error) {
      showToast((error as Error).message, { severity: "error" });
    } finally {
      setBusy(false);
    }
  };
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deleteProject(deleteTarget.id);
      setDeleteTarget(null);
      showToast(t("projects.deletedToast"));
    } catch (error) {
      showToast((error as Error).message, { severity: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack spacing={2}>
      <Stack
        direction={{ xs: "column", md: "row" }}
        sx={{ justifyContent: "space-between", alignItems: { md: "center" }, gap: 1.5 }}
      >
        <Box>
          <Typography variant="h4">{t("projects.title")}</Typography>
          <Typography color="text.secondary">
            {hasFilters
              ? t("projects.subtitleFiltered", {
                  shown: filteredProjects.length,
                  total: projects.length,
                  year: state.selectedYear,
                })
              : t("projects.subtitleAll", {
                  total: projects.length,
                  year: state.selectedYear,
                })}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button startIcon={<RefreshRounded />} onClick={refresh} disabled={busy}>
            {t("projects.reload")}
          </Button>
          {projects.length > 0 && (
            <Button
              variant="contained"
              startIcon={<AddRounded />}
              onClick={() => setCreating(true)}
            >
              {t("projects.addProject")}
            </Button>
          )}
        </Stack>
      </Stack>

      <Paper variant="outlined" sx={{ p: 1.5 }}>
        <ProjectFilters state={state} control={filtering} />
      </Paper>

      <Paper variant="outlined" sx={{ overflow: "hidden" }}>
        <Box sx={{ overflow: "auto", maxHeight: "calc(100vh - 300px)" }}>
          <Table stickyHeader size="small" sx={{ minWidth: 980 }}>
            <TableHead>
              <TableRow>
                <TableCell sx={{ bgcolor: "#EAF1F2", minWidth: 280 }}>
                  {projectInformationLabel(state, "name", "Tên dự án")}
                </TableCell>
                {visibleRoles.has("strategicMeasureId") && (
                  <TableCell sx={{ bgcolor: "#EAF1F2", minWidth: 190 }}>
                    {projectInformationLabel(state, "strategicMeasureId", "Định hướng trọng điểm")}
                  </TableCell>
                )}
                {visibleRoles.has("departmentId") && (
                  <TableCell sx={{ bgcolor: "#EAF1F2", minWidth: 150 }}>
                    {projectInformationLabel(state, "departmentId", "Bộ phận")}
                  </TableCell>
                )}
                {visibleRoles.has("owner") && (
                  <TableCell sx={{ bgcolor: "#EAF1F2", minWidth: 150 }}>
                    {projectInformationLabel(state, "owner", "Người phụ trách")}
                  </TableCell>
                )}
                <TableCell align="right" sx={{ bgcolor: "#EAF1F2", width: 156 }}>
                  {t("projects.actionsCol")}
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredProjects.map((project) => (
                <TableRow
                  key={project.id}
                  hover
                  tabIndex={0}
                  onClick={() => onOpenProject(project.id)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    onOpenProject(project.id);
                  }}
                  sx={{ cursor: "pointer", "&:last-child td": { borderBottom: 0 } }}
                >
                  <TableCell>
                    <Typography
                      variant="body2"
                      sx={{ fontWeight: 700, whiteSpace: "normal", overflowWrap: "anywhere" }}
                    >
                      {project.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                      {[project.category, project.improvementItem].filter(Boolean).join(" · ")}
                    </Typography>
                    {project.targetName && (
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: "block" }}
                      >
                        {project.targetName}
                      </Typography>
                    )}
                    {project.targetCode && (
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: "block" }}
                      >
                        {project.targetCode}
                      </Typography>
                    )}
                    {project.templateId && templateLabelById.has(project.templateId) && (
                      <Chip
                        size="small"
                        variant="outlined"
                        label={t("projects.templateChip", {
                          label: templateLabelById.get(project.templateId) ?? "",
                        })}
                        sx={{ mt: 0.5, height: 22 }}
                      />
                    )}
                  </TableCell>
                  {visibleRoles.has("strategicMeasureId") && (
                    <TableCell>{project.strategicMeasure || "—"}</TableCell>
                  )}
                  {visibleRoles.has("departmentId") && (
                    <TableCell>{project.department || "—"}</TableCell>
                  )}
                  {visibleRoles.has("owner") && <TableCell>{project.owner || "—"}</TableCell>}
                  <TableCell align="right">
                    <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end", alignItems: "center" }}>
                      <Button
                        size="small"
                        variant="outlined"
                        endIcon={<ArrowForwardRounded />}
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpenProject(project.id);
                        }}
                      >
                        {t("common.open")}
                      </Button>
                      <Tooltip title={t("projects.deleteTooltip")}>
                        <span>
                          <IconButton
                            color="error"
                            size="small"
                            aria-label={`${t("projects.deleteTooltip")} ${project.name}`}
                            disabled={busy}
                            onClick={(event) => {
                              event.stopPropagation();
                              setDeleteTarget(project);
                            }}
                          >
                            <DeleteOutlineRounded fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
              {!filteredProjects.length && (
                <TableRow>
                  <TableCell colSpan={columnCount} sx={{ py: 8, textAlign: "center" }}>
                    <Typography variant="h6">
                      {projects.length
                        ? t("projects.emptyFilteredTitle")
                        : t("projects.emptyYearTitle")}
                    </Typography>
                    <Typography color="text.secondary" sx={{ mt: 0.5, mb: 2 }}>
                      {projects.length
                        ? t("projects.emptyFilteredDesc")
                        : t("projects.emptyYearDesc")}
                    </Typography>
                    {projects.length ? (
                      <Button variant="outlined" onClick={filtering.reset}>
                        {t("common.resetFilters")}
                      </Button>
                    ) : (
                      <Button
                        variant="contained"
                        startIcon={<AddRounded />}
                        onClick={() => setCreating(true)}
                      >
                        {t("projects.addProject")}
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Box>
      </Paper>

      <Dialog open={Boolean(deleteTarget)} onClose={busy ? undefined : () => setDeleteTarget(null)}>
        <DialogTitle>{t("projects.deleteTitle")}</DialogTitle>
        <DialogContent>
          <Typography>{deleteTarget?.name}</Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {t("projects.deleteDesc")}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button color="error" variant="contained" onClick={confirmDelete} disabled={busy}>
            {t("projects.deleteTooltip")}
          </Button>
        </DialogActions>
      </Dialog>
      {creating && (
        <CreateProjectDialog
          onClose={() => setCreating(false)}
          onCreated={(project) => {
            setCreating(false);
            onOpenProject(project.id);
          }}
        />
      )}
    </Stack>
  );
}
