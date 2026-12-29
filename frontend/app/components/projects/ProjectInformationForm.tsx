import {
  Autocomplete,
  Box,
  Card,
  CardContent,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useId } from "react";
import type { KkvState, Project } from "../../domain/types";
import {
  catalogRoles,
  informationSections,
  projectCatalogOptions,
  projectCatalogPatch,
  projectInformationPatch,
} from "../../domain/project-information";
import { BufferedTextField } from "../BufferedTextField";
import { RichTextEditor } from "../rich-text/RichTextEditor";
import { RichTextDisplay } from "../rich-text/RichTextDisplay";
import { translateUi } from "../../i18n/ui-translate";
import { useI18n } from "../../i18n/i18n-context";

export function ProjectInformationForm({
  state,
  project,
  onChange,
  readOnly = false,
  disabled = false,
}: {
  state: KkvState;
  project: Project;
  onChange?: (patch: Partial<Project>) => void;
  readOnly?: boolean;
  disabled?: boolean;
}) {
  const { resolveLabel } = useI18n();
  const formId = useId();
  const fields = [...state.projectInformationFields]
    .filter((f) => f.visible)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
  return (
    <Stack spacing={2.5}>
      {Object.entries(informationSections).map(([section, title], sectionIndex) => {
        const sectionFields = fields.filter((f) => f.section === section);
        if (!sectionFields.length) return null;
        return (
          <Card
            key={section}
            component="section"
            aria-labelledby={`${formId}-${section}`}
            variant="outlined"
            sx={{ borderRadius: 2 }}
          >
            <CardContent sx={{ p: { xs: 2, md: 3 }, "&:last-child": { pb: { xs: 2, md: 3 } } }}>
              <Stack
                direction="row"
                spacing={1.5}
                sx={{ alignItems: "flex-start", mb: readOnly ? 2 : 3 }}
              >
                {!readOnly && (
                  <Box
                    sx={{
                      width: 34,
                      height: 34,
                      flexShrink: 0,
                      display: "grid",
                      placeItems: "center",
                      borderRadius: 1.5,
                      bgcolor: "primary.50",
                      color: "primary.main",
                      fontWeight: 750,
                      fontSize: 13,
                    }}
                  >
                    {String(sectionIndex + 1).padStart(2, "0")}
                  </Box>
                )}
                <Box>
                  <Typography
                    id={`${formId}-${section}`}
                    variant="subtitle1"
                    component="h2"
                    sx={{
                      fontWeight: 750,
                      lineHeight: 1.4,
                      ...(readOnly && { fontSize: "1.25rem", color: "text.primary" }),
                    }}
                  >
                    {translateUi(title)}
                  </Typography>
                  {!readOnly && (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                      {section === "classification"
                        ? translateUi("Nhập thông tin nhận diện và phụ trách. Các ô phân loại cho phép tìm hoặc nhập tên mới.")
                        : section === "target"
                          ? translateUi("Xác định sản phẩm, thiết bị hoặc phạm vi triển khai cải tiến.")
                          : translateUi("Mô tả hiện trạng, nội dung và cách thực hiện cải tiến.")}
                    </Typography>
                  )}
                </Box>
              </Stack>
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: "repeat(12, minmax(0, 1fr))",
                  columnGap: { xs: 2, md: 2.5 },
                  rowGap: readOnly ? 1.5 : 2.5,
                  alignItems: "start",
                }}
              >
                {sectionFields.map((field) => {
                  const fullWidth =
                    field.displayMode === "richText" ||
                    (field.displayMode === "multiline" &&
                      field.id !== "name" &&
                      field.id !== "targetName");
                  const hasTargetCode = sectionFields.some((item) => item.id === "targetCode");
                  const desktopSpan =
                    fullWidth || field.id === "name"
                      ? 12
                      : field.id === "targetName"
                        ? hasTargetCode
                          ? 8
                          : 12
                        : field.id === "targetCode" ||
                            field.id === "categoryId" ||
                            field.id === "strategicMeasureId" ||
                            field.id === "improvementItemId"
                          ? 4
                          : 3;
                  const tabletSpan =
                    fullWidth || field.id === "name" || field.id === "targetName" ? 12 : 6;
                  const catalog = field.id in catalogRoles;
                  const catalogRole = field.id as keyof typeof catalogRoles;
                  const value = project[field.id];
                  const update = (next: unknown) =>
                    onChange?.(projectInformationPatch(field.id, next));
                  const fieldDisplayLabel = resolveLabel(
                    "ProjectInformationField",
                    field.id,
                    "label",
                    field.label,
                  );
                  const common = {
                    label: fieldDisplayLabel,
                    required: field.required,
                    fullWidth: true,
                    disabled,
                    size: "small" as const,
                  };
                  return (
                    <Box
                      key={field.id}
                      sx={{
                        gridColumn: {
                          xs: "span 12",
                          sm: `span ${tabletSpan}`,
                          md: `span ${desktopSpan}`,
                        },
                        minWidth: 0,
                        ...(readOnly && {
                          alignSelf: "stretch",
                          px: 1.5,
                          py: 1.25,
                          bgcolor: "grey.50",
                          border: 1,
                          borderColor: "divider",
                          borderRadius: 1.5,
                        }),
                        ...(field.id === "name"
                          ? { "& input, & textarea": { fontWeight: 600 } }
                          : {}),
                      }}
                    >
                      {readOnly ? (
                        <Stack spacing={0.5}>
                          <Typography
                            variant="body2"
                            color="text.primary"
                            sx={{ fontWeight: 700, overflowWrap: "anywhere" }}
                          >
                            {fieldDisplayLabel}
                          </Typography>
                          {field.id === "description" ? (
                            <Box sx={{ typography: "body1", overflowWrap: "anywhere" }}>
                              <RichTextDisplay value={project.description} />
                            </Box>
                          ) : (
                            <Typography
                              sx={{
                                whiteSpace: "pre-wrap",
                                overflowWrap: "anywhere",
                                fontWeight: field.id === "name" ? 700 : undefined,
                              }}
                            >
                              {catalog
                                ? (() => {
                                    const item = state.projectCatalogItems.find(
                                      (i) => i.id === value,
                                    );
                                    return item
                                      ? resolveLabel("ProjectCatalogItem", item.id, "label", item.label)
                                      : project.catalogDrafts?.[catalogRole] || "—";
                                  })()
                                : field.id === "startMonth"
                                  ? translateUi(`Tháng ${value}`)
                                  : String(value || "—")}
                            </Typography>
                          )}
                        </Stack>
                      ) : catalog ? (
                        <Autocomplete
                          freeSolo
                          size="small"
                          fullWidth
                          autoSelect
                          selectOnFocus
                          clearOnBlur={false}
                          handleHomeEndKeys
                          disabled={
                            disabled ||
                            (field.id === "strategicMeasureId" &&
                              !project.categoryId &&
                              !project.catalogDrafts?.categoryId) ||
                            (field.id === "improvementItemId" &&
                              !project.strategicMeasureId &&
                              !project.catalogDrafts?.strategicMeasureId)
                          }
                          options={projectCatalogOptions(state, catalogRole, project)}
                          value={
                            state.projectCatalogItems.find((item) => item.id === value) ??
                            project.catalogDrafts?.[catalogRole] ??
                            null
                          }
                          getOptionLabel={(item) =>
                            typeof item === "string"
                              ? item
                              : resolveLabel("ProjectCatalogItem", item.id, "label", item.label)
                          }
                          isOptionEqualToValue={(option, selected) =>
                            typeof selected !== "string" && option.id === selected.id
                          }
                          onChange={(_, selected) =>
                            onChange?.(projectCatalogPatch(catalogRole, selected, project, state))
                          }
                          renderInput={(params) => (
                            <TextField
                              {...params}
                              label={fieldDisplayLabel}
                              required={field.required}
                              helperText={
                                field.id === "strategicMeasureId" &&
                                !project.categoryId &&
                                !project.catalogDrafts?.categoryId
                                  ? translateUi("Nhập hoặc chọn khối / nhóm trước.")
                                  : field.id === "improvementItemId" &&
                                      !project.strategicMeasureId &&
                                      !project.catalogDrafts?.strategicMeasureId
                                    ? translateUi("Nhập hoặc chọn định hướng trước.")
                                    : undefined
                              }
                            />
                          )}
                        />
                      ) : field.id === "description" ? (
                        <>
                          {(sectionFields.length > 1 ||
                            field.label !== title ||
                            field.required) && (
                            <Typography variant="subtitle2" sx={{ mb: 1 }}>
                              {fieldDisplayLabel}
                              {field.required ? " *" : ""}
                            </Typography>
                          )}
                          <RichTextEditor
                            value={project.description}
                            readOnly={disabled}
                            onChange={update}
                          />
                        </>
                      ) : field.id === "owner" ? (
                        <Autocomplete
                          freeSolo
                          size="small"
                          fullWidth
                          selectOnFocus
                          clearOnBlur={false}
                          handleHomeEndKeys
                          disabled={disabled}
                          options={[
                            ...new Set(
                              state.projects
                                .map((item) => item.owner?.trim())
                                .filter((name): name is string => Boolean(name)),
                            ),
                          ].sort((a, b) => a.localeCompare(b, "vi"))}
                          value={String(value ?? "")}
                          onChange={(_, selected) =>
                            update(typeof selected === "string" ? selected : "")
                          }
                          onInputChange={(_, inputValue, reason) => {
                            if (reason === "input" || reason === "clear") update(inputValue);
                          }}
                          renderInput={(params) => (
                            <TextField
                              {...params}
                              label={fieldDisplayLabel}
                              required={field.required}
                            />
                          )}
                        />
                      ) : field.id === "startMonth" ? (
                        <TextField
                          {...common}
                          select
                          value={project.startMonth}
                          onChange={(e) => update(Number(e.target.value))}
                        >
                          {state.periods.map((p) => (
                            <MenuItem key={p.month} value={p.month}>
                              {translateUi(`Tháng ${p.month}`)}
                            </MenuItem>
                          ))}
                        </TextField>
                      ) : (
                        <BufferedTextField
                          {...common}
                          value={value ?? ""}
                          multiline={field.displayMode === "multiline"}
                          minRows={field.displayMode === "multiline" ? 2 : undefined}
                          onCommit={update}
                        />
                      )}
                    </Box>
                  );
                })}
              </Box>
            </CardContent>
          </Card>
        );
      })}
    </Stack>
  );
}
