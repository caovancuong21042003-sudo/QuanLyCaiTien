import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from "@mui/material";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import type { SummaryTableExportOptions } from "../../services/workspace-api";
import { useI18n } from "../../i18n/i18n-context";
import type { ExcelExportLanguage } from "../../i18n/messages";

export function ExportSummaryDialog({
  open,
  year,
  exportedCount,
  totalCount,
  isFiltered,
  exporting,
  onClose,
  onConfirm,
}: {
  open: boolean;
  year: number;
  exportedCount: number;
  totalCount: number;
  isFiltered: boolean;
  exporting: boolean;
  onClose: () => void;
  onConfirm: (options: Required<SummaryTableExportOptions>) => void;
}) {
  const { language: appLanguage, t } = useI18n();
  const [mode, setMode] = useState<"zip" | "xlsx">("zip");
  const [includeDocuments, setIncludeDocuments] = useState(true);
  const [includeCharts, setIncludeCharts] = useState(true);
  const [hideParametersSheet, setHideParametersSheet] = useState(false);
  const [exportLanguage, setExportLanguage] = useState<ExcelExportLanguage>(appLanguage);

  useEffect(() => {
    if (open) setExportLanguage(appLanguage);
  }, [open, appLanguage]);

  const handleConfirm = () => {
    onConfirm({
      mode: includeDocuments ? mode : "xlsx",
      includeDocuments,
      includeCharts,
      hideParametersSheet,
      language: exportLanguage,
    });
  };

  return (
    <Dialog open={open} onClose={exporting ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t("export.title", { year })}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Alert severity="info" variant="outlined">
            {isFiltered
              ? t("export.scopeFiltered", { exported: exportedCount, total: totalCount })
              : t("export.scopeAll", { total: totalCount, year })}{" "}
            {t("export.liveFormulaNote")}
          </Alert>

          <Box>
            <Typography variant="subtitle2" sx={{ mb: 0.5, fontWeight: 700 }}>
              {t("export.languageSection")}
            </Typography>
            <RadioGroup
              value={exportLanguage}
              onChange={(e) => setExportLanguage(e.target.value as ExcelExportLanguage)}
            >
              <FormControlLabel
                value="vi"
                disabled={exporting}
                control={<Radio />}
                label={
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {t("export.langVi")}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t("export.langViDesc")}
                    </Typography>
                  </Box>
                }
              />
              <FormControlLabel
                value="ja"
                disabled={exporting}
                control={<Radio />}
                label={
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {t("export.langJa")}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t("export.langJaDesc")}
                    </Typography>
                  </Box>
                }
              />
              <FormControlLabel
                value="vi-ja"
                disabled={exporting}
                control={<Radio />}
                label={
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {t("export.langViJa")}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t("export.langViJaDesc")}
                    </Typography>
                  </Box>
                }
              />
            </RadioGroup>
          </Box>

          <Box>
            <Typography variant="subtitle2" sx={{ mb: 0.5, fontWeight: 700 }}>
              {t("export.componentsSection")}
            </Typography>
            <Stack>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={includeCharts}
                    onChange={(e) => setIncludeCharts(e.target.checked)}
                    disabled={exporting}
                  />
                }
                label={
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {t("export.includeCharts")}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t("export.includeChartsDesc")}
                    </Typography>
                  </Box>
                }
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={includeDocuments}
                    onChange={(e) => setIncludeDocuments(e.target.checked)}
                    disabled={exporting}
                  />
                }
                label={
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {t("export.includeDocuments")}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t("export.includeDocumentsDesc")}
                    </Typography>
                  </Box>
                }
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={hideParametersSheet}
                    onChange={(e) => setHideParametersSheet(e.target.checked)}
                    disabled={exporting}
                  />
                }
                label={
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {t("export.hideParams")}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t("export.hideParamsDesc")}
                    </Typography>
                  </Box>
                }
              />
            </Stack>
          </Box>

          {includeDocuments && (
            <Box>
              <Typography variant="subtitle2" sx={{ mb: 0.5, fontWeight: 700 }}>
                {t("export.bundleSection")}
              </Typography>
              <RadioGroup
                value={mode}
                onChange={(e) => setMode(e.target.value as "zip" | "xlsx")}
              >
                <FormControlLabel
                  value="zip"
                  disabled={exporting}
                  control={<Radio />}
                  label={
                    <Box>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {t("export.bundleZip")}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {t("export.bundleZipDesc")}
                      </Typography>
                    </Box>
                  }
                />
                <FormControlLabel
                  value="xlsx"
                  disabled={exporting}
                  control={<Radio />}
                  label={
                    <Box>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {t("export.bundleXlsx")}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {t("export.bundleXlsxDesc")}
                      </Typography>
                    </Box>
                  }
                />
              </RadioGroup>
            </Box>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 1.5 }}>
        <Button onClick={onClose} disabled={exporting}>
          {t("common.cancel")}
        </Button>
        <Button
          variant="contained"
          startIcon={<DownloadRounded />}
          disabled={exporting || exportedCount === 0}
          onClick={handleConfirm}
        >
          {exporting
            ? t("export.creating")
            : includeDocuments && mode === "zip"
              ? t("export.downloadZip")
              : t("export.downloadXlsx")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
