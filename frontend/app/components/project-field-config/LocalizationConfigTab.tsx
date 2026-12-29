import { memo, useCallback, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import SaveRounded from "@mui/icons-material/SaveRounded";
import RestartAltRounded from "@mui/icons-material/RestartAltRounded";
import type { KkvState } from "../../domain/types";
import { useI18n } from "../../i18n/i18n-context";
import { builtInJapaneseFor, translationKey } from "../../i18n/kkv-glossary";
import { useToast } from "../../context/toast-context";
import type { MessageKey } from "../../i18n/messages";

interface TranslatableRow {
  entityType: string;
  entityId: string;
  property: string;
  vietnamese: string;
  builtInJa?: string;
}

const ENTITY_GROUPS = [
  "ProjectInformationField",
  "ProjectCatalogItem",
  "FieldDefinition",
  "MonthlyColumn",
  "SummaryProjectColumn",
  "ColumnGroup",
  "SummaryMetric",
  "SummaryColumn",
  "SummaryRow",
  "FieldTemplate",
  "ChartDefinition",
  "ChartSeries",
] as const;

function collectTranslatableRows(state: KkvState): TranslatableRow[] {
  const rows: TranslatableRow[] = [];
  const push = (entityType: string, entityId: string, property: string, vietnamese?: string) => {
    const trimmed = vietnamese?.trim();
    if (!trimmed) return;
    rows.push({
      entityType,
      entityId,
      property,
      vietnamese: trimmed,
      builtInJa: builtInJapaneseFor(entityType, entityId, property, trimmed),
    });
  };

  for (const f of [...state.projectInformationFields].sort((a, b) => a.sortOrder - b.sortOrder)) {
    push("ProjectInformationField", f.id, "label", f.label);
  }
  for (const c of [...state.projectCatalogItems].sort((a, b) => a.sortOrder - b.sortOrder)) {
    push("ProjectCatalogItem", c.id, "label", c.label);
  }
  for (const mc of [...state.monthlyColumns].sort((a, b) => a.sortOrder - b.sortOrder)) {
    push("MonthlyColumn", mc.id, "label", mc.label);
  }
  for (const sc of [...state.summaryProjectColumns].sort((a, b) => a.sortOrder - b.sortOrder)) {
    push("SummaryProjectColumn", sc.id, "label", sc.label);
  }
  for (const g of [...state.columnGroups].sort((a, b) => a.sortOrder - b.sortOrder)) {
    push("ColumnGroup", g.id, "label", g.label);
  }
  for (const m of [...state.monthlySummaryMetrics].sort((a, b) => a.sortOrder - b.sortOrder)) {
    push("SummaryMetric", m.id, "label", m.label);
    if (m.suffix) push("SummaryMetric", m.id, "suffix", m.suffix);
  }
  for (const sc of [...state.summaryColumns].sort((a, b) => a.sortOrder - b.sortOrder)) {
    push("SummaryColumn", sc.id, "label", sc.label);
  }
  for (const sr of [...state.summaryRows].sort((a, b) => a.sortOrder - b.sortOrder)) {
    push("SummaryRow", sr.id, "label", sr.label);
  }
  for (const f of state.fieldDefinitions.filter((x) => !x.deletedAt)) {
    push("FieldDefinition", f.id, "label", f.label);
    if (f.suffix) push("FieldDefinition", f.id, "suffix", f.suffix);
    if (f.prefix) push("FieldDefinition", f.id, "prefix", f.prefix);
  }
  for (const tpl of state.projectFieldTemplates) {
    push("FieldTemplate", tpl.id, "label", tpl.label);
  }
  for (const chart of [...state.chartDefinitions].sort((a, b) => a.sortOrder - b.sortOrder)) {
    push("ChartDefinition", chart.id, "label", chart.name);
    for (const s of chart.series) {
      push("ChartSeries", `${chart.id}:${s.id}`, "label", s.label);
    }
  }
  return rows;
}

export function LocalizationConfigTab({ state }: { state: KkvState }) {
  const { t, customTranslations, saveTranslations } = useI18n();
  const { showToast } = useToast();
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "missing" | "custom" | "builtin">("all");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const allRows = useMemo(() => collectTranslatableRows(state), [state]);

  const effectiveCustomValue = (row: TranslatableRow): string | undefined => {
    const key = translationKey(row.entityType, row.entityId, row.property);
    if (key in drafts) return drafts[key].trim() || undefined;
    return customTranslations.get(key);
  };

  const dirtyEntries = useMemo(() => {
    const list: { entityType: string; entityId: string; property: string; value: string }[] = [];
    for (const row of allRows) {
      const key = translationKey(row.entityType, row.entityId, row.property);
      if (!(key in drafts)) continue;
      const saved = customTranslations.get(key) ?? "";
      const next = drafts[key].trim();
      if (next !== saved) {
        list.push({
          entityType: row.entityType,
          entityId: row.entityId,
          property: row.property,
          value: next,
        });
      }
    }
    return list;
  }, [allRows, customTranslations, drafts]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows.filter((row) => {
      if (groupFilter !== "all" && row.entityType !== groupFilter) return false;
      const custom = effectiveCustomValue(row);
      const status = custom ? "custom" : row.builtInJa ? "builtin" : "missing";
      if (statusFilter !== "all" && status !== statusFilter) return false;
      if (!q) return true;
      const displayJa = custom ?? row.builtInJa ?? "";
      return (
        row.vietnamese.toLowerCase().includes(q) ||
        displayJa.toLowerCase().includes(q) ||
        row.entityId.toLowerCase().includes(q)
      );
    });
  }, [allRows, customTranslations, drafts, groupFilter, search, statusFilter]);

  const handleRowChange = useCallback((rowKey: string, value: string) => {
    setDrafts((prev) => ({ ...prev, [rowKey]: value }));
  }, []);

  const handleSave = async () => {
    if (saving || dirtyEntries.length === 0) return;
    setSaving(true);
    try {
      await saveTranslations(dirtyEntries);
      setDrafts({});
      showToast(t("i18nTab.saved"));
    } catch (error) {
      showToast((error as Error).message, { severity: "error" });
    } finally {
      setSaving(false);
    }
  };

  const groupLabel = (entityType: string) =>
    t(`i18nTab.group.${entityType}` as MessageKey);

  return (
    <Stack spacing={2}>
      <Alert severity="info">{t("i18nTab.info")}</Alert>

      <Stack
        direction={{ xs: "column", md: "row" }}
        spacing={1.5}
        sx={{ alignItems: { md: "center" }, justifyContent: "space-between" }}
      >
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ flex: 1 }}>
          <TextField
            size="small"
            placeholder={t("i18nTab.searchPlaceholder")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ minWidth: 240, flex: 1 }}
          />
          <TextField
            select
            size="small"
            label={t("i18nTab.groupFilter")}
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            sx={{ minWidth: 190 }}
          >
            <MenuItem value="all">{t("common.all")}</MenuItem>
            {ENTITY_GROUPS.map((g) => (
              <MenuItem key={g} value={g}>
                {groupLabel(g)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            label={t("i18nTab.statusFilter")}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            sx={{ minWidth: 170 }}
          >
            <MenuItem value="all">{t("i18nTab.statusAll")}</MenuItem>
            <MenuItem value="missing">{t("i18nTab.statusMissing")}</MenuItem>
            <MenuItem value="custom">{t("i18nTab.statusCustom")}</MenuItem>
            <MenuItem value="builtin">{t("i18nTab.statusBuiltIn")}</MenuItem>
          </TextField>
        </Stack>

        <Button
          variant="contained"
          startIcon={<SaveRounded />}
          disabled={saving || dirtyEntries.length === 0}
          onClick={() => void handleSave()}
        >
          {saving ? t("common.saving") : t("i18nTab.saveChanges", { count: dirtyEntries.length })}
        </Button>
      </Stack>

      <Box sx={{ overflowX: "auto" }}>
        <Table size="small" sx={{ minWidth: 760 }}>
          <TableHead>
            <TableRow>
              <TableCell sx={{ width: 170 }}>{t("i18nTab.colGroup")}</TableCell>
              <TableCell sx={{ width: 260 }}>{t("i18nTab.colVi")}</TableCell>
              <TableCell>{t("i18nTab.colJa")}</TableCell>
              <TableCell sx={{ width: 130 }}>{t("i18nTab.colStatus")}</TableCell>
              <TableCell align="right" sx={{ width: 56 }} />
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredRows.map((row) => {
              const key = translationKey(row.entityType, row.entityId, row.property);
              const saved = customTranslations.get(key);
              const inputValue = key in drafts ? drafts[key] : (saved ?? "");
              const propTag =
                row.property === "suffix"
                  ? ` ${t("i18nTab.propSuffix")}`
                  : row.property === "prefix"
                    ? ` ${t("i18nTab.propPrefix")}`
                    : "";
              return (
                <LocalizationTableRow
                  key={key}
                  rowKey={key}
                  groupText={groupLabel(row.entityType)}
                  vietnamese={row.vietnamese}
                  propTag={propTag}
                  builtInJa={row.builtInJa}
                  saved={Boolean(saved)}
                  inputValue={inputValue}
                  badgeCustom={t("i18nTab.badgeCustom")}
                  badgeBuiltIn={t("i18nTab.badgeBuiltIn")}
                  badgeMissing={t("i18nTab.badgeMissing")}
                  resetTooltip={t("i18nTab.resetItem")}
                  onChange={handleRowChange}
                />
              );
            })}
            {filteredRows.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} sx={{ py: 4, textAlign: "center" }}>
                  <Typography color="text.secondary">{t("i18nTab.empty")}</Typography>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Box>
    </Stack>
  );
}

const LocalizationTableRow = memo(function LocalizationTableRow({
  rowKey,
  groupText,
  vietnamese,
  propTag,
  builtInJa,
  saved,
  inputValue,
  badgeCustom,
  badgeBuiltIn,
  badgeMissing,
  resetTooltip,
  onChange,
}: {
  rowKey: string;
  groupText: string;
  vietnamese: string;
  propTag: string;
  builtInJa?: string;
  saved: boolean;
  inputValue: string;
  badgeCustom: string;
  badgeBuiltIn: string;
  badgeMissing: string;
  resetTooltip: string;
  onChange: (rowKey: string, value: string) => void;
}) {
  const effectiveCustom = inputValue.trim() || undefined;
  const status = effectiveCustom ? "custom" : builtInJa ? "builtin" : "missing";

  return (
    <TableRow hover>
      <TableCell>
        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
          {groupText}
        </Typography>
      </TableCell>
      <TableCell>
        <Typography variant="body2" sx={{ fontWeight: 500 }}>
          {vietnamese}
          {propTag && (
            <Typography component="span" variant="caption" color="text.secondary">
              {propTag}
            </Typography>
          )}
        </Typography>
      </TableCell>
      <TableCell>
        <Box
          component="input"
          type="text"
          value={inputValue}
          placeholder={builtInJa ?? vietnamese}
          aria-label={vietnamese}
          onChange={(e) => onChange(rowKey, e.target.value)}
          sx={{
            width: "100%",
            px: 1.25,
            py: 0.75,
            fontSize: 14,
            fontFamily: "inherit",
            color: "text.primary",
            bgcolor: "background.paper",
            border: 1,
            borderColor: "rgba(0, 0, 0, 0.23)",
            borderRadius: 1,
            outline: "none",
            "&:hover": { borderColor: "text.primary" },
            "&:focus": {
              borderColor: "primary.main",
              boxShadow: (theme) => `0 0 0 1px ${theme.palette.primary.main}`,
            },
          }}
        />
      </TableCell>
      <TableCell>
        <Chip
          size="small"
          color={status === "custom" ? "primary" : status === "builtin" ? "success" : "warning"}
          variant={status === "missing" ? "outlined" : "filled"}
          label={
            status === "custom"
              ? badgeCustom
              : status === "builtin"
                ? badgeBuiltIn
                : badgeMissing
          }
        />
      </TableCell>
      <TableCell align="right">
        {(effectiveCustom || saved) && (
          <Tooltip title={resetTooltip}>
            <IconButton size="small" onClick={() => onChange(rowKey, "")}>
              <RestartAltRounded fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </TableCell>
    </TableRow>
  );
});
