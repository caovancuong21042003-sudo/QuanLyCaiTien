import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import DragIndicatorRounded from "@mui/icons-material/DragIndicatorRounded";
import MoreHorizRounded from "@mui/icons-material/MoreHorizRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import FunctionsRounded from "@mui/icons-material/FunctionsRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import VisibilityOffRounded from "@mui/icons-material/VisibilityOffRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import type {
  DisplayMode,
  InputMode,
  KkvState,
  ProjectFieldConfig,
  ProjectFieldDefinition,
  SemanticType,
} from "../../domain/types";
import {
  effectiveProjectField,
  formatFieldValue,
  effectiveProjectSummaryColumn,
  projectFieldConfig,
  projectFieldDefinitionsForProject,
  projectFieldsForProject,
} from "../../domain/metadata";
import { displayModesForField, normalizeFieldBehavior } from "../../domain/field-behavior";
import { createClientId } from "../../utils/id";
import { isProjectOwnedField } from "../../domain/field-ownership";
import { createTechnicalCode } from "../../utils/technical-code";
import { displayModeLabel, inputModeLabel } from "../../domain/field-labels";
import { useToast } from "../../context/toast-context";
import { dependentFormulaLabels as findDependentFormulaLabels } from "../../domain/field-deletion";
import { TypedFieldInput } from "../dynamic-fields/TypedFieldInput";
import { FieldValueDisplay } from "../dynamic-fields/FieldValueDisplay";
import { RichTextEditor } from "../rich-text/RichTextEditor";
import { translateUi } from "../../i18n/ui-translate";
import { useI18n } from "../../i18n/i18n-context";

type UpdateKkvState = (updater: (state: KkvState) => KkvState) => void;

const semanticOptions: { value: SemanticType; label: string }[] = [
  { value: "Number", label: "Số" },
  { value: "Text", label: "Văn bản" },
  { value: "Date", label: "Ngày" },
  { value: "Boolean", label: "Có / Không" },
];

