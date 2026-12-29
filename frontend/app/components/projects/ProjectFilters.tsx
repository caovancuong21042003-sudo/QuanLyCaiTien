import { useDeferredValue, useMemo, useState } from "react";
import { Autocomplete, Box, Button, Collapse, MenuItem, Stack, TextField } from "@mui/material";
import { usePageState } from "../../context/kkv-context";
import { useI18n } from "../../i18n/i18n-context";
import type { KkvState, Project, ProjectInformationRole } from "../../domain/types";
import { catalogRoles, projectCatalogLabels } from "../../domain/project-information";

export interface ProjectFilterValues {
  search: string;
  categoryId: string;
  strategicMeasureId: string;
  improvementItemId: string;
  departmentId: string;
  owner: string;
  targets: string[];
}
const emptyFilters: ProjectFilterValues = {
  search: "",
  categoryId: "",
  strategicMeasureId: "",
  improvementItemId: "",
  departmentId: "",
  owner: "",
  targets: [],
};
export const projectTargetKey = (project: Project) =>
  JSON.stringify([project.targetName.trim(), project.targetCode.trim()]);
export function projectTargetOptions(projects: Project[]) {
  return [
    ...new Map(
      projects
        .filter((project) => project.targetName.trim() || project.targetCode.trim())
        .map((project) => [
          projectTargetKey(project),
          {
            key: projectTargetKey(project),
            label: [project.targetName.trim(), project.targetCode.trim()]
              .filter(Boolean)
              .join(" · "),
          },
        ]),
    ).values(),
  ].sort((a, b) => a.label.localeCompare(b.label, "vi"));
}
export function filterProjects(projects: Project[], filters: ProjectFilterValues): Project[] {
  const keyword = filters.search.trim().toLocaleLowerCase("vi");
  return projects.filter(
    (p) =>
      (!keyword ||
        [
          p.name,
          p.category,
          p.strategicMeasure,
          p.improvementItem,
          p.department,
          p.targetName,
          p.targetCode,
          p.owner,
        ]
          .join(" ")
          .toLocaleLowerCase("vi")
          .includes(keyword)) &&
      (!filters.categoryId || p.categoryId === filters.categoryId) &&
      (!filters.strategicMeasureId || p.strategicMeasureId === filters.strategicMeasureId) &&
      (!filters.improvementItemId || p.improvementItemId === filters.improvementItemId) &&
      (!filters.departmentId || p.departmentId === filters.departmentId) &&
      (!filters.owner || p.owner === filters.owner) &&
      (!filters.targets?.length || filters.targets.includes(projectTargetKey(p))),
  );
}
export function useProjectFiltering(state: KkvState, namespace: string) {
  const [filters, setFilters] = usePageState(`${namespace}:filters`, emptyFilters);
  const deferredSearch = useDeferredValue(filters.search);
  const allProjects = useMemo(
    () => state.projects.filter((p) => p.year === state.selectedYear),
    [state.projects, state.selectedYear],
  );
  const projects = useMemo(
    () => filterProjects(allProjects, { ...filters, search: deferredSearch }),
    [allProjects, filters, deferredSearch],
  );
  return {
    filters,
    setFilters,
    allProjects,
    projects,
    hasFilters: Object.values(filters).some((value) =>
      Array.isArray(value) ? value.length > 0 : Boolean(value),
    ),
    reset: () => setFilters(emptyFilters),
  };
}
export function ProjectFilters({
  state,
  control,
}: {
  state: KkvState;
  control: ReturnType<typeof useProjectFiltering>;
}) {
  const { t } = useI18n();
  const { filters, setFilters } = control;
  const advancedCount = [
    filters.categoryId,
    filters.strategicMeasureId,
    filters.improvementItemId,
    filters.owner,
  ].filter(Boolean).length;
  const [expanded, setExpanded] = useState(advancedCount > 0);
  const targets = useMemo(() => projectTargetOptions(control.allProjects), [control.allProjects]);
  const update = (key: Exclude<keyof ProjectFilterValues, "targets">, value: string) =>
    setFilters((current) => ({
      ...current,
      [key]: value,
      ...(key === "categoryId"
        ? { strategicMeasureId: "", improvementItemId: "" }
        : key === "strategicMeasureId"
          ? { improvementItemId: "" }
          : {}),
    }));
  const label = (role: ProjectInformationRole, fallback: string) =>
    state.projectInformationFields.find((f) => f.id === role)?.label ?? fallback;
  const grid = {
    display: "grid",
    gridTemplateColumns: {
      xs: "minmax(0, 1fr)",
      sm: "repeat(2, minmax(0, 1fr))",
      xl: "minmax(0, 1fr) minmax(0, 0.75fr) minmax(0, 1.5fr)",
    },
    gap: 1.5,
  };
  const isVisible = (role: keyof typeof catalogRoles | "targetName" | "owner") =>
    state.projectInformationFields.find((field) => field.id === role)?.visible !== false;
  const catalogFilter = (key: keyof typeof catalogRoles) => {
    if (!isVisible(key)) return null;
    const kind = catalogRoles[key];
    const parent =
      key === "strategicMeasureId"
        ? filters.categoryId
        : key === "improvementItemId"
          ? filters.strategicMeasureId
          : "";
    const options = state.projectCatalogItems
      .filter((item) => item.kind === kind && (!parent || item.parentId === parent))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, "vi"));
    if (key === "categoryId" && options.length <= 1 && !filters.categoryId) return null;
    return (
      <TextField
        key={key}
        select
        size="small"
        label={label(key, projectCatalogLabels[kind])}
        value={filters[key]}
        onChange={(event) => update(key, event.target.value)}
      >
        <MenuItem value="">{t("common.all")}</MenuItem>
        {options.map((item) => (
          <MenuItem key={item.id} value={item.id}>
            {item.label}
          </MenuItem>
        ))}
      </TextField>
    );
  };
  return (
    <Stack spacing={1.5}>
      <Box sx={grid}>
        <TextField
          size="small"
          label={t("filters.searchLabel")}
          value={filters.search}
          onChange={(e) => update("search", e.target.value)}
          placeholder={t("filters.searchPlaceholder")}
          sx={{ gridColumn: { sm: "span 2", xl: "span 1" } }}
        />
        {catalogFilter("departmentId")}
        {isVisible("targetName") && (
          <Autocomplete
            multiple
            size="small"
            options={targets}
            value={targets.filter((option) => filters.targets?.includes(option.key))}
            getOptionLabel={(option) => option.label}
            isOptionEqualToValue={(option, value) => option.key === value.key}
            onChange={(_, selected) =>
              setFilters((current) => ({
                ...current,
                targets: selected.map((option) => option.key),
              }))
            }
            filterSelectedOptions
            limitTags={2}
            renderInput={(params) => (
              <TextField
                {...params}
                label={label("targetName", "Sản phẩm / thiết bị / phạm vi áp dụng")}
                placeholder={t("filters.targetPlaceholder")}
              />
            )}
          />
        )}
      </Box>
      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
        <Button
          aria-expanded={expanded}
          aria-controls="project-advanced-filters"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? t("filters.collapse") : t("filters.expand")}
          {advancedCount ? ` (${advancedCount})` : ""}
        </Button>
        <Button disabled={!control.hasFilters} onClick={control.reset}>
          {t("common.resetFilters")}
        </Button>
      </Stack>
      <Collapse in={expanded} id="project-advanced-filters">
        <Box sx={grid}>
          {catalogFilter("categoryId")}
          {catalogFilter("strategicMeasureId")}
          {catalogFilter("improvementItemId")}
          {isVisible("owner") && (
            <TextField
              select
              size="small"
              label={label("owner", "Người phụ trách")}
              value={filters.owner}
              onChange={(e) => update("owner", e.target.value)}
            >
              <MenuItem value="">{t("common.all")}</MenuItem>
              {[...new Set(control.allProjects.map((p) => p.owner).filter(Boolean))]
                .sort((a, b) => a.localeCompare(b, "vi"))
                .map((owner) => (
                  <MenuItem key={owner} value={owner}>
                    {owner}
                  </MenuItem>
                ))}
            </TextField>
          )}
        </Box>
      </Collapse>
    </Stack>
  );
}
