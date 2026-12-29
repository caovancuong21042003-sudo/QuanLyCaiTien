import { projectOptionLabel } from "../../domain/project-information";
import { useMemo, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import EditOutlined from "@mui/icons-material/EditOutlined";
import { Link } from "react-router";
import type {
  InputMode,
  KkvState,
  ProjectFieldDefinition,
  ProjectFieldTemplate,
  ProjectFieldTemplateItem,
  ProjectTemplateFieldItem,
  SemanticType,
} from "../../domain/types";
import { projectsForYear } from "../../domain/metadata";
import { templateFromProject } from "../../domain/template-from-project";
import { createClientId } from "../../utils/id";
import { createTechnicalCode } from "../../utils/technical-code";
import {
  displayModesForField,
  normalizeFieldBehavior,
  semanticTypes,
} from "../../domain/field-behavior";
import { inputModeLabel, semanticTypeLabel } from "../../domain/field-labels";
import { useKkv } from "../../context/kkv-context";
import { translateUi } from "../../i18n/ui-translate";
import { useI18n } from "../../i18n/i18n-context";

type UpdateKkvState = (updater: (state: KkvState) => KkvState) => void;

interface ConfigTemplatesTabProps {
  state: KkvState;
  updateState: UpdateKkvState;
}

export function ConfigTemplatesTab({ state, updateState }: ConfigTemplatesTabProps) {
  useI18n();
  const { createTemplateFromProject, getProjectState, saveChanges } = useKkv();
  const [conversionSource, setConversionSource] = useState<{
    snapshot: KkvState;
    projectId: string;
    name: string;
  } | null>(null);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [draft, setDraft] = useState<ProjectFieldTemplate | null>(null);
  const [draftDefinitions, setDraftDefinitions] = useState<ProjectFieldDefinition[]>([]);
  const [deleteTemplate, setDeleteTemplate] = useState<ProjectFieldTemplate | null>(null);
  const [deletingTemplate, setDeletingTemplate] = useState(false);
  const [sourceProjectId, setSourceProjectId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const projects = projectsForYear(state);
  const sourceProject = projects.find((project) => project.id === sourceProjectId) ?? null;

  const openBlankTemplate = () => {
    setConversionSource(null);
    setError(null);
    setDraft({
      id: "",
      label: "",
      description: "",
      projectFields: [],
      fields: [],
      monthlyLayout: { rows: [], placements: [] },
      formulas: [],
    });
    setDraftDefinitions([]);
  };

  const openFromProject = async () => {
    if (!sourceProject) return;
    try {
      setSavingTemplate(true);
      const snapshot = await getProjectState(sourceProject.id);
      const copy = templateFromProject(snapshot, sourceProject);
      setConversionSource({
        snapshot,
        projectId: sourceProject.id,
        name: sourceProject.name,
      });
      setError(null);
      setDraft(copy.template);
      setDraftDefinitions(copy.definitions);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setSavingTemplate(false);
    }
  };

  const saveTemplate = async () => {
    if (savingTemplate) return;
    if (!draft?.label.trim()) {
      setError(translateUi("Tên mẫu không được để trống."));
      return;
    }
    if (conversionSource) {
      setSavingTemplate(true);
      setError(null);
      try {
        await createTemplateFromProject(
          conversionSource.snapshot,
          conversionSource.projectId,
          draft.label.trim(),
          draft.description.trim(),
        );
        setDraft(null);
        setDraftDefinitions([]);
        setConversionSource(null);
      } catch (error) {
        setError((error as Error).message);
      } finally {
        setSavingTemplate(false);
      }
      return;
    }

    const templateFieldIds = new Set([
      ...(draft.projectFields ?? []).map((item) => item.fieldId),
      ...draft.fields.map((item) => item.fieldId),
    ]);
    const saved: ProjectFieldTemplate = {
      ...draft,
      id: draft.id || createClientId("template"),
      label: draft.label.trim(),
      description: draft.description.trim(),
      projectFields: draft.projectFields ?? [],
      fields: [...draft.fields],
      monthlyLayout: normalizeTemplateLayout(draft),
      formulas: (draft.formulas ?? []).filter((item) => templateFieldIds.has(item.fieldId)),
    };

    updateState((current) => ({
      ...current,
      fieldDefinitions: [
        ...current.fieldDefinitions.filter(
          (field) => !draftDefinitions.some((definition) => definition.id === field.id),
        ),
        ...draftDefinitions,
      ],
      projectFieldTemplates: current.projectFieldTemplates.some(
        (template) => template.id === saved.id,
      )
        ? current.projectFieldTemplates.map((template) =>
            template.id === saved.id ? saved : template,
          )
        : [...current.projectFieldTemplates, saved],
    }));
    setDraft(null);
    setDraftDefinitions([]);
    setError(null);
  };

  const duplicateTemplate = (template: ProjectFieldTemplate) => {
    setConversionSource(null);
    const copy = structuredClone(template);
    setDraft({ ...copy, id: "", label: translateUi(`${copy.label} - bản sao`) });
    setDraftDefinitions(
      copy.fields.flatMap((item) => {
        const definition = state.fieldDefinitions.find((field) => field.id === item.fieldId);
        return definition ? [structuredClone(definition)] : [];
      }),
    );
    setError(null);
  };

  const confirmDelete = async () => {
    if (!deleteTemplate || deletingTemplate) return;
    const templateIndex = state.projectFieldTemplates.findIndex(
      (template) => template.id === deleteTemplate.id,
    );
    const usingCount = state.projects.filter(
      (project) => project.templateId === deleteTemplate.id,
    ).length;
    if (usingCount) {
      setError(translateUi(`Không thể xóa: có ${usingCount} dự án đang dùng mẫu này.`));
      setDeleteTemplate(null);
      return;
    }
    setDeletingTemplate(true);
    setError(null);
    let staged = false;
    try {
      updateState((current) => ({
        ...current,
        projectFieldTemplates: current.projectFieldTemplates.filter(
          (template) => template.id !== deleteTemplate.id,
        ),
      }));
      staged = true;
      await saveChanges();
    } catch (error) {
      if (staged) {
        updateState((current) => {
          if (current.projectFieldTemplates.some((template) => template.id === deleteTemplate.id))
            return current;
          const templates = [...current.projectFieldTemplates];
          templates.splice(templateIndex, 0, deleteTemplate);
          return { ...current, projectFieldTemplates: templates };
        });
      }
      setError((error as Error).message);
    } finally {
      setDeletingTemplate(false);
      setDeleteTemplate(null);
    }
  };

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h5">{translateUi("Mẫu cấu hình dự án")}</Typography>
        <Typography variant="body2" color="text.secondary">{translateUi("Mẫu lưu bố cục và công thức dùng chung. Dự án có thể chỉnh bố cục riêng; công thức mẫu chỉ áp dụng khi dự án chưa có công thức riêng.")}</Typography>
      </Box>
      {error && !draft && (
        <Alert severity="warning" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <Stack direction={{ xs: "column", md: "row" }} sx={{ gap: 1, alignItems: { md: "center" } }}>
        <Button variant="contained" startIcon={<AddRounded />} onClick={openBlankTemplate}>{translateUi("Thêm mẫu")}</Button>
        <Autocomplete
          options={projects}
          value={sourceProject}
          getOptionLabel={projectOptionLabel}
          isOptionEqualToValue={(option, value) => option.id === value.id}
          onChange={(_, project) => setSourceProjectId(project?.id ?? "")}
          renderInput={(params) => <TextField {...params} label={translateUi("Lấy cấu hình từ dự án")} />}
          sx={{ minWidth: { md: 360 } }}
        />
        <Button
          variant="outlined"
          disabled={!sourceProject || savingTemplate}
          onClick={openFromProject}
        >{translateUi("Tạo mẫu từ dự án")}</Button>
      </Stack>

      {!state.projectFieldTemplates.length && (
        <Alert severity="info">{translateUi("Chưa có mẫu. Hãy tạo mẫu mới hoặc lấy từ một dự án đã cấu hình.")}</Alert>
      )}

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" },
          gap: 1.5,
        }}
      >
        {state.projectFieldTemplates.map((template) => (
          <TemplateCard
            key={template.id}
            template={template}
            state={state}
            onEdit={() => {
              setConversionSource(null);
              setError(null);
              setDraft(structuredClone(template));
              setDraftDefinitions(
                template.fields.flatMap((item) => {
                  const definition = state.fieldDefinitions.find(
                    (field) => field.id === item.fieldId,
                  );
                  return definition ? [structuredClone(definition)] : [];
                }),
              );
            }}
            onDuplicate={() => duplicateTemplate(template)}
            onDelete={() => setDeleteTemplate(template)}
          />
        ))}
      </Box>

      <TemplateDialog
        state={state}
        draft={draft}
        definitions={draftDefinitions}
        error={error}
        conversionSource={conversionSource?.name}
        saving={savingTemplate}
        onChange={setDraft}
        onDefinitionsChange={setDraftDefinitions}
        onClose={() => {
          if (savingTemplate) return;
          setDraft(null);
          setConversionSource(null);
          setDraftDefinitions([]);
          setError(null);
        }}
        onSave={saveTemplate}
      />

      <Dialog
        open={Boolean(deleteTemplate)}
        onClose={deletingTemplate ? undefined : () => setDeleteTemplate(null)}
        maxWidth="xs"
      >
        <DialogTitle>{translateUi("Xóa mẫu?")}</DialogTitle>
        <DialogContent>
          <Typography>{translateUi("Mẫu “")}{deleteTemplate?.label}{translateUi("” sẽ bị xóa. Các dự án đang hoạt động phải ngừng dùng mẫu trước khi xóa.")}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTemplate(null)} disabled={deletingTemplate}>{translateUi("Hủy")}</Button>
          <Button
            color="error"
            variant="contained"
            onClick={confirmDelete}
            disabled={deletingTemplate}
          >
            {deletingTemplate ? translateUi("Đang xóa…") : translateUi("Xóa mẫu")}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

function TemplateCard({
  template,
  state,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  template: ProjectFieldTemplate;
  state: KkvState;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  useI18n();
  const rowOrderById = new Map(
    [...(template.monthlyLayout?.rows ?? [])]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((row, index) => [row.id, index]),
  );
  const placementByField = new Map(
    (template.monthlyLayout?.placements ?? []).map((item) => [item.fieldId, item]),
  );
  const labels = [...template.fields]
    .sort((first, second) => {
      const p1 = placementByField.get(first.fieldId);
      const p2 = placementByField.get(second.fieldId);
      const r1 = p1 ? (rowOrderById.get(p1.rowId) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
      const r2 = p2 ? (rowOrderById.get(p2.rowId) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
      return r1 - r2 || (p1?.sortOrder ?? 0) - (p2?.sortOrder ?? 0);
    })
    .map((item) => {
      const definition = state.fieldDefinitions.find((field) => field.id === item.fieldId);
      return item.displayLabel || definition?.label || item.fieldId;
    });
  const projectCount = state.projects.filter(
    (project) => project.templateId === template.id,
  ).length;

  return (
    <Card variant="outlined">
      <CardContent>
        <Stack direction="row" sx={{ justifyContent: "space-between", gap: 1 }}>
          <Box>
            <Typography variant="h6">{template.label}</Typography>
            <Typography variant="body2" color="text.secondary">
              {template.description || translateUi("Không có mô tả")}
            </Typography>
          </Box>
          <Chip
            size="small"
            label={translateUi(`${projectCount} dự án (${state.selectedYear}) · ${template.formulas?.length ?? 0} công thức`)}
          />
        </Stack>
        <Typography variant="body2" sx={{ mt: 1.5 }}>
          {labels.length ? labels.join(" · ") : translateUi("Bảng trống để tự cấu hình")}
        </Typography>
      </CardContent>
      <CardActions sx={{ justifyContent: "flex-end" }}>
        <Button
          size="small"
          component={Link}
          to={`/formulas?mode=template&templateId=${encodeURIComponent(template.id)}`}
        >{translateUi("Cấu hình công thức")}</Button>
        <Tooltip title={translateUi("Nhân bản")}>
          <IconButton onClick={onDuplicate}>
            <ContentCopyRounded fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title={translateUi("Sửa mẫu")}>
          <IconButton onClick={onEdit}>
            <EditOutlined fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title={translateUi("Xóa mẫu")}>
          <IconButton color="error" onClick={onDelete}>
            <DeleteOutlineRounded fontSize="small" />
          </IconButton>
        </Tooltip>
      </CardActions>
    </Card>
  );
}

function TemplateDialog({
  state,
  draft,
  definitions,
  error,
  onChange,
  onDefinitionsChange,
  onClose,
  onSave,
  conversionSource,
  saving = false,
}: {
  state: KkvState;
  draft: ProjectFieldTemplate | null;
  definitions: ProjectFieldDefinition[];
  error: string | null;
  onChange: (draft: ProjectFieldTemplate | null) => void;
  onDefinitionsChange: (definitions: ProjectFieldDefinition[]) => void;
  onClose: () => void;
  onSave: () => void;
  conversionSource?: string;
  saving?: boolean;
}) {
  useI18n();
  const [definitionDraft, setDefinitionDraft] = useState<ProjectFieldDefinition | null>(null);
  const [definitionError, setDefinitionError] = useState("");
  const fields = useMemo(
    () =>
      draft?.fields.flatMap((item) => {
        const definition = definitions.find((field) => field.id === item.fieldId);
        return definition ? [definition] : [];
      }) ?? [],
    [definitions, draft?.fields],
  );
  const informationFields = [
    ...new Map(
      [...state.fieldDefinitions, ...definitions]
        .filter(
          (field) => field.scope === "project" && field.ownerType === "library" && !field.deletedAt,
        )
        .map((field) => [field.id, field]),
    ).values(),
  ].filter(
    (field) => !conversionSource || draft?.projectFields?.some((item) => item.fieldId === field.id),
  );
  const summaryColumns = useMemo(
    () =>
      [...state.summaryProjectColumns].sort((first, second) => first.sortOrder - second.sortOrder),
    [state.summaryProjectColumns],
  );

  const updateProjectField = (
    field: ProjectFieldDefinition,
    updater: (item: ProjectTemplateFieldItem) => ProjectTemplateFieldItem,
  ) => {
    if (!draft) return;
    const existing = draft.projectFields?.find((item) => item.fieldId === field.id);
    if (!existing) return;
    const nextItem = updater(existing);
    onChange({
      ...draft,
      projectFields: (draft.projectFields ?? []).map((item) => {
        if (item.fieldId === field.id) return nextItem;
        return item;
      }),
    });
  };

  const toggleProjectField = (field: ProjectFieldDefinition, enabled: boolean) => {
    if (!draft) return;
    const current = draft.projectFields ?? [];
    if (!enabled) {
      onChange({
        ...draft,
        projectFields: current.filter((item) => item.fieldId !== field.id),
      });
      return;
    }
    onChange({
      ...draft,
      projectFields: [
        ...current,
        {
          fieldId: field.id,
          displayLabel: field.label,
          displaySuffix: field.suffix,
          summaryProjectColumnId: summaryColumns.some(
            (column) => column.enabled && column.code === field.id,
          )
            ? summaryColumns.find((column) => column.enabled && column.code === field.id)?.id
            : undefined,
          visible: true,
        },
      ],
    });
  };

  const updateField = (
    field: ProjectFieldDefinition,
    updater: (item: ProjectFieldTemplateItem) => ProjectFieldTemplateItem,
  ) => {
    if (!draft) return;
    const existing = draft.fields.find((item) => item.fieldId === field.id);
    if (!existing) return;
    onChange({
      ...draft,
      fields: draft.fields.map((item) => (item.fieldId === field.id ? updater(item) : item)),
    });
  };

  const openNewDefinition = () => {
    setDefinitionError("");
    setDefinitionDraft({
      id: "",
      code: "",
      label: "",
      scope: "monthly",
      ownerType: "library",
      columnType: "standalone",
      semanticType: "Number",
      displayMode: "number",
      inputMode: "manual",
      rowIndex: 1,
      sortOrder: Math.max(0, ...state.fieldDefinitions.map((field) => field.sortOrder)) + 10,
      errorPolicy: { useDefaultValue: false, defaultValue: 0 },
    });
  };

  const saveDefinition = () => {
    if (!draft || !definitionDraft) return;
    const label = definitionDraft.label.trim();
    if (!label) {
      setDefinitionError(translateUi("Tên chỉ tiêu không được để trống."));
      return;
    }
    const existingCodes = [...state.fieldDefinitions, ...definitions]
      .filter((field) => field.id !== definitionDraft.id)
      .map((field) => field.code);
    const id = definitionDraft.id || createClientId("template-field");
    const saved = normalizeFieldBehavior({
      ...definitionDraft,
      id,
      code: definitionDraft.id
        ? definitionDraft.code
        : createTechnicalCode(label, existingCodes, definitionDraft.code),
      label,
      scope: "monthly",
      ownerType: "library",
      ownerId: undefined,
      columnType: "standalone",
    });
    const exists = definitions.some((field) => field.id === id);
    onDefinitionsChange(
      exists
        ? definitions.map((field) => (field.id === id ? saved : field))
        : [...definitions, saved],
    );
    if (!draft.fields.some((item) => item.fieldId === id)) {
      const rows = draft.monthlyLayout.rows.length
        ? draft.monthlyLayout.rows
        : [{ id: createClientId("template-row"), sortOrder: 10 }];
      const targetRow = [...rows].sort((a, b) => a.sortOrder - b.sortOrder).at(-1)!;
      onChange({
        ...draft,
        fields: [
          ...draft.fields,
          {
            fieldId: id,
            displayLabel: label,
            displaySuffix: saved.suffix,
            allowedColumnIds: state.monthlyColumns.map((column) => column.id),
          },
        ],
        monthlyLayout: {
          rows,
          placements: [
            ...draft.monthlyLayout.placements,
            {
              fieldId: id,
              rowId: targetRow.id,
              sortOrder:
                Math.max(
                  0,
                  ...draft.monthlyLayout.placements.map((placement) => placement.sortOrder),
                ) + 10,
            },
          ],
        },
      });
    }
    setDefinitionDraft(null);
    setDefinitionError("");
  };

  const removeTemplateField = (fieldId: string) => {
    if (!draft) return;
    onChange({
      ...draft,
      fields: draft.fields.filter((item) => item.fieldId !== fieldId),
      monthlyLayout: {
        ...draft.monthlyLayout,
        placements: draft.monthlyLayout.placements.filter(
          (placement) => placement.fieldId !== fieldId,
        ),
      },
      formulas: (draft.formulas ?? []).filter((formula) => formula.fieldId !== fieldId),
      disabledFormulaKeys: (draft.disabledFormulaKeys ?? []).filter(
        (key) => !key.startsWith(`${fieldId}|`),
      ),
    });
    if (!state.fieldDefinitions.some((field) => field.id === fieldId)) {
      onDefinitionsChange(definitions.filter((field) => field.id !== fieldId));
    }
  };

  const definitionIsShared = (fieldId: string) =>
    state.projectFieldTemplates.some(
      (template) =>
        template.id !== draft?.id && template.fields.some((item) => item.fieldId === fieldId),
    );

  const moveFieldToRow = (fieldId: string, requestedRow: number) => {
    if (!draft) return;
    const rowNumber = Math.max(1, requestedRow || 1);
    const rows = [...draft.monthlyLayout.rows].sort((a, b) => a.sortOrder - b.sortOrder);
    while (rows.length < rowNumber) {
      rows.push({ id: createClientId("template-row"), sortOrder: (rows.length + 1) * 10 });
    }
    const rowId = rows[rowNumber - 1].id;
    const placements = draft.monthlyLayout.placements.some(
      (placement) => placement.fieldId === fieldId,
    )
      ? draft.monthlyLayout.placements.map((placement) =>
          placement.fieldId === fieldId ? { ...placement, rowId } : placement,
        )
      : [
          ...draft.monthlyLayout.placements,
          {
            fieldId,
            rowId,
            sortOrder:
              Math.max(0, ...draft.monthlyLayout.placements.map((entry) => entry.sortOrder)) + 10,
          },
        ];
    onChange({ ...draft, monthlyLayout: { rows, placements } });
  };

  return (
    <Dialog open={Boolean(draft)} onClose={onClose} fullWidth maxWidth="lg">
      <DialogTitle>
        {conversionSource
          ? translateUi(`Tạo mẫu và chuyển dự án ${conversionSource}`)
          : draft?.id
            ? translateUi("Sửa mẫu cấu hình")
            : translateUi("Thêm mẫu cấu hình")}
      </DialogTitle>
      {draft && (
        <DialogContent dividers>
          <Stack spacing={2}>
            {error && <Alert severity="warning">{error}</Alert>}
            <Stack direction={{ xs: "column", md: "row" }} spacing={1.5}>
              <TextField
                required
                label={translateUi("Tên mẫu")}
                disabled={saving}
                value={draft.label}
                onChange={(event) => onChange({ ...draft, label: event.target.value })}
                sx={{ flex: 1 }}
              />
              <TextField
                label={translateUi("Mô tả")}
                disabled={saving}
                value={draft.description}
                onChange={(event) => onChange({ ...draft, description: event.target.value })}
                sx={{ flex: 2 }}
              />
            </Stack>

            <Box
              component="fieldset"
              disabled={Boolean(conversionSource) || saving}
              sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}
            >
              <Stack spacing={2}>
                <Box>
                  <Typography variant="subtitle1" sx={{ fontWeight: 750 }}>{translateUi("Thông tin dự án và cột chung")}</Typography>
                  <Typography variant="body2" color="text.secondary">{translateUi("Tên riêng giúp người dùng hiểu đúng nghiệp vụ; cột chung quyết định vị trí trên bảng tổng hợp.")}</Typography>
                </Box>
                <Stack spacing={1}>
                  {informationFields.map((field) => {
                    const item = draft.projectFields?.find((entry) => entry.fieldId === field.id);
                    return (
                      <Card key={field.id} variant="outlined">
                        <CardContent sx={{ py: 1.5, "&:last-child": { pb: 1.5 } }}>
                          <FormControlLabel
                            control={
                              <Checkbox
                                checked={Boolean(item)}
                                onChange={(_, checked) => toggleProjectField(field, checked)}
                              />
                            }
                            label={field.label}
                          />
                          {item ? (
                            <Box
                              sx={{
                                display: "grid",
                                gridTemplateColumns: {
                                  xs: "1fr",
                                  md: "minmax(180px, 1fr) minmax(120px, .55fr) minmax(220px, 1fr)",
                                },
                                gap: 1,
                                pl: { md: 4 },
                              }}
                            >
                              <TextField
                                size="small"
                                label={translateUi("Tên trong dự án")}
                                value={item.displayLabel ?? ""}
                                onChange={(event) =>
                                  updateProjectField(field, (current) => ({
                                    ...current,
                                    displayLabel: event.target.value,
                                  }))
                                }
                              />
                              <TextField
                                size="small"
                                label={translateUi("Hậu tố")}
                                value={item.displaySuffix ?? ""}
                                onChange={(event) =>
                                  updateProjectField(field, (current) => ({
                                    ...current,
                                    displaySuffix: event.target.value,
                                  }))
                                }
                              />
                              <TextField
                                select
                                size="small"
                                label={translateUi("Vị trí trên bảng tổng hợp")}
                                value={item.summaryProjectColumnId ?? ""}
                                onChange={(event) =>
                                  updateProjectField(field, (current) => ({
                                    ...current,
                                    summaryProjectColumnId: event.target.value || undefined,
                                  }))
                                }
                              >
                                <MenuItem value="">{translateUi("Không đưa lên bảng tổng hợp")}</MenuItem>
                                {summaryColumns.map((summaryColumn) => (
                                  <MenuItem
                                    key={summaryColumn.id}
                                    value={summaryColumn.id}
                                    disabled={!summaryColumn.enabled}
                                  >
                                    {summaryColumn.label}
                                    {!summaryColumn.enabled ? translateUi(" (đang ẩn)") : ""}
                                  </MenuItem>
                                ))}
                              </TextField>
                            </Box>
                          ) : null}
                        </CardContent>
                      </Card>
                    );
                  })}
                </Stack>

                <Stack
                  direction="row"
                  sx={{ alignItems: "center", justifyContent: "space-between" }}
                >
                  <Box>
                    <Typography variant="subtitle1" sx={{ fontWeight: 750 }}>{translateUi("Chỉ tiêu theo tháng của mẫu")}</Typography>
                    <Typography variant="body2" color="text.secondary">{translateUi("Các dự án dùng mẫu sẽ kế thừa những chỉ tiêu, cột nhập và ánh xạ dưới đây.")}</Typography>
                  </Box>
                  <Button variant="outlined" startIcon={<AddRounded />} onClick={openNewDefinition}>{translateUi("Thêm chỉ tiêu")}</Button>
                </Stack>
                {!fields.length && (
                  <Alert severity="info">{translateUi("Mẫu chưa có chỉ tiêu theo tháng. Hãy thêm chỉ tiêu đầu tiên.")}</Alert>
                )}
                <Stack spacing={1}>
                  {fields.map((field) => {
                    const item = draft.fields.find((entry) => entry.fieldId === field.id);
                    if (!item) return null;
                    return (
                      <Card key={field.id} variant="outlined">
                        <CardContent sx={{ py: 1.5, "&:last-child": { pb: 1.5 } }}>
                          <Stack spacing={1.25}>
                            <Stack
                              direction="row"
                              sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}
                            >
                              <Box>
                                <Typography sx={{ fontWeight: 700 }}>
                                  {item.displayLabel || field.label}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  {semanticTypeLabel(field.semanticType)} ·{" "}
                                  {inputModeLabel(field.inputMode)}
                                </Typography>
                              </Box>
                              <Stack direction="row">
                                <Tooltip
                                  title={
                                    definitionIsShared(field.id)
                                      ? translateUi("Định nghĩa kỹ thuật này đang được mẫu khác dùng chung. Bạn vẫn có thể đổi tên và hậu tố riêng cho mẫu này.")
                                      : translateUi("Sửa kiểu dữ liệu và cách nhập")
                                  }
                                >
                                  <span>
                                    <IconButton
                                      size="small"
                                      disabled={definitionIsShared(field.id)}
                                      onClick={() => {
                                        setDefinitionError("");
                                        setDefinitionDraft(structuredClone(field));
                                      }}
                                    >
                                      <EditOutlined fontSize="small" />
                                    </IconButton>
                                  </span>
                                </Tooltip>
                                <Tooltip title={translateUi("Bỏ chỉ tiêu khỏi mẫu")}>
                                  <IconButton
                                    size="small"
                                    color="error"
                                    onClick={() => removeTemplateField(field.id)}
                                  >
                                    <DeleteOutlineRounded fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                              </Stack>
                            </Stack>
                            <Stack
                              direction={{ xs: "column", md: "row" }}
                              sx={{ gap: 1, alignItems: { md: "center" } }}
                            >
                              <TextField
                                size="small"
                                label={translateUi("Tên hiển thị")}
                                value={item.displayLabel ?? ""}
                                onChange={(event) =>
                                  updateField(field, (current) => ({
                                    ...current,
                                    displayLabel: event.target.value,
                                  }))
                                }
                              />
                              <TextField
                                size="small"
                                label={translateUi("Hậu tố")}
                                value={item.displaySuffix ?? ""}
                                onChange={(event) =>
                                  updateField(field, (current) => ({
                                    ...current,
                                    displaySuffix: event.target.value,
                                  }))
                                }
                              />
                              <TextField
                                size="small"
                                type="number"
                                label={translateUi("Dòng")}
                                value={templateFieldRowNumber(draft, field.id)}
                                onChange={(event) =>
                                  moveFieldToRow(field.id, Number(event.target.value))
                                }
                                slotProps={{ htmlInput: { min: 1 } }}
                                sx={{ minWidth: 100 }}
                              />
                              <TextField
                                select
                                size="small"
                                label={translateUi("Chỉ tiêu tổng hợp")}
                                value={item.summaryMetricId ?? ""}
                                onChange={(event) =>
                                  updateField(field, (current) => ({
                                    ...current,
                                    summaryMetricId: event.target.value || null,
                                  }))
                                }
                                sx={{ minWidth: 210 }}
                              >
                                <MenuItem value="">{translateUi("Không tổng hợp")}</MenuItem>
                                {[...state.monthlySummaryMetrics]
                                  .filter(
                                    (metric) =>
                                      (metric.enabled &&
                                        metric.semanticType === field.semanticType) ||
                                      metric.id === item.summaryMetricId,
                                  )
                                  .sort((first, second) => first.sortOrder - second.sortOrder)
                                  .map((metric) => (
                                    <MenuItem
                                      key={metric.id}
                                      value={metric.id}
                                      disabled={draft.fields.some(
                                        (candidate) =>
                                          candidate.fieldId !== field.id &&
                                          candidate.summaryMetricId === metric.id,
                                      )}
                                    >
                                      {metric.label}
                                      {!metric.enabled && translateUi(" · Ngừng chọn mới")}
                                    </MenuItem>
                                  ))}
                              </TextField>
                              <Stack direction="row" sx={{ gap: 0.5, flexWrap: "wrap" }}>
                                {state.monthlyColumns.map((column) => (
                                  <FormControlLabel
                                    key={column.id}
                                    label={column.label}
                                    control={
                                      <Checkbox
                                        size="small"
                                        checked={item.allowedColumnIds.includes(column.id)}
                                        onChange={(_, checked) =>
                                          updateField(field, (current) => ({
                                            ...current,
                                            allowedColumnIds: checked
                                              ? [...current.allowedColumnIds, column.id]
                                              : current.allowedColumnIds.filter(
                                                  (id) => id !== column.id,
                                                ),
                                          }))
                                        }
                                      />
                                    }
                                  />
                                ))}
                              </Stack>
                            </Stack>
                          </Stack>
                        </CardContent>
                      </Card>
                    );
                  })}
                </Stack>
              </Stack>
            </Box>
            <TemplateFieldDefinitionDialog
              draft={definitionDraft}
              error={definitionError}
              onChange={setDefinitionDraft}
              onClose={() => {
                setDefinitionDraft(null);
                setDefinitionError("");
              }}
              onSave={saveDefinition}
            />
          </Stack>
        </DialogContent>
      )}
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>{translateUi("Hủy")}</Button>
        <Button variant="contained" onClick={onSave} disabled={saving}>
          {saving ? translateUi("Đang chuyển…") : conversionSource ? translateUi("Tạo mẫu và chuyển dự án") : translateUi("Lưu mẫu")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function TemplateFieldDefinitionDialog({
  draft,
  error,
  onChange,
  onClose,
  onSave,
}: {
  draft: ProjectFieldDefinition | null;
  error: string;
  onChange: (draft: ProjectFieldDefinition | null) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  useI18n();
  if (!draft) return null;
  const displayModes = displayModesForField(draft.semanticType, "monthly");
  const displayModeLabels = {
    number: translateUi("Số"),
    progress: translateUi("Thanh tiến độ"),
    text: translateUi("Văn bản"),
    badge: translateUi("Nhãn"),
    richText: translateUi("Văn bản định dạng"),
    date: translateUi("Ngày"),
  } as const;
  const inputModes: Array<{ value: InputMode; label: string }> = [
    { value: "manual", label: translateUi("Nhập trực tiếp") },
    { value: "formula", label: translateUi("Tính bằng công thức") },
    { value: "fixed", label: translateUi("Giá trị cố định") },
  ];

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{draft.id ? translateUi("Sửa định nghĩa chỉ tiêu") : translateUi("Thêm chỉ tiêu cho mẫu")}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {error && <Alert severity="warning">{error}</Alert>}
          <TextField
            autoFocus
            required
            label={translateUi("Tên chỉ tiêu")}
            value={draft.label}
            onChange={(event) => onChange({ ...draft, label: event.target.value })}
          />
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
              gap: 2,
            }}
          >
            <TextField
              select
              label={translateUi("Kiểu dữ liệu")}
              value={draft.semanticType}
              onChange={(event) => {
                const semanticType = event.target.value as SemanticType;
                onChange(
                  normalizeFieldBehavior(
                    {
                      ...draft,
                      semanticType,
                      displayMode: displayModesForField(semanticType, "monthly")[0],
                    },
                    semanticType,
                    "monthly",
                  ),
                );
              }}
            >
              {semanticTypes.map((type) => (
                <MenuItem key={type} value={type}>
                  {semanticTypeLabel(type)}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label={translateUi("Cách hiển thị")}
              value={draft.displayMode}
              onChange={(event) =>
                onChange({
                  ...draft,
                  displayMode: event.target.value as ProjectFieldDefinition["displayMode"],
                })
              }
            >
              {displayModes.map((mode) => (
                <MenuItem key={mode} value={mode}>
                  {displayModeLabels[mode]}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label={translateUi("Cách nhập")}
              value={draft.inputMode}
              onChange={(event) =>
                onChange({ ...draft, inputMode: event.target.value as InputMode })
              }
            >
              {inputModes.map((mode) => (
                <MenuItem key={mode.value} value={mode.value}>
                  {mode.label}
                </MenuItem>
              ))}
            </TextField>
            {draft.semanticType === "Number" && (
              <TextField
                type="number"
                label={translateUi("Số chữ số thập phân")}
                value={draft.displayPrecision ?? 0}
                onChange={(event) =>
                  onChange({
                    ...draft,
                    displayPrecision: Math.max(0, Number(event.target.value) || 0),
                  })
                }
              />
            )}
            <TextField
              label={translateUi("Tiền tố hiển thị")}
              value={draft.prefix ?? ""}
              onChange={(event) => onChange({ ...draft, prefix: event.target.value || undefined })}
            />
            <TextField
              label={translateUi("Hậu tố hiển thị")}
              value={draft.suffix ?? ""}
              onChange={(event) => onChange({ ...draft, suffix: event.target.value || undefined })}
            />
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{translateUi("Hủy")}</Button>
        <Button variant="contained" onClick={onSave}>
          {draft.id ? translateUi("Lưu chỉ tiêu") : translateUi("Thêm vào mẫu")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function templateFieldRowNumber(template: ProjectFieldTemplate, fieldId: string) {
  const rows = [...template.monthlyLayout.rows].sort((a, b) => a.sortOrder - b.sortOrder);
  const placement = template.monthlyLayout.placements.find((item) => item.fieldId === fieldId);
  const index = rows.findIndex((row) => row.id === placement?.rowId);
  return index >= 0 ? index + 1 : 1;
}

function normalizeTemplateLayout(template: ProjectFieldTemplate) {
  const fieldIds = new Set(template.fields.map((item) => item.fieldId));
  let rows = [...template.monthlyLayout.rows].sort((a, b) => a.sortOrder - b.sortOrder);
  let placements = template.monthlyLayout.placements.filter((item) => fieldIds.has(item.fieldId));
  const placedIds = new Set(placements.map((item) => item.fieldId));

  if (fieldIds.size > 0 && rows.length === 0) {
    rows = [{ id: createClientId("template-row"), sortOrder: 10 }];
  }
  const fallbackRow = rows[0];
  if (fallbackRow) {
    template.fields.forEach((item) => {
      if (placedIds.has(item.fieldId)) return;
      placements.push({
        fieldId: item.fieldId,
        rowId: fallbackRow.id,
        sortOrder: Math.max(0, ...placements.map((entry) => entry.sortOrder)) + 10,
      });
    });
  }

  const usedRowIds = new Set(placements.map((item) => item.rowId));
  rows = rows
    .filter((row) => usedRowIds.has(row.id))
    .map((row, index) => ({ ...row, sortOrder: (index + 1) * 10 }));
  placements = placements.map((item, index) => ({ ...item, sortOrder: (index + 1) * 10 }));
  return { rows, placements };
}