export function ProjectFieldManagerDrawer({
  open,
  state,
  projectId,
  updateState,
  onClose,
  onAdded,
  onConfigureFormula,
}: {
  open: boolean;
  state: KkvState;
  projectId: string;
  updateState: UpdateKkvState;
  onClose: () => void;
  onAdded: (fieldId: string, inputMode: InputMode) => void;
  onConfigureFormula: (fieldId: string) => void;
}) {
  useI18n();
  const { showToast } = useToast();
  const [tab, setTab] = useState<"active" | "inactive" | "custom">("active");
  const [editingFieldId, setEditingFieldId] = useState("");
  const [showMobileDetails, setShowMobileDetails] = useState(false);
  const [query, setQuery] = useState("");
  const [label, setLabel] = useState("");
  const [semanticType, setSemanticType] = useState<SemanticType>("Number");
  const [displayMode, setDisplayMode] = useState<DisplayMode>("number");
  const [inputMode, setInputMode] = useState<InputMode>("manual");
  const [suffix, setSuffix] = useState("");
  const [displayPrecision, setDisplayPrecision] = useState(2);
  const [summaryProjectColumnId, setSummaryProjectColumnId] = useState("");
  const [error, setError] = useState("");
  const [deleteFieldId, setDeleteFieldId] = useState("");
  const [orderMenu, setOrderMenu] = useState<{ anchor: HTMLElement; fieldId: string } | null>(null);
  const [draggedFieldId, setDraggedFieldId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    fieldId: string;
    position: "before" | "after";
  } | null>(null);
  const activeListRef = useRef<HTMLDivElement>(null);
  const scrollSpeed = useRef(0);

  useEffect(() => {
    setOrderMenu(null);
    setDraggedFieldId(null);
    setDropTarget(null);
    if (!open) return;
    setTab("active");
    setEditingFieldId("");
    setShowMobileDetails(false);
    setQuery("");
    setSuffix("");
    setDisplayPrecision(2);
    setError("");
    setDeleteFieldId("");
  }, [open, projectId]);
  useEffect(() => {
    if (!draggedFieldId || !open || tab !== "active") return;
    let frame: number;
    const scroll = () => {
      if (scrollSpeed.current && activeListRef.current) {
        activeListRef.current.scrollTop += scrollSpeed.current;
      }
      frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);
    return () => {
      cancelAnimationFrame(frame);
      scrollSpeed.current = 0;
    };
  }, [draggedFieldId, open, tab]);
  const project = state.projects.find((candidate) => candidate.id === projectId);
  const allProjectFields = projectFieldDefinitionsForProject(state, projectId);
  const summaryColumns = [...state.summaryProjectColumns].sort(
    (first, second) => first.sortOrder - second.sortOrder,
  );
  const activeFields = projectFieldsForProject(state, projectId);
  const selectedField = activeFields.find((item) => item.id === editingFieldId);
  const field = selectedField ?? activeFields[0];
  const mobileDetailsOpen = showMobileDetails && Boolean(selectedField);
  const config = field ? projectFieldConfig(state, projectId, field.id) : undefined;
  const hasDisplayOverrides =
    config?.visible !== undefined ||
    config?.displayLabel !== undefined ||
    config?.displaySuffix !== undefined ||
    config?.summaryProjectColumnId !== undefined;
  const orderMenuIndex = activeFields.findIndex((item) => item.id === orderMenu?.fieldId);
  const inherited = field ? !isProjectOwnedField(field, projectId) : false;
  const deletedFields = state.fieldDefinitions
    .filter(
      (field) =>
        field.scope === "project" && field.deletedAt && isProjectOwnedField(field, projectId),
    )
    .sort((first, second) => first.sortOrder - second.sortOrder);
  const inactiveFields = useMemo(() => {
    const keyword = query.trim().toLocaleLowerCase("vi");
    const activeIds = new Set(activeFields.map((field) => field.id));
    const hiddenFields = allProjectFields
      .filter((field) => !activeIds.has(field.id))
      .map((field) => effectiveProjectField(state, projectId, field));
    return [...hiddenFields, ...deletedFields].filter((field) => {
      return !keyword || `${field.label} ${field.id}`.toLocaleLowerCase("vi").includes(keyword);
    });
  }, [activeFields, allProjectFields, deletedFields, projectId, query, state]);
  const deleteField = state.fieldDefinitions.find((field) => field.id === deleteFieldId);
  const deleteFieldIsPrivate = deleteField ? isProjectOwnedField(deleteField, projectId) : false;

  const dependentFormulaLabels = useMemo(() => {
    if (!deleteFieldId) return [];
    return findDependentFormulaLabels(state, deleteFieldId, projectId);
  }, [deleteFieldId, projectId, state]);

  const selectField = (fieldId: string) => {
    setEditingFieldId(fieldId);
    setShowMobileDetails(true);
  };

  const updateActiveConfig = (fieldId: string, patch: Partial<ProjectFieldConfig>) => {
    updateState((current) => {
      const existing = current.projectFieldConfigs.find(
        (config) => config.projectId === projectId && config.fieldId === fieldId,
      );
      const nextConfigs = current.projectFieldConfigs;
      const saved = { projectId, fieldId, ...existing, ...patch };
      return {
        ...current,
        projectFieldConfigs: existing
          ? nextConfigs.map((config) =>
              config.projectId === projectId && config.fieldId === fieldId ? saved : config,
            )
          : [...nextConfigs, saved],
      };
    });
  };

  const updatePrivateDefinition = (
    field: ProjectFieldDefinition,
    patch: Partial<ProjectFieldDefinition>,
  ) => {
    if (!isProjectOwnedField(field, projectId)) return;
    updateState((current) => {
      const clearFormula = patch.inputMode != null && patch.inputMode !== "formula";
      return {
        ...current,
        fieldDefinitions: current.fieldDefinitions.map((candidate) =>
          candidate.id === field.id
            ? normalizeFieldBehavior({
                ...candidate,
                ...patch,
                ownerType: "project",
                ownerId: projectId,
                scope: "project",
                formula: clearFormula ? undefined : candidate.formula,
                columnFormulas: clearFormula ? undefined : candidate.columnFormulas,
              })
            : candidate,
        ),
        projectFormulaOverrides: clearFormula
          ? current.projectFormulaOverrides.filter(
              (override) => !(override.projectId === projectId && override.fieldId === field.id),
            )
          : current.projectFormulaOverrides,
      };
    });
  };

  const confirmDeleteField = () => {
    if (!deleteField || !deleteFieldIsPrivate) return;
    if (dependentFormulaLabels.length > 0) return;

    updateState((current) => ({
      ...current,
      fieldDefinitions: current.fieldDefinitions.map((field) =>
        field.id === deleteField.id ? { ...field, deletedAt: new Date().toISOString() } : field,
      ),
    }));
    showToast(translateUi(`Đã xóa “${deleteField.label}”. Có thể khôi phục trong tab Không sử dụng.`));
    setDeleteFieldId("");
    setEditingFieldId("");
  };

  const restoreDeletedField = (field: ProjectFieldDefinition) => {
    updateState((current) => ({
      ...current,
      fieldDefinitions: current.fieldDefinitions.map((candidate) =>
        candidate.id === field.id ? { ...candidate, deletedAt: undefined } : candidate,
      ),
      projectFieldConfigs: current.projectFieldConfigs.map((config) =>
        config.projectId === projectId && config.fieldId === field.id && config.visible === false
          ? { ...config, visible: true }
          : config,
      ),
    }));
    showToast(translateUi(`Đã khôi phục “${field.label}”.`));
    setTab("active");
    selectField(field.id);
  };

  const reorderActiveField = (fieldId: string, targetId: string, position: "before" | "after") => {
    if (fieldId === targetId) return;
    if (field && !selectedField) setEditingFieldId(field.id);
    updateState((current) => {
      const original = projectFieldsForProject(current, projectId).map((item) => item.id);
      if (!original.includes(fieldId) || !original.includes(targetId)) return current;
      const reordered = original.filter((id) => id !== fieldId);
      reordered.splice(reordered.indexOf(targetId) + (position === "after" ? 1 : 0), 0, fieldId);
      if (reordered.every((id, index) => id === original[index])) return current;
      const orderById = new Map(reordered.map((id, index) => [id, (index + 1) * 10]));
      const configs = [...current.projectFieldConfigs];
      for (const [id, sortOrder] of orderById) {
        const existingIndex = configs.findIndex(
          (config) => config.projectId === projectId && config.fieldId === id,
        );
        if (existingIndex >= 0) {
          configs[existingIndex] = { ...configs[existingIndex], sortOrder };
        } else {
          configs.push({ projectId, fieldId: id, sortOrder });
        }
      }
      return { ...current, projectFieldConfigs: configs };
    });
  };

  const clearFieldDrag = () => {
    scrollSpeed.current = 0;
    setDraggedFieldId(null);
    setDropTarget(null);
  };

  const getDropPosition = (event: DragEvent): "before" | "after" => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return event.clientY < bounds.top + bounds.height / 2 ? "before" : "after";
  };

  const dropActiveField = (event: DragEvent, targetId: string, position: "before" | "after") => {
    if (!draggedFieldId) return;
    event.preventDefault();
    event.stopPropagation();
    reorderActiveField(draggedFieldId, targetId, position);
    clearFieldDrag();
  };

  const addFromLibrary = (field: ProjectFieldDefinition) => {
    updateState((current) => {
      const existing = current.projectFieldConfigs.find(
        (config) => config.projectId === projectId && config.fieldId === field.id,
      );
      const maxOrder = Math.max(
        0,
        ...projectFieldsForProject(current, projectId).map((item) => item.sortOrder),
      );
      const next: ProjectFieldConfig = {
        projectId,
        fieldId: field.id,
        visible: true,
        sortOrder: maxOrder + 10,
        displayLabel: existing?.displayLabel,
        displaySuffix: existing?.displaySuffix,
        summaryProjectColumnId: existing?.summaryProjectColumnId,
      };
      return {
        ...current,
        projectFieldConfigs: existing
          ? current.projectFieldConfigs.map((config) => (config === existing ? next : config))
          : [...current.projectFieldConfigs, next],
      };
    });
    showToast(translateUi(`Đã thêm “${field.label}” vào dự án.`));
    setError("");
    setTab("active");
    selectField(field.id);
    onAdded(field.id, field.inputMode);
  };

  const createPrivateField = () => {
    const normalizedLabel = label.trim();
    if (!normalizedLabel) {
      setError(translateUi("Tên chỉ tiêu không được để trống."));
      return;
    }
    if (inputMode === "formula" && semanticType !== "Number") {
      setError(translateUi("Chỉ tiêu tự tính hiện chỉ hỗ trợ kiểu Số."));
      return;
    }

    const createdCode = createTechnicalCode(
      `${project?.name ?? "project"} ${normalizedLabel}`,
      state.fieldDefinitions.map((field) => field.code),
    );
    const createdFieldId = createClientId("project-field");
    updateState((current) => {
      const sortOrder =
        Math.max(
          0,
          ...projectFieldsForProject(current, projectId).map((item) => item.sortOrder),
        ) + 10;
      const definition = normalizeFieldBehavior({
        id: createdFieldId,
        code: createdCode,
        label: normalizedLabel,
        scope: "project" as const,
        ownerType: "project" as const,
        ownerId: projectId,
        columnType: "standalone" as const,
        semanticType,
        displayMode,
        displayPrecision: semanticType === "Number" ? displayPrecision : undefined,
        suffix: suffix.trim() || undefined,
        inputMode,
        rowIndex: 2,
        sortOrder,
        errorPolicy: { useDefaultValue: false, defaultValue: 0 },
      });
      const configs = current.projectFieldConfigs;
      return {
        ...current,
        fieldDefinitions: [...current.fieldDefinitions, definition],
        projectFieldConfigs: [
          ...configs,
          {
            projectId,
            fieldId: createdFieldId,
            visible: true,
            sortOrder,
            displayLabel: normalizedLabel,
            summaryProjectColumnId: summaryProjectColumnId || undefined,
          },
        ],
      };
    });
    showToast(
      inputMode === "formula"
        ? translateUi(`Đã tạo “${normalizedLabel}”. Hãy cấu hình công thức cho chỉ tiêu này trong Trình tạo công thức.`)
        : translateUi(`Đã tạo “${normalizedLabel}”. Bạn có thể nhập giá trị ngay trên dự án.`),
    );
    setError("");
    setLabel("");
    setSuffix("");
    setDisplayPrecision(2);
    setSummaryProjectColumnId("");
    setTab("active");
    selectField(createdFieldId);
    onAdded(createdFieldId, inputMode);
  };

  const resetToTemplate = (fieldId: string) => {
    updateState((current) => ({
      ...current,
      projectFieldConfigs: current.projectFieldConfigs.flatMap((config) => {
        if (config.projectId !== projectId || config.fieldId !== fieldId) return [config];
        return config.sortOrder === undefined
          ? []
          : [{ projectId, fieldId, sortOrder: config.sortOrder }];
      }),
      projectFormulaOverrides: current.projectFormulaOverrides.filter(
        (override) => !(override.projectId === projectId && override.fieldId === fieldId),
      ),
    }));
    showToast(translateUi("Đã khôi phục tên, hậu tố, vị trí và công thức theo mẫu."));
  };

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        fullWidth
        maxWidth="lg"
        aria-labelledby="project-field-manager-title"
        slotProps={{
          paper: {
            sx: {
              m: { xs: 1, sm: 3 },
              width: { xs: "calc(100% - 16px)", sm: "calc(100% - 48px)" },
              height: { xs: "calc(100dvh - 16px)", sm: "min(860px, calc(100dvh - 48px))" },
              maxHeight: { xs: "calc(100dvh - 16px)", sm: "calc(100dvh - 48px)" },
              overflow: "hidden",
              borderRadius: 3,
            },
          },
        }}
      >
        <Stack sx={{ height: "100%", minHeight: 0 }}>
          <Stack
            direction="row"
            sx={{ p: { xs: 2, sm: 3 }, pb: 2, gap: 2, alignItems: "flex-start" }}
          >
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography id="project-field-manager-title" variant="h5" sx={{ fontWeight: 750 }}>{translateUi("Quản lý chỉ tiêu dự án")}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {project?.name}
              </Typography>
              <Stack direction="row" sx={{ gap: 1, mt: 1.5, flexWrap: "wrap" }}>
                <Chip
                  size="small"
                  color="primary"
                  variant="outlined"
                  label={translateUi(`${activeFields.length} chỉ tiêu đang dùng`)}
                />
                <Chip
                  size="small"
                  variant="outlined"
                  label={
                    state.projectFieldTemplates.find((item) => item.id === project?.templateId)
                      ?.label ?? translateUi("Tự cấu hình")
                  }
                />
              </Stack>
            </Box>
            <IconButton aria-label={translateUi("Đóng quản lý chỉ tiêu")} onClick={onClose}>
              <CloseRounded />
            </IconButton>
          </Stack>

          <Tabs
            value={tab}
            onChange={(_, value) => {
              setOrderMenu(null);
              clearFieldDrag();
              setTab(value);
            }}
            variant="scrollable"
            scrollButtons="auto"
            allowScrollButtonsMobile
            sx={{ px: { xs: 1, sm: 3 }, borderBottom: 1, borderColor: "divider" }}
          >
            <Tab value="active" label={translateUi("Đang sử dụng")} />
            <Tab value="inactive" label={translateUi("Không sử dụng")} />
            <Tab value="custom" label={translateUi("Tạo chỉ tiêu riêng")} />
          </Tabs>

          <Box
            sx={{
              flex: 1,
              minHeight: 0,
              overflow: tab === "active" ? "hidden" : "auto",
              p: { xs: 2, sm: 3 },
              bgcolor: "grey.50",
            }}
          >
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: "minmax(0, 1fr)",
                height: tab === "active" ? "100%" : undefined,
                gridTemplateRows:
                  tab === "active" ? (error ? "auto minmax(0, 1fr)" : "minmax(0, 1fr)") : undefined,
                gap: 2,
                alignItems: "start",
              }}
            >
              {error && (
                <Alert
                  severity="warning"
                  onClose={() => setError("")}
                  sx={{ gridColumn: "1 / -1" }}
                >
                  {error}
                </Alert>
              )}
              {tab === "active" ? (
                !activeFields.length ? (
                  <Alert severity="info">{translateUi("Dự án chưa có chỉ tiêu. Hãy chọn mẫu có sẵn hoặc tạo chỉ tiêu riêng.")}</Alert>
                ) : (
                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns: {
                        xs: "minmax(0, 1fr)",
                        md: "minmax(240px, 1fr) minmax(0, 2fr)",
                      },
                      gridTemplateRows: "minmax(0, 1fr)",
                      gap: 2,
                      alignSelf: "stretch",
                      minHeight: 0,
                    }}
                  >
                    <Paper
                      ref={activeListRef}
                      variant="outlined"
                      aria-label={translateUi("Danh sách chỉ tiêu đang sử dụng")}
                      onDragOver={(event) => {
                        if (!draggedFieldId) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = "move";
                        const bounds = event.currentTarget.getBoundingClientRect();
                        const edge = Math.min(48, bounds.height / 2);
                        const distanceFromTop = event.clientY - bounds.top;
                        const distanceFromBottom = bounds.bottom - event.clientY;
                        scrollSpeed.current =
                          distanceFromTop < edge ? -10 : distanceFromBottom < edge ? 10 : 0;
                        if (event.target === event.currentTarget) {
                          setDropTarget({
                            fieldId: activeFields[activeFields.length - 1].id,
                            position: "after",
                          });
                        }
                      }}
                      onDragLeave={(event) => {
                        if (
                          event.relatedTarget instanceof Node &&
                          event.currentTarget.contains(event.relatedTarget)
                        )
                          return;
                        scrollSpeed.current = 0;
                        setDropTarget(null);
                      }}
                      onDrop={(event) =>
                        dropActiveField(event, activeFields[activeFields.length - 1].id, "after")
                      }
                      sx={{
                        display: { xs: mobileDetailsOpen ? "none" : "block", md: "block" },
                        overflowY: "auto",
                        borderRadius: 2,
                      }}
                    >
                      {activeFields.map((item, index) => {
                        const selected = field?.id === item.id;
                        const dropPosition =
                          dropTarget?.fieldId === item.id ? dropTarget.position : null;
                        const mappedColumnId = effectiveProjectSummaryColumn(
                          state,
                          projectId,
                          item.id,
                        );
                        const mappedColumn = summaryColumns.find(({ id }) => id === mappedColumnId);
                        return (
                          <Stack
                            key={item.id}
                            direction="row"
                            alignItems="center"
                            onDragOver={(event) => {
                              if (!draggedFieldId) return;
                              const position = getDropPosition(event);
                              setDropTarget((current) =>
                                current?.fieldId === item.id && current.position === position
                                  ? current
                                  : { fieldId: item.id, position },
                              );
                            }}
                            onDrop={(event) =>
                              dropActiveField(event, item.id, getDropPosition(event))
                            }
                            sx={{
                              position: "relative",
                              borderBottom: index < activeFields.length - 1 ? 1 : 0,
                              borderColor: "divider",
                              bgcolor: selected ? "action.selected" : undefined,
                              borderLeft: 3,
                              borderLeftColor: selected ? "primary.main" : "transparent",
                              opacity: draggedFieldId === item.id ? 0.5 : 1,
                              pr: 1,
                              ...(dropPosition &&
                                draggedFieldId !== item.id && {
                                  "&::after": {
                                    content: '""',
                                    position: "absolute",
                                    left: 0,
                                    right: 0,
                                    [dropPosition === "before" ? "top" : "bottom"]: 0,
                                    height: 3,
                                    bgcolor: "primary.main",
                                    pointerEvents: "none",
                                  },
                                }),
                            }}
                          >
                            {activeFields.length > 1 && (
                              <Box
                                component="span"
                                draggable
                                aria-hidden="true"
                                onDragStart={(event) => {
                                  event.dataTransfer.effectAllowed = "move";
                                  event.dataTransfer.setData("text/project-indicator-id", item.id);
                                  setDraggedFieldId(item.id);
                                }}
                                onDragEnd={clearFieldDrag}
                                sx={{
                                  display: "grid",
                                  placeItems: "center",
                                  alignSelf: "stretch",
                                  width: 28,
                                  flexShrink: 0,
                                  color: "text.secondary",
                                  cursor: "grab",
                                  "&:active": { cursor: "grabbing" },
                                }}
                              >
                                <DragIndicatorRounded fontSize="small" />
                              </Box>
                            )}
                            <ButtonBase
                              aria-pressed={selected}
                              onClick={() => selectField(item.id)}
                              sx={{
                                flex: 1,
                                minWidth: 0,
                                display: "block",
                                textAlign: "left",
                                overflowWrap: "anywhere",
                                p: 1.5,
                                "&:hover, &.Mui-focusVisible": { bgcolor: "action.hover" },
                              }}
                            >
                              <Typography
                                component="span"
                                variant="body2"
                                sx={{ display: "block", fontWeight: 750 }}
                              >
                                {item.label}
                              </Typography>
                              <Typography
                                component="span"
                                variant="caption"
                                color="text.secondary"
                                sx={{ display: "block" }}
                              >
                                {isProjectOwnedField(item, projectId)
                                  ? translateUi("Chỉ tiêu riêng")
                                  : translateUi("Theo mẫu")}
                                {mappedColumn &&
                                  translateUi(` · ${mappedColumn.label}${mappedColumn.enabled ? "" : " (đang ẩn)"}`)}
                              </Typography>
                            </ButtonBase>
                            {activeFields.length > 1 && (
                              <IconButton
                                size="small"
                                aria-label={translateUi(`Sắp xếp ${item.label}`)}
                                aria-haspopup="menu"
                                aria-expanded={orderMenu?.fieldId === item.id}
                                onClick={(event) =>
                                  setOrderMenu({ anchor: event.currentTarget, fieldId: item.id })
                                }
                              >
                                <MoreHorizRounded fontSize="small" />
                              </IconButton>
                            )}
                          </Stack>
                        );
                      })}
                    </Paper>
                    <Menu
                      anchorEl={orderMenu?.anchor}
                      open={orderMenuIndex >= 0}
                      onClose={() => setOrderMenu(null)}
                    >
                      <MenuItem
                        disabled={orderMenuIndex <= 0}
                        onClick={() => {
                          if (orderMenu && orderMenuIndex > 0) {
                            reorderActiveField(
                              orderMenu.fieldId,
                              activeFields[orderMenuIndex - 1].id,
                              "before",
                            );
                          }
                          setOrderMenu(null);
                        }}
                      >{translateUi("Đưa lên trên")}</MenuItem>
                      <MenuItem
                        disabled={orderMenuIndex < 0 || orderMenuIndex >= activeFields.length - 1}
                        onClick={() => {
                          if (orderMenu && orderMenuIndex < activeFields.length - 1) {
                            reorderActiveField(
                              orderMenu.fieldId,
                              activeFields[orderMenuIndex + 1].id,
                              "after",
                            );
                          }
                          setOrderMenu(null);
                        }}
                      >{translateUi("Đưa xuống dưới")}</MenuItem>
                    </Menu>
                    {field && (
                      <Paper
                        key={field.id}
                        variant="outlined"
                        sx={{
                          display: { xs: mobileDetailsOpen ? "block" : "none", md: "block" },
                          overflowY: "auto",
                          p: 2,
                          borderRadius: 2,
                        }}
                      >
                        <Button
                          size="small"
                          startIcon={<ArrowBackRounded />}
                          onClick={() => setShowMobileDetails(false)}
                          sx={{ display: { md: "none" }, mb: 1 }}
                        >{translateUi("Về danh sách")}</Button>
                        <Typography
                          component="h2"
                          variant="subtitle1"
                          sx={{ fontWeight: 750, mb: 1.25, overflowWrap: "anywhere" }}
                        >
                          {field.label}
                        </Typography>
                        <Stack spacing={1.25}>
                          <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap" }}>
                            <Chip
                              size="small"
                              color={
                                !inherited
                                  ? "secondary"
                                  : hasDisplayOverrides
                                    ? "warning"
                                    : "default"
                              }
                              label={
                                !inherited
                                  ? translateUi("Chỉ tiêu riêng của dự án")
                                  : hasDisplayOverrides
                                    ? translateUi("Đã tùy chỉnh so với mẫu")
                                    : translateUi("Theo mẫu")
                              }
                            />
                            <Chip
                              size="small"
                              variant="outlined"
                              label={inputModeLabel(field.inputMode)}
                            />
                          </Stack>
                          <TextField
                            size="small"
                            label={translateUi("Tên hiển thị trong dự án")}
                            value={config?.displayLabel ?? field.label}
                            onChange={(event) =>
                              updateActiveConfig(field.id, {
                                displayLabel: event.target.value,
                              })
                            }
                          />
                          <TextField
                            select
                            size="small"
                            label={translateUi("Vị trí trên bảng tổng hợp")}
                            value={effectiveProjectSummaryColumn(state, projectId, field.id) ?? ""}
                            onChange={(event) =>
                              updateActiveConfig(field.id, {
                                summaryProjectColumnId: event.target.value || null,
                              })
                            }
                          >
                            <MenuItem value="">{translateUi("Không đưa lên bảng tổng hợp")}</MenuItem>
                            {summaryColumns.map((candidate) => (
                              <MenuItem
                                key={candidate.id}
                                value={candidate.id}
                                disabled={!candidate.enabled}
                              >
                                {candidate.label}
                                {!candidate.enabled ? translateUi(" (đang ẩn)") : ""}
                              </MenuItem>
                            ))}
                          </TextField>
                          <Box
                            sx={{
                              display: "grid",
                              gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                              gap: 1.25,
                            }}
                          >
                            <TextField
                              select
                              size="small"
                              label={translateUi("Kiểu dữ liệu")}
                              value={field.semanticType}
                              disabled={inherited}
                              helperText={
                                !inherited
                                  ? translateUi("Có thể thay đổi vì đây là chỉ tiêu riêng.")
                                  : translateUi("Kiểu dữ liệu do mẫu quản lý.")
                              }
                              onChange={(event) => {
                                const nextType = event.target.value as SemanticType;
                                updatePrivateDefinition(field, {
                                  semanticType: nextType,
                                  displayMode: displayModesForField(nextType, "project")[0],
                                  inputMode:
                                    field.inputMode === "formula" && nextType !== "Number"
                                      ? "manual"
                                      : field.inputMode,
                                });
                              }}
                            >
                              {semanticOptions.map((option) => (
                                <MenuItem key={option.value} value={option.value}>
                                  {translateUi(option.label)}
                                </MenuItem>
                              ))}
                            </TextField>
                            <TextField
                              select
                              size="small"
                              label={translateUi("Cách hiển thị")}
                              value={field.displayMode}
                              disabled={inherited}
                              onChange={(event) =>
                                updatePrivateDefinition(field, {
                                  displayMode: event.target
                                    .value as ProjectFieldDefinition["displayMode"],
                                })
                              }
                            >
                              {displayModesForField(field.semanticType, "project").map((mode) => (
                                <MenuItem key={mode} value={mode}>
                                  {displayModeLabel(mode)}
                                </MenuItem>
                              ))}
                            </TextField>
                            <TextField
                              select
                              size="small"
                              label={translateUi("Cách nhập")}
                              value={field.inputMode}
                              disabled={inherited}
                              onChange={(event) =>
                                updatePrivateDefinition(field, {
                                  inputMode: event.target.value as InputMode,
                                })
                              }
                            >
                              <MenuItem value="manual">{translateUi("Nhập tay")}</MenuItem>
                              <MenuItem value="formula" disabled={field.semanticType !== "Number"}>{translateUi("Tự tính bằng công thức")}</MenuItem>
                            </TextField>
                            <TextField
                              size="small"
                              type="number"
                              label={translateUi("Số chữ số thập phân")}
                              value={field.displayPrecision ?? 0}
                              disabled={inherited || field.semanticType !== "Number"}
                              slotProps={{ htmlInput: { min: 0, max: 8, step: 1 } }}
                              onChange={(event) =>
                                updatePrivateDefinition(field, {
                                  displayPrecision: Math.min(
                                    8,
                                    Math.max(0, Number(event.target.value) || 0),
                                  ),
                                })
                              }
                            />
                          </Box>

                          {field.inputMode === "formula" && (
                            <Button
                              size="small"
                              variant="outlined"
                              startIcon={<FunctionsRounded />}
                              onClick={() => onConfigureFormula(field.id)}
                              sx={{ alignSelf: "flex-start" }}
                            >{translateUi("Cấu hình công thức")}</Button>
                          )}

                          <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 1 }}>
                            <Button
                              size="small"
                              color="warning"
                              startIcon={<VisibilityOffRounded />}
                              onClick={() => {
                                updateActiveConfig(field.id, {
                                  visible: false,
                                  summaryProjectColumnId: null,
                                });
                                setEditingFieldId("");
                              }}
                            >{translateUi("Ẩn khỏi dự án")}</Button>
                            {!inherited && (
                              <Button
                                size="small"
                                color="error"
                                startIcon={<DeleteOutlineRounded />}
                                onClick={() => setDeleteFieldId(field.id)}
                              >{translateUi("Xóa chỉ tiêu")}</Button>
                            )}
                            {inherited && hasDisplayOverrides && (
                              <Button size="small" onClick={() => resetToTemplate(field.id)}>{translateUi("Khôi phục theo mẫu")}</Button>
                            )}
                          </Stack>
                        </Stack>
                      </Paper>
                    )}
                  </Box>
                )
              ) : tab === "inactive" ? (
                <>
                  <TextField
                    size="small"
                    label={translateUi("Tìm chỉ tiêu")}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={translateUi("Nhập tên chỉ tiêu")}
                    slotProps={{
                      input: {
                        startAdornment: (
                          <InputAdornment position="start">
                            <SearchRounded fontSize="small" />
                          </InputAdornment>
                        ),
                      },
                    }}
                  />
                  {!inactiveFields.length ? (
                    <Alert severity="info">
                      {query.trim()
                        ? translateUi("Không tìm thấy chỉ tiêu phù hợp.")
                        : translateUi("Chưa có chỉ tiêu nào trong mục này.")}
                    </Alert>
                  ) : (
                    inactiveFields.map((field) => (
                      <Paper
                        key={field.id}
                        variant="outlined"
                        sx={{ p: 1.5, display: "flex", gap: 1.5, alignItems: "center" }}
                      >
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <Typography variant="body2" sx={{ fontWeight: 750 }}>
                            {field.label}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {field.inputMode === "formula" ? translateUi("Tự tính") : translateUi("Nhập tay")}
                            {field.suffix ? ` · ${field.suffix}` : ""}
                          </Typography>
                        </Box>
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<AddRounded />}
                          onClick={() =>
                            field.deletedAt ? restoreDeletedField(field) : addFromLibrary(field)
                          }
                        >{translateUi("Đưa lại vào dự án")}</Button>
                        {!field.deletedAt && isProjectOwnedField(field, projectId) && (
                          <Button
                            size="small"
                            color="error"
                            onClick={() => setDeleteFieldId(field.id)}
                          >{translateUi("Xóa")}</Button>
                        )}
                      </Paper>
                    ))
                  )}
                </>
              ) : (
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: {
                      xs: "minmax(0, 1fr)",
                      md: "minmax(0, 1fr) minmax(0, 1fr)",
                    },
                    gap: 3,
                    alignItems: "start",
                  }}
                >
                  <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 2 }}>
                    <Stack spacing={2.5}>
                      <Box>
                        <Typography variant="h6">{translateUi("Thông tin chỉ tiêu mới")}</Typography>
                        <Typography variant="body2" color="text.secondary">{translateUi("Đặt tên, chọn kiểu dữ liệu và cách hiển thị.")}</Typography>
                      </Box>
                      <TextField
                        autoFocus
                        required
                        label={translateUi("Tên chỉ tiêu")}
                        value={label}
                        onChange={(event) => setLabel(event.target.value)}
                        placeholder={translateUi("Ví dụ: Chi phí vật liệu sau cải thiện")}
                      />
                      <Box
                        sx={{
                          display: "grid",
                          gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                          gap: 1.5,
                        }}
                      >
                        <TextField
                          select
                          label={translateUi("Kiểu dữ liệu")}
                          value={semanticType}
                          onChange={(event) => {
                            const nextType = event.target.value as SemanticType;
                            setSemanticType(nextType);
                            setDisplayMode(displayModesForField(nextType, "project")[0]);
                            if (nextType !== "Number") setInputMode("manual");
                          }}
                        >
                          {semanticOptions.map((option) => (
                            <MenuItem key={option.value} value={option.value}>
                              {translateUi(option.label)}
                            </MenuItem>
                          ))}
                        </TextField>
                        <TextField
                          select
                          label={translateUi("Định dạng hiển thị")}
                          value={displayMode}
                          onChange={(event) => setDisplayMode(event.target.value as DisplayMode)}
                          helperText={
                            displayMode === "richText"
                              ? translateUi("Nhập văn bản có định dạng: in đậm, danh sách, đoạn văn…")
                              : undefined
                          }
                        >
                          {displayModesForField(semanticType, "project").map((mode) => (
                            <MenuItem key={mode} value={mode}>
                              {displayModeLabel(mode)}
                            </MenuItem>
                          ))}
                        </TextField>
                        <TextField
                          select
                          label={translateUi("Cách nhập")}
                          value={inputMode}
                          onChange={(event) => setInputMode(event.target.value as InputMode)}
                        >
                          <MenuItem value="manual">{translateUi("Nhập tay")}</MenuItem>
                          <MenuItem value="formula" disabled={semanticType !== "Number"}>{translateUi("Tự tính bằng công thức")}</MenuItem>
                        </TextField>
                        {semanticType === "Number" && (
                          <>
                            <TextField
                              label={translateUi("Hậu tố / đơn vị")}
                              value={suffix}
                              onChange={(event) => setSuffix(event.target.value)}
                              placeholder={translateUi("Ví dụ: USD/kWh, %, giờ")}
                            />
                            <TextField
                              type="number"
                              label={translateUi("Số chữ số thập phân")}
                              value={displayPrecision}
                              slotProps={{ htmlInput: { min: 0, max: 8, step: 1 } }}
                              onChange={(event) =>
                                setDisplayPrecision(
                                  Math.min(8, Math.max(0, Math.trunc(Number(event.target.value) || 0))),
                                )
                              }
                            />
                          </>
                        )}
                        <TextField
                          select
                          label={translateUi("Vị trí trên bảng tổng hợp")}
                          value={summaryProjectColumnId}
                          onChange={(event) => setSummaryProjectColumnId(event.target.value)}
                          sx={{ gridColumn: { sm: "1 / -1" } }}
                        >
                          <MenuItem value="">{translateUi("Chưa đưa lên bảng tổng hợp")}</MenuItem>
                          {summaryColumns.map((field) => (
                            <MenuItem key={field.id} value={field.id} disabled={!field.enabled}>
                              {field.label}
                              {!field.enabled ? translateUi(" (đang ẩn)") : ""}
                            </MenuItem>
                          ))}
                        </TextField>
                      </Box>
                      <Button
                        variant="contained"
                        startIcon={<AddRounded />}
                        onClick={createPrivateField}
                        sx={{ alignSelf: "flex-start" }}
                      >{translateUi("Tạo và thêm vào dự án")}</Button>
                    </Stack>
                  </Paper>
                  <Box sx={{ minWidth: 0, position: { md: "sticky" }, top: 0 }}>
                    <PrivateFieldPreview
                      key={`${semanticType}:${displayMode}:${inputMode}`}
                      label={label}
                      semanticType={semanticType}
                      displayMode={displayMode}
                      inputMode={inputMode}
                    />
                  </Box>
                </Box>
              )}
            </Box>
          </Box>

          <Box
            sx={{
              px: { xs: 2, sm: 3 },
              py: 1.5,
              borderTop: 1,
              borderColor: "divider",
              textAlign: "right",
            }}
          >
            <Button variant="outlined" onClick={onClose}>
              Xong
            </Button>
          </Box>
        </Stack>
      </Dialog>

      <Dialog
        open={Boolean(deleteField)}
        onClose={() => setDeleteFieldId("")}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{translateUi("Xóa chỉ tiêu riêng?")}</DialogTitle>
        <DialogContent dividers>
          {deleteField && (
            <Stack spacing={1.5}>
              <Typography>
                <strong>{deleteField.label}</strong>
              </Typography>
              <>
                <Alert severity="warning">{translateUi("Có thể khôi phục chỉ tiêu trong tab Không sử dụng. Giá trị, cấu hình và công thức của chỉ tiêu vẫn được giữ để có thể khôi phục.")}</Alert>
                <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap" }}>
                  <Chip
                    size="small"
                    variant="outlined"
                    label={translateUi(`${state.fieldValues.filter((value) => value.projectId === projectId && value.fieldId === deleteField.id).length} giá trị đã lưu`)}
                  />
                  <Chip
                    size="small"
                    variant="outlined"
                    label={translateUi(`${state.projectFormulaOverrides.filter((override) => override.projectId === projectId && override.fieldId === deleteField.id).length} công thức riêng`)}
                  />
                  {projectFieldConfig(state, projectId, deleteField.id)?.summaryProjectColumnId && (
                    <Chip size="small" color="info" label={translateUi("Đang ánh xạ bảng tổng hợp")} />
                  )}
                </Stack>
                {dependentFormulaLabels.length > 0 && (
                  <Alert severity="error">
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>
                      {dependentFormulaLabels.length} {translateUi("công thức khác đang tham chiếu chỉ tiêu này:")}</Typography>
                    <Box component="ul" sx={{ mt: 0.75, mb: 0, pl: 2.25 }}>
                      {dependentFormulaLabels.map((label) => (
                        <li key={label}>
                          <Typography variant="body2">{label}</Typography>
                        </li>
                      ))}
                    </Box>
                    <Typography variant="body2" sx={{ mt: 0.75 }}>{translateUi("Hãy sửa các công thức này trước khi xóa chỉ tiêu.")}</Typography>
                  </Alert>
                )}
              </>
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteFieldId("")}>{translateUi("Hủy")}</Button>
          <Button
            color="error"
            variant="contained"
            startIcon={<DeleteOutlineRounded />}
            onClick={confirmDeleteField}
            disabled={!deleteFieldIsPrivate || dependentFormulaLabels.length > 0}
          >{translateUi("Xóa chỉ tiêu")}</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

function PrivateFieldPreview({
  label,
  semanticType,
  displayMode,
  inputMode,
}: {
  label: string;
  semanticType: SemanticType;
  displayMode: DisplayMode;
  inputMode: InputMode;
}) {
  useI18n();
  const [value, setValue] = useState<unknown>(() =>
    displayMode === "richText"
      ? {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: translateUi("Văn bản định dạng"), marks: [{ type: "bold" }] },
                { type: "text", text: translateUi(" có thể chứa nhiều đoạn và danh sách.") },
              ],
            },
            {
              type: "bulletList",
              content: [
                {
                  type: "listItem",
                  content: [
                    { type: "paragraph", content: [{ type: "text", text: translateUi("Nội dung minh họa") }] },
                  ],
                },
              ],
            },
          ],
        }
      : { Number: 65, Text: translateUi("Nội dung minh họa"), Date: "2026-01-15", Boolean: true }[semanticType],
  );
  const field: ProjectFieldDefinition = {
    id: "private-field-preview",
    code: "preview",
    label: label.trim() || translateUi("Chỉ tiêu mới"),
    scope: "project",
    ownerType: "project",
    columnType: "standalone",
    rowIndex: 2,
    sortOrder: 0,
    semanticType,
    displayMode,
    inputMode,
  };
  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 2 }}>
      <Stack spacing={1.5}>
        <Box>
          <Stack
            direction="row"
            sx={{ alignItems: "center", justifyContent: "space-between", gap: 1, mb: 0.5 }}
          >
            <Typography variant="h6">{translateUi("Xem trước")}</Typography>
            <Chip
              size="small"
              color="primary"
              variant="outlined"
              label={displayModeLabel(displayMode)}
            />
          </Stack>
          <Typography variant="caption" color="text.secondary">{translateUi("Nội dung nhập thử chỉ để xem trước, không được lưu vào dự án.")}</Typography>
        </Box>
        <Typography variant="subtitle2">{field.label}</Typography>
        {inputMode === "formula" ? (
          <TextField
            size="small"
            label={translateUi("Giá trị tự tính (minh họa)")}
            value={formatFieldValue(value, field)}
            slotProps={{ input: { readOnly: true } }}
            helperText={translateUi("Công thức được cấu hình sau khi tạo chỉ tiêu.")}
          />
        ) : displayMode === "richText" ? (
          <RichTextEditor value={value as Record<string, unknown>} onChange={setValue} />
        ) : (
          <TypedFieldInput
            field={field}
            label={translateUi("Nhập thử")}
            value={value}
            onCommit={setValue}
            fullWidth
          />
        )}
        <Divider />
        <Typography variant="caption" color="text.secondary">{translateUi("Khi xem dự án")}</Typography>
        <FieldValueDisplay field={field} value={value} strong />
      </Stack>
    </Paper>
  );
}
