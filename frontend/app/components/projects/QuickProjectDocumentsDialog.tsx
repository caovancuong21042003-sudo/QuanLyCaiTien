import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import CloseRounded from "@mui/icons-material/CloseRounded";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import VisibilityRounded from "@mui/icons-material/VisibilityRounded";
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded";
import type { KkvState, Project } from "../../domain/types";
import {
  canPreviewProjectDocument,
  projectDocumentsApi,
  type ProjectDocument,
  type ProjectDocumentLink,
} from "../../services/project-documents-api";
import { ProjectDocumentPreview } from "./ProjectDocumentPreview";
import { translateMonth, translateUi } from "../../i18n/ui-translate";
import { useI18n } from "../../i18n/i18n-context";

function formatFileSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${bytes} B`;
}

function linkTargetLabel(state: KkvState, link: ProjectDocumentLink) {
  const field = state.fieldDefinitions.find((item) => item.id === link.fieldId);
  const column = link.columnId
    ? state.monthlyColumns.find((item) => item.id === link.columnId)?.label
    : undefined;
  const month = link.month != null ? translateMonth(link.month) : undefined;
  return [field?.label ?? link.fieldId, column, month].filter(Boolean).join(" · ");
}

export function QuickProjectDocumentsDialog({
  project,
  state,
  onClose,
  onOpenProject,
}: {
  project: Project;
  state: KkvState;
  onClose: () => void;
  onOpenProject: (projectId: string) => void;
}) {
  useI18n();
  const [items, setItems] = useState<ProjectDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [previewDoc, setPreviewDoc] = useState<ProjectDocument | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setPreviewDoc(null);
    void projectDocumentsApi.list(project.id, controller.signal).then(
      (list) => {
        if (!controller.signal.aborted) {
          setItems(list);
          setLoading(false);
        }
      },
      (err: Error) => {
        if (!controller.signal.aborted) {
          setError(err.message);
          setLoading(false);
        }
      },
    );
    return () => controller.abort();
  }, [project.id]);

  const images = items.filter((item) => item.contentType.startsWith("image/"));
  const imageIndex =
    previewDoc && previewDoc.contentType.startsWith("image/")
      ? images.findIndex((item) => item.id === previewDoc.id)
      : -1;

  return (
    <>
      <Dialog open onClose={onClose} fullWidth maxWidth="md">
        <DialogTitle
          sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 1 }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h6" component="div" sx={{ overflowWrap: "anywhere" }}>
              {translateUi("Tài liệu dự án")}
            </Typography>
            <Typography variant="body2" color="text.secondary" noWrap title={project.name}>
              {project.name}
            </Typography>
          </Box>
          <IconButton size="small" onClick={onClose} aria-label={translateUi("Đóng")}>
            <CloseRounded />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ bgcolor: "grey.50" }}>
          {loading ? (
            <Stack direction="row" spacing={1.25} sx={{ py: 4, justifyContent: "center", alignItems: "center" }}>
              <CircularProgress size={22} />
              <Typography variant="body2" color="text.secondary">
                {translateUi("Đang tải danh sách tài liệu…")}
              </Typography>
            </Stack>
          ) : error ? (
            <Alert severity="warning">{error}</Alert>
          ) : !items.length ? (
            <Stack spacing={1.5} sx={{ py: 4, alignItems: "center", textAlign: "center" }}>
              <Typography color="text.secondary">
                {translateUi("Dự án này chưa có tài liệu đính kèm.")}
              </Typography>
              <Button
                size="small"
                variant="outlined"
                endIcon={<OpenInNewRounded />}
                onClick={() => {
                  onClose();
                  onOpenProject(project.id);
                }}
              >
                {translateUi("Mở dự án để tải tài liệu")}
              </Button>
            </Stack>
          ) : (
            <Stack spacing={1.25}>
              {items.map((doc) => {
                const previewable = canPreviewProjectDocument(doc);
                return (
                  <Paper
                    key={doc.id}
                    variant="outlined"
                    sx={{ p: 1.5, bgcolor: "background.paper", borderRadius: 1.5 }}
                  >
                    <Stack
                      direction={{ xs: "column", sm: "row" }}
                      spacing={1}
                      sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}
                    >
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography
                          variant="body2"
                          onClick={previewable ? () => setPreviewDoc(doc) : undefined}
                          sx={{
                            fontWeight: 700,
                            overflowWrap: "anywhere",
                            cursor: previewable ? "pointer" : "default",
                            "&:hover": previewable ? { color: "primary.main", textDecoration: "underline" } : undefined,
                          }}
                        >
                          {doc.fileName}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                          {formatFileSize(doc.size)}
                        </Typography>
                        <Stack direction="row" sx={{ gap: 0.5, flexWrap: "wrap", mt: 0.75 }}>
                          {doc.links.length ? (
                            doc.links.map((link) => (
                              <Chip
                                key={link.id}
                                size="small"
                                variant="outlined"
                                color="primary"
                                label={linkTargetLabel(state, link)}
                                sx={{ height: 22 }}
                              />
                            ))
                          ) : (
                            <Chip
                              size="small"
                              variant="outlined"
                              label={translateUi("Tài liệu chung")}
                              sx={{ height: 22 }}
                            />
                          )}
                        </Stack>
                      </Box>
                      <Stack direction="row" spacing={0.5} sx={{ flexShrink: 0, alignItems: "center" }}>
                        {previewable && (
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<VisibilityRounded fontSize="small" />}
                            onClick={() => setPreviewDoc(doc)}
                          >
                            {translateUi("Xem trước")}
                          </Button>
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
        </DialogContent>
        <DialogActions>
          <Button
            size="small"
            endIcon={<OpenInNewRounded />}
            onClick={() => {
              onClose();
              onOpenProject(project.id);
            }}
          >
            {translateUi("Mở chi tiết dự án")}
          </Button>
          <Button onClick={onClose}>{translateUi("Đóng")}</Button>
        </DialogActions>
      </Dialog>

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
