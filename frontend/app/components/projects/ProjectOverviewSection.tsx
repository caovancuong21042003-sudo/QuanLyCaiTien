import { useMemo, useState, type ReactNode } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid,
  IconButton,
  LinearProgress,
  Paper,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import AttachFileRounded from "@mui/icons-material/AttachFileRounded";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import FolderOpenRounded from "@mui/icons-material/FolderOpenRounded";
import VisibilityRounded from "@mui/icons-material/VisibilityRounded";
import type {
  KkvState,
  NumericValue,
  Project,
  ProjectFieldDefinition,
  ProjectInformationRole,
} from "../../domain/types";
import {
  defaultMonthlyColumnId,
  effectiveMonthlySummaryMetricId,
  monthlyFieldsForProject,
  projectFieldsForProject,
  richTextToPlainText,
} from "../../domain/metadata";
import { CalculationReader as FormulaEngine } from "../../services/calculation-reader";
import {
  buildFormulaHoverContent,
  useFormulaHoverCard,
} from "../formula-hover/useFormulaHoverCard";
import { formulaErrorLabel } from "../../domain/field-labels";
import { FieldValueDisplay } from "../dynamic-fields/FieldValueDisplay";
import { RichTextDisplay } from "../rich-text/RichTextDisplay";
import {
  canPreviewProjectDocument,
  projectDocumentsApi,
  type ProjectDocument,
  type ProjectDocumentLink,
} from "../../services/project-documents-api";
import { ProjectDocumentPreview } from "./ProjectDocumentPreview";
import type { useProjectDocuments } from "./useProjectDocuments";
import { useI18n } from "../../i18n/i18n-context";
import { translateMonth, translateUi } from "../../i18n/ui-translate";

function formatFileSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${bytes} B`;
}

export function ProjectOverviewSection({
  project,
  state,
  values,
  valueNotes,
  formulaExpressions,
  summaryResult,
  monthlyTable,
  documentLibrary,
  documentLinkLabel,
  attachmentAction,
  onEditInfo,
  onEditMonthly,
  onOpenDocumentsTab,
}: {
  project: Project;
  state: KkvState;
  values: Record<string, unknown>;
  valueNotes: Record<string, Pick<NumericValue, "leftNote" | "rightNote">>;
  formulaExpressions: Record<string, string | undefined>;
  summaryResult: (
    field: ProjectFieldDefinition,
    summaryColumnId: string,
    columnId: string,
  ) => ReturnType<FormulaEngine["calculateSummaryColumn"]> | null;
  monthlyTable: ReactNode;
  documentLibrary: ReturnType<typeof useProjectDocuments>;
  documentLinkLabel: (link: ProjectDocumentLink) => string;
  attachmentAction: (fieldId: string, label: string) => ReactNode;
  onEditInfo: () => void;
  onEditMonthly: () => void;
  onOpenDocumentsTab: () => void;
}) {
  const { t, language } = useI18n();
  const { formulaHoverProps, formulaHoverCard } = useFormulaHoverCard();
  const engine = useMemo(() => new FormulaEngine(state), [state]);
  const [previewDoc, setPreviewDoc] = useState<ProjectDocument | null>(null);

  const evaluationMonth = state.periods.at(-1)?.month ?? 12;
  const actualColumn = defaultMonthlyColumnId(state);
  const projectFields = projectFieldsForProject(state, project.id);
  const monthlyFields = monthlyFieldsForProject(state, project.id);

  const visibleInfoFieldIds = useMemo(
    () =>
      new Set<ProjectInformationRole>(
        state.projectInformationFields.filter((f) => f.visible).map((f) => f.id),
      ),
    [state.projectInformationFields],
  );
  const infoLabel = (id: ProjectInformationRole, fallback: string) =>
    state.projectInformationFields.find((f) => f.id === id)?.label ?? translateUi(fallback);

  const annualKpi = useMemo(() => {
    const enabledSummaries = [...state.summaryColumns]
      .filter((col) => col.enabled)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const annualCol =
      enabledSummaries.find((col) => col.role === "annual") ?? enabledSummaries[0];
    if (!annualCol) return null;

    const planCol =
      state.monthlyColumns.find((c) => c.role === "plan") ??
      state.monthlyColumns.find((c) => c.id === "plan") ??
      state.monthlyColumns.find((c) => c.id !== actualColumn);
    const planColId = planCol?.id;
    const actualColObj = state.monthlyColumns.find((c) => c.id === actualColumn);

    // Prefer a monthly field mapped to a summary metric that has both numeric plan and actual annual results
    let chosenField: ProjectFieldDefinition | undefined;
    let planVal: number | null = null;
    let actualVal: number | null = null;

    for (const field of monthlyFields) {
      if (field.semanticType !== "Number") continue;
      const metricId = effectiveMonthlySummaryMetricId(state, project.id, field.id);
      if (!metricId) continue;
      const aRes = summaryResult(field, annualCol.id, actualColumn);
      const pRes = planColId ? summaryResult(field, annualCol.id, planColId) : null;
      const aNum =
        aRes &&
        aRes.state !== "Error" &&
        aRes.value.kind === "scalar" &&
        typeof aRes.value.value === "number"
          ? aRes.value.value
          : null;
      const pNum =
        pRes &&
        pRes.state !== "Error" &&
        pRes.value.kind === "scalar" &&
        typeof pRes.value.value === "number"
          ? pRes.value.value
          : null;
      if (pNum != null && aNum != null) {
        chosenField = field;
        planVal = pNum;
        actualVal = aNum;
        break;
      }
      if (!chosenField && (aNum != null || pNum != null)) {
        chosenField = field;
        planVal = pNum;
        actualVal = aNum;
      }
    }

    if (!chosenField) return null;
    const attainment =
      planVal != null && planVal !== 0 && actualVal != null
        ? (actualVal / planVal) * 100
        : null;
    return {
      summaryLabel: annualCol.label,
      planLabel: planCol?.label ?? translateUi("Kế hoạch"),
      actualLabel: actualColObj?.label ?? translateUi("Thực tế"),
      field: chosenField,
      planVal,
      actualVal,
      attainment,
    };
  }, [state, project.id, monthlyFields, actualColumn, summaryResult]);

  const classificationChips = [
    visibleInfoFieldIds.has("categoryId") && project.category
      ? { key: "category", label: project.category }
      : null,
    visibleInfoFieldIds.has("strategicMeasureId") && project.strategicMeasure
      ? { key: "strategicMeasure", label: project.strategicMeasure }
      : null,
    visibleInfoFieldIds.has("improvementItemId") && project.improvementItem
      ? { key: "improvementItem", label: project.improvementItem }
      : null,
  ].filter(Boolean) as { key: string; label: string }[];

  const metaItems = [
    visibleInfoFieldIds.has("departmentId") && project.department
      ? { key: "department", label: infoLabel("departmentId", "Bộ phận"), value: project.department }
      : null,
    visibleInfoFieldIds.has("owner") && project.owner
      ? { key: "owner", label: infoLabel("owner", "Người phụ trách"), value: project.owner }
      : null,
    visibleInfoFieldIds.has("startMonth") && project.startMonth
      ? {
          key: "startMonth",
          label: infoLabel("startMonth", "Tháng bắt đầu"),
          value: translateMonth(project.startMonth),
        }
      : null,
    visibleInfoFieldIds.has("targetName") && project.targetName
      ? {
          key: "targetName",
          label: infoLabel("targetName", "Sản phẩm / thiết bị"),
          value: project.targetName,
        }
      : null,
    visibleInfoFieldIds.has("targetCode") && project.targetCode
      ? { key: "targetCode", label: infoLabel("targetCode", "Mã / line"), value: project.targetCode }
      : null,
  ].filter(Boolean) as { key: string; label: string; value: string }[];

  const images = documentLibrary.items.filter((item) => item.contentType.startsWith("image/"));
  const imageIndex =
    previewDoc && previewDoc.contentType.startsWith("image/")
      ? images.findIndex((item) => item.id === previewDoc.id)
      : -1;

  const percentFormatter = useMemo(
    () =>
      new Intl.NumberFormat(language === "ja" ? "ja-JP" : "vi-VN", {
        maximumFractionDigits: 1,
      }),
    [language],
  );

  const attainmentColor =
    annualKpi?.attainment == null
      ? "text.secondary"
      : annualKpi.attainment >= 100
        ? "success.main"
        : annualKpi.attainment >= 70
          ? "primary.main"
          : "warning.main";

  const hasDescription = richTextToPlainText(project.description).length > 0;

  return (
    <>
      <Stack spacing={2}>
        {/* 1. Compact Profile + KPI Strip */}
        <Card variant="outlined" sx={{ borderRadius: 2 }}>
          <CardContent sx={{ p: { xs: 2, md: 2.5 }, "&:last-child": { pb: { xs: 2, md: 2.5 } } }}>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              sx={{ justifyContent: "space-between", alignItems: { sm: "center" }, gap: 1, mb: 1.5 }}
            >
              <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap", alignItems: "center" }}>
                {classificationChips.length > 0 ? (
                  classificationChips.map((chip, idx) => (
                    <Chip
                      key={chip.key}
                      size="small"
                      variant={idx === 0 ? "filled" : "outlined"}
                      color={idx === 0 ? "primary" : "default"}
                      label={chip.label}
                    />
                  ))
                ) : (
                  <Typography variant="subtitle2" color="text.secondary">
                    {t("detail.tabOverview")}
                  </Typography>
                )}
              </Stack>
              <Stack direction="row" spacing={1} sx={{ flexShrink: 0, flexWrap: "wrap" }}>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<EditRounded fontSize="small" />}
                  onClick={onEditInfo}
                >
                  {translateUi("Sửa thông tin")}
                </Button>
                <Button
                  size="small"
                  variant="contained"
                  startIcon={<EditRounded fontSize="small" />}
                  onClick={onEditMonthly}
                >
                  {translateUi("Sửa dữ liệu 12 tháng")}
                </Button>
              </Stack>
            </Stack>

            {metaItems.length > 0 && (
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: {
                    xs: "repeat(2, minmax(0, 1fr))",
                    sm: "repeat(3, minmax(0, 1fr))",
                    md: "repeat(5, minmax(0, 1fr))",
                  },
                  gap: 1.25,
                  mb: 2,
                }}
              >
                {metaItems.map((item) => (
                  <Box
                    key={item.key}
                    sx={{
                      minWidth: 0,
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      gap: 0.25,
                    }}
                  >
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: "block", lineHeight: 1.3 }}
                    >
                      {item.label}
                    </Typography>
                    <Typography variant="body2" sx={{ fontWeight: 650, overflowWrap: "anywhere" }}>
                      {item.value}
                    </Typography>
                  </Box>
                ))}
              </Box>
            )}

            {/* KPI Strip */}
            <Grid container spacing={1.5}>
              <Grid size={{ xs: 6, md: 3 }}>
                <Paper
                  variant="outlined"
                  sx={{ p: 1.5, borderRadius: 1.5, bgcolor: "grey.50", height: "100%" }}
                >
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                    {annualKpi
                      ? `${annualKpi.planLabel} · ${annualKpi.summaryLabel}`
                      : translateUi("Kế hoạch năm")}
                  </Typography>
                  <Box sx={{ mt: 0.5, typography: "h6", fontWeight: 750 }}>
                    {annualKpi && annualKpi.planVal != null ? (
                      <FieldValueDisplay field={annualKpi.field} value={annualKpi.planVal} strong />
                    ) : (
                      "—"
                    )}
                  </Box>
                  {annualKpi && (
                    <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block" }}>
                      {annualKpi.field.label}
                    </Typography>
                  )}
                </Paper>
              </Grid>
              <Grid size={{ xs: 6, md: 3 }}>
                <Paper
                  variant="outlined"
                  sx={{
                    p: 1.5,
                    borderRadius: 1.5,
                    bgcolor: "#F0F9F8",
                    borderColor: "primary.200",
                    height: "100%",
                  }}
                >
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                    {annualKpi
                      ? `${annualKpi.actualLabel} · ${annualKpi.summaryLabel}`
                      : translateUi("Thực tế năm")}
                  </Typography>
                  <Box sx={{ mt: 0.5, typography: "h6", fontWeight: 750, color: "primary.dark" }}>
                    {annualKpi && annualKpi.actualVal != null ? (
                      <FieldValueDisplay field={annualKpi.field} value={annualKpi.actualVal} strong />
                    ) : (
                      "—"
                    )}
                  </Box>
                  {annualKpi && (
                    <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block" }}>
                      {annualKpi.field.label}
                    </Typography>
                  )}
                </Paper>
              </Grid>
              <Grid size={{ xs: 6, md: 3 }}>
                <Paper
                  variant="outlined"
                  sx={{ p: 1.5, borderRadius: 1.5, bgcolor: "grey.50", height: "100%" }}
                >
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                    {translateUi("Tỷ lệ đạt kế hoạch")}
                  </Typography>
                  <Typography variant="h6" sx={{ mt: 0.5, fontWeight: 750, color: attainmentColor }}>
                    {annualKpi?.attainment != null
                      ? `${percentFormatter.format(annualKpi.attainment)}%`
                      : "—"}
                  </Typography>
                  {annualKpi?.attainment != null && (
                    <LinearProgress
                      variant="determinate"
                      value={Math.max(0, Math.min(100, annualKpi.attainment))}
                      color={
                        annualKpi.attainment >= 100
                          ? "success"
                          : annualKpi.attainment >= 70
                            ? "primary"
                            : "warning"
                      }
                      sx={{ mt: 0.75, height: 6, borderRadius: 99 }}
                    />
                  )}
                </Paper>
              </Grid>
              <Grid size={{ xs: 6, md: 3 }}>
                <Paper
                  variant="outlined"
                  onClick={onOpenDocumentsTab}
                  sx={{
                    p: 1.5,
                    borderRadius: 1.5,
                    bgcolor: "grey.50",
                    height: "100%",
                    cursor: "pointer",
                    transition: "border-color 0.15s ease",
                    "&:hover": { borderColor: "primary.main" },
                  }}
                >
                  <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
                    <Typography variant="caption" color="text.secondary">
                      {translateUi("Tài liệu đính kèm")}
                    </Typography>
                    <AttachFileRounded fontSize="small" color="action" />
                  </Stack>
                  <Typography variant="h6" sx={{ mt: 0.5, fontWeight: 750 }}>
                    {documentLibrary.items.length}
                  </Typography>
                  <Typography variant="caption" color="primary.main">
                    {translateUi("Xem & quản lý tài liệu")}
                  </Typography>
                </Paper>
              </Grid>
            </Grid>
          </CardContent>
        </Card>

        {/* 2. Project Fields Grid (Directly above 12-month table for easy cross-check) */}
        {projectFields.length > 0 && (
          <Card variant="outlined" sx={{ borderRadius: 2 }}>
            <CardContent sx={{ p: { xs: 2, md: 2.5 }, "&:last-child": { pb: { xs: 2, md: 2.5 } } }}>
              <Typography component="h2" variant="subtitle1" sx={{ fontWeight: 750, mb: 1.5 }}>
                {t("detail.projectFieldsViewHeading")}
              </Typography>
              <Grid container spacing={1.5}>
                {projectFields.map((field) => {
                  const expression = formulaExpressions[field.id];
                  const result = engine.calculate(
                    project.id,
                    field.id,
                    state.selectedYear,
                    evaluationMonth,
                    field.formula?.columnId ?? actualColumn,
                  );
                  return (
                    <Grid
                      key={field.id}
                      size={{ xs: 12, sm: 6, md: field.displayMode === "richText" ? 6 : 3 }}
                    >
                      <Box
                        sx={{
                          height: "100%",
                          minHeight: 64,
                          px: 1.5,
                          py: 1,
                          bgcolor: "grey.50",
                          borderRadius: 1.5,
                          border: 1,
                          borderColor: "divider",
                        }}
                      >
                        <Stack
                          direction="row"
                          sx={{ justifyContent: "space-between", alignItems: "center", gap: 0.5 }}
                        >
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ minWidth: 0, fontWeight: 700, overflowWrap: "anywhere" }}
                          >
                            {field.label}
                          </Typography>
                          {attachmentAction(field.id, field.label)}
                        </Stack>
                        <Box
                          {...formulaHoverProps(() =>
                            buildFormulaHoverContent({
                              formula: expression,
                              result,
                              state,
                              projectId: project.id,
                              resultField: field,
                            }),
                          )}
                          sx={{
                            mt: 0.25,
                            typography: "body1",
                            "& .MuiTypography-body2": { fontSize: "inherit" },
                            fontWeight: 700,
                            overflowWrap: "anywhere",
                            cursor: expression ? "help" : undefined,
                          }}
                        >
                          {result.state === "Error" ? (
                            <Typography variant="body2" color="error">
                              {formulaErrorLabel(result.errorCode)}
                            </Typography>
                          ) : values[field.id] == null || values[field.id] === "" ? (
                            "—"
                          ) : (
                            <FieldValueDisplay
                              field={field}
                              value={values[field.id]}
                              notes={valueNotes[field.id]}
                              strong
                            />
                          )}
                        </Box>
                      </Box>
                    </Grid>
                  );
                })}
              </Grid>
            </CardContent>
          </Card>
        )}

        {/* 3. Read-only 12-Month Data Table */}
        {monthlyTable}

        {/* 4. Improvement Description & Attached Documents */}
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, lg: 7 }}>
            <Card variant="outlined" sx={{ borderRadius: 2, height: "100%" }}>
              <CardContent sx={{ p: { xs: 2, md: 2.5 }, "&:last-child": { pb: { xs: 2, md: 2.5 } } }}>
                <Stack
                  direction="row"
                  sx={{ justifyContent: "space-between", alignItems: "center", gap: 1, mb: 1.5 }}
                >
                  <Typography component="h2" variant="subtitle1" sx={{ fontWeight: 750 }}>
                    {infoLabel("description", "Mô tả cải tiến")}
                  </Typography>
                  <Button size="small" onClick={onEditInfo}>
                    {translateUi("Sửa mô tả")}
                  </Button>
                </Stack>
                {hasDescription ? (
                  <RichTextDisplay value={project.description} />
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    {translateUi("Chưa có mô tả chi tiết cho dự án này.")}
                  </Typography>
                )}
              </CardContent>
            </Card>
          </Grid>

          <Grid size={{ xs: 12, lg: 5 }}>
            <Card variant="outlined" sx={{ borderRadius: 2, height: "100%" }}>
              <CardContent sx={{ p: { xs: 2, md: 2.5 }, "&:last-child": { pb: { xs: 2, md: 2.5 } } }}>
                <Stack
                  direction="row"
                  sx={{ justifyContent: "space-between", alignItems: "center", gap: 1, mb: 1.5 }}
                >
                  <Typography component="h2" variant="subtitle1" sx={{ fontWeight: 750 }}>
                    {translateUi("Tài liệu đính kèm")} ({documentLibrary.items.length})
                  </Typography>
                  <Button
                    size="small"
                    startIcon={<FolderOpenRounded fontSize="small" />}
                    onClick={onOpenDocumentsTab}
                  >
                    {translateUi("Quản lý tài liệu")}
                  </Button>
                </Stack>
                {documentLibrary.items.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    {translateUi("Dự án này chưa có tài liệu đính kèm.")}
                  </Typography>
                ) : (
                  <Stack spacing={1}>
                    {documentLibrary.items.map((doc) => {
                      const previewable = canPreviewProjectDocument(doc);
                      return (
                        <Paper
                          key={doc.id}
                          variant="outlined"
                          sx={{ p: 1.25, borderRadius: 1.5, bgcolor: "grey.50" }}
                        >
                          <Stack
                            direction="row"
                            spacing={1}
                            sx={{ alignItems: "flex-start", justifyContent: "space-between" }}
                          >
                            <Box sx={{ minWidth: 0, flex: 1 }}>
                              <Typography
                                variant="body2"
                                onClick={previewable ? () => setPreviewDoc(doc) : undefined}
                                sx={{
                                  fontWeight: 700,
                                  overflowWrap: "anywhere",
                                  cursor: previewable ? "pointer" : "default",
                                  "&:hover": previewable
                                    ? { color: "primary.main", textDecoration: "underline" }
                                    : undefined,
                                }}
                              >
                                {doc.fileName}
                              </Typography>
                              <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                                {formatFileSize(doc.size)}
                              </Typography>
                              <Stack direction="row" sx={{ gap: 0.5, flexWrap: "wrap", mt: 0.5 }}>
                                {doc.links.length ? (
                                  doc.links.map((link) => (
                                    <Chip
                                      key={link.id}
                                      size="small"
                                      variant="outlined"
                                      color="primary"
                                      label={documentLinkLabel(link)}
                                      sx={{ height: 20, fontSize: 11 }}
                                    />
                                  ))
                                ) : (
                                  <Chip
                                    size="small"
                                    variant="outlined"
                                    label={translateUi("Tài liệu chung")}
                                    sx={{ height: 20, fontSize: 11 }}
                                  />
                                )}
                              </Stack>
                            </Box>
                            <Stack direction="row" spacing={0.25} sx={{ flexShrink: 0 }}>
                              {previewable && (
                                <Tooltip title={translateUi("Xem trước")}>
                                  <IconButton
                                    size="small"
                                    aria-label={translateUi("Xem trước")}
                                    onClick={() => setPreviewDoc(doc)}
                                  >
                                    <VisibilityRounded fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                              )}
                              <Tooltip title={translateUi("Tải tệp gốc")}>
                                <IconButton
                                  size="small"
                                  component="a"
                                  href={projectDocumentsApi.content(doc, true)}
                                  aria-label={translateUi("Tải tệp gốc")}
                                >
                                  <DownloadRounded fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            </Stack>
                          </Stack>
                        </Paper>
                      );
                    })}
                  </Stack>
                )}
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </Stack>

      {formulaHoverCard}

      {previewDoc && (
        <ProjectDocumentPreview
          document={previewDoc}
          onClose={() => setPreviewDoc(null)}
          onPreviousImage={
            imageIndex > 0 ? () => setPreviewDoc(images[imageIndex - 1]) : undefined
          }
          onNextImage={
            imageIndex >= 0 && imageIndex < images.length - 1
              ? () => setPreviewDoc(images[imageIndex + 1])
              : undefined
          }
        />
      )}
    </>
  );
}
