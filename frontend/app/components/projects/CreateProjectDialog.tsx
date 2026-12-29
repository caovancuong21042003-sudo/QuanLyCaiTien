import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Paper,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from "@mui/material";
import { useKkv } from "../../context/kkv-context";
import type { Project, ProjectFieldTemplate } from "../../domain/types";
import { createClientId } from "../../utils/id";
import { ProjectInformationForm } from "./ProjectInformationForm";
import { validateProjectInformation } from "../../domain/project-information";
import { translateUi } from "../../i18n/ui-translate";
import { useI18n, useLocalizedState } from "../../i18n/i18n-context";

const emptyDocument = () => ({ type: "doc", content: [] });

const creationTemplateLabel = (template: ProjectFieldTemplate) => template.label;

function createEmptyProject(year: number): Project {
  return {
    id: createClientId("project"),
    year,
    name: "",
    categoryId: null,
    strategicMeasureId: null,
    improvementItemId: null,
    departmentId: null,
    category: "",
    targetCode: "",
    strategicMeasure: "",
    improvementItem: "",
    department: "",
    owner: "",
    targetName: "",
    description: emptyDocument(),
    startMonth: 1,
  };
}

export function CreateProjectDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (project: Project) => void;
}) {
  useI18n();
  const { state, createProject } = useKkv();
  const displayState = useLocalizedState(state);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState(() => createEmptyProject(state.selectedYear));
  const [templateId, setTemplateId] = useState("");
  const [error, setError] = useState("");
  const selectedTemplate = displayState.projectFieldTemplates.find(
    (template) => template.id === templateId,
  );

  const save = async () => {
    const validation = validateProjectInformation(state, draft);
    if (validation) {
      setError(validation);
      return;
    }
    if (!selectedTemplate) {
      setError(translateUi("Hãy chọn mẫu cấu hình cho bảng dữ liệu 12 tháng."));
      return;
    }

    const project = {
      ...draft,
      name: draft.name.trim(),
      year: state.selectedYear,
      templateId,
    };
    setSaving(true);
    try {
      onCreated(await createProject(project));
    } catch (error) {
      setError(error instanceof Error ? error.message : translateUi("Không thể tạo dự án."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={saving ? undefined : onClose} fullWidth maxWidth="lg">
      <DialogTitle>{translateUi("Thêm dự án cho năm")} {state.selectedYear}</DialogTitle>
      <DialogContent sx={{ bgcolor: "grey.50", px: { xs: 2, sm: 3 } }}>
        <Stack spacing={2.5} sx={{ py: 1 }}>
          {error && <Alert severity="warning">{error}</Alert>}
          <Paper variant="outlined" sx={{ p: { xs: 2, md: 2.5 }, borderRadius: 2 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 750 }}>{translateUi("1. Chọn mẫu cấu hình bảng 12 tháng")}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>{translateUi("Chọn bộ trường phù hợp trước khi nhập thông tin dự án. Bạn vẫn có thể đổi tên, hậu tố và cột hiển thị sau khi tạo.")}</Typography>

            {displayState.projectFieldTemplates.length ? (
              <RadioGroup
                value={templateId}
                onChange={(event) => {
                  setTemplateId(event.target.value);
                  setError("");
                }}
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" },
                  gap: 1,
                }}
              >
                {displayState.projectFieldTemplates.map((template) => {
                  const selected = template.id === templateId;
                  return (
                    <Paper
                      key={template.id}
                      variant="outlined"
                      onClick={() => {
                        setTemplateId(template.id);
                        setError("");
                      }}
                      sx={{
                        cursor: "pointer",
                        borderColor: selected ? "primary.main" : "divider",
                        bgcolor: selected ? "primary.50" : "background.paper",
                        transition: "border-color 120ms ease, background-color 120ms ease",
                        "&:hover": { borderColor: "primary.main" },
                      }}
                    >
                      <FormControlLabel
                        value={template.id}
                        control={<Radio />}
                        sx={{ m: 0, p: 1.25, width: "100%", alignItems: "flex-start" }}
                        label={
                          <Box sx={{ pt: 0.25 }}>
                            <Typography variant="body2" sx={{ fontWeight: 750 }}>
                              {creationTemplateLabel(template)}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {template.description || translateUi("Không có mô tả")}
                            </Typography>
                          </Box>
                        }
                      />
                    </Paper>
                  );
                })}
              </RadioGroup>
            ) : (
              <Alert severity="warning">{translateUi("Chưa có mẫu cấu hình nào để áp dụng.")}</Alert>
            )}
          </Paper>

          <ProjectInformationForm
            state={state}
            project={draft}
            disabled={saving}
            onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>{translateUi("Hủy")}</Button>
        <Button variant="contained" onClick={save} disabled={saving}>
          {saving ? translateUi("Đang tạo…") : translateUi("Tạo dự án")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
