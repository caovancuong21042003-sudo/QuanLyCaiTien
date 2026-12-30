import { useEffect, useState } from "react";
import {
  Alert,
  Autocomplete,
  Badge,
  Box,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress,
  List,
  ListItem,
  ListItemText,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import AttachFileRounded from "@mui/icons-material/AttachFileRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import InsertDriveFileOutlined from "@mui/icons-material/InsertDriveFileOutlined";
import LinkRounded from "@mui/icons-material/LinkRounded";
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded";
import { useToast } from "../../context/toast-context";
import {
  canPreviewProjectDocument,
  maxDocumentSize,
  projectDocumentsApi,
  projectDocumentTargetKey,
  type ProjectDocument,
  type ProjectDocumentLink,
  type ProjectDocumentTarget,
} from "../../services/project-documents-api";
import { ProjectDocumentPreview } from "./ProjectDocumentPreview";
import type { useProjectDocuments } from "./useProjectDocuments";
import { translateUi } from "../../i18n/ui-translate";
import { useI18n } from "../../i18n/i18n-context";

export type DocumentAttachmentTarget = ProjectDocumentTarget & { label: string };

export function ProjectDocumentButton({
  count,
  label,
  onClick,
}: {
  count: number;
  label: string;
  onClick: () => void;
}) {
  useI18n();
  const title = count
    ? translateUi(`Xem tài liệu đính kèm ${label} (${count})`)
    : translateUi(`Đính kèm tài liệu vào ${label}`);
  return (
    <Tooltip title={title}>
      <IconButton
        size="small"
        aria-label={title}
        sx={count === 0 ? { color: "text.disabled", opacity: 0.48, "&:hover": { opacity: 1, color: "primary.main" } } : { color: "primary.main" }}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          onClick();
        }}
      >
        <Badge badgeContent={count} color="primary" max={99}>
          <AttachFileRounded fontSize="small" />
        </Badge>
      </IconButton>
    </Tooltip>
  );
}

function UploadButton({
  disabled,
  onFiles,
}: {
  disabled: boolean;
  onFiles: (files: File[]) => void;
}) {
  useI18n();
  return (
    <Button
      component="label"
      variant="contained"
      startIcon={<AddRounded />}
      disabled={disabled}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          if (!disabled) event.currentTarget.querySelector("input")?.click();
        }
      }}
    >{translateUi("Thêm tài liệu")}<input
        type="file"
        multiple
        hidden
        disabled={disabled}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
    </Button>
  );
}

function fileSize(bytes: number) {
  if (bytes < 1024) return bytes + " B";
  return (
    new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(
      bytes < 1024 * 1024 ? bytes / 1024 : bytes / (1024 * 1024),
    ) + (bytes < 1024 * 1024 ? " KB" : " MB")
  );
}

export function ProjectDocuments({
  projectId,
  visible,
  library,
  target,
  onCloseTarget,
  targetLabel,
  savePendingChanges,
}: {
  projectId: string;
  visible: boolean;
  library: ReturnType<typeof useProjectDocuments>;
  target?: DocumentAttachmentTarget;
  onCloseTarget: () => void;
  targetLabel: (link: ProjectDocumentLink) => string;
  savePendingChanges: () => Promise<void>;
}) {
  useI18n();
  const { showToast } = useToast();
  const [preview, setPreview] = useState<ProjectDocument>();
  const [selectedId, setSelectedId] = useState("");
  const [linksId, setLinksId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ProjectDocument>();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const targetKey = target && projectDocumentTargetKey(target);
  const linkForTarget = (document: ProjectDocument) =>
    document.links.find((link) => projectDocumentTargetKey(link) === targetKey);
  const attached = target ? library.items.filter(linkForTarget) : [];
  const candidates = target ? library.items.filter((item) => !linkForTarget(item)) : [];
  const linksOf = library.items.find((item) => item.id === linksId);
  const gallery = (target ? attached : library.items).filter((document) =>
    document.contentType.startsWith("image/"),
  );
  const previewIndex = gallery.findIndex((document) => document.id === preview?.id);
  const disabled = busy || library.loading;
  useEffect(() => {
    setErrors([]);
    setSelectedId("");
  }, [targetKey, visible]);

  const mutate = async (action: () => Promise<void>) => {
    if (disabled) return;
    setBusy(true);
    setErrors([]);
    try {
      await action();
      library.refresh();
    } catch (error) {
      setErrors([(error as Error).message]);
    } finally {
      setBusy(false);
    }
  };
  const upload = (files: File[], destination?: DocumentAttachmentTarget) =>
    void mutate(async () => {
      if (destination) await savePendingChanges();
      let uploaded = 0;
      const failures: string[] = [];
      for (const file of files) {
        try {
          if (file.size === 0 || file.size > maxDocumentSize)
            throw new Error(translateUi("Tệp phải có nội dung và tối đa 20 MB."));
          await projectDocumentsApi.upload(projectId, file, destination);
          uploaded++;
        } catch (error) {
          failures.push(file.name + " · " + (error as Error).message);
        }
      }
      setErrors(failures);
      if (uploaded) showToast(translateUi(`Đã thêm ${uploaded} tài liệu.`));
    });
  const attach = () => {
    const document = candidates.find((item) => item.id === selectedId);
    if (!document || !target) return;
    void mutate(async () => {
      await savePendingChanges();
      await projectDocumentsApi.attach(document, target);
      setSelectedId("");
    });
  };
  const detach = (document: ProjectDocument, link: ProjectDocumentLink) =>
    void mutate(async () => {
      await projectDocumentsApi.detach(document, link.id);
    });

  const status = (
    <>
      {disabled && (
        <LinearProgress aria-label={busy ? translateUi("Đang cập nhật tài liệu") : translateUi("Đang tải tài liệu")} />
      )}
      {library.error && (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" onClick={library.refresh}>{translateUi("Thử lại")}</Button>
          }
        >
          {library.error}
        </Alert>
      )}
      {errors.length > 0 && (
        <Alert severity="warning" onClose={() => setErrors([])}>
          {errors.map((message, index) => (
            <Typography key={index} variant="body2">
              {message}
            </Typography>
          ))}
        </Alert>
      )}
    </>
  );
  const fileRow = (document: ProjectDocument, link?: ProjectDocumentLink) => (
    <ListItem
      key={document.id}
      divider
      disableGutters
      sx={{ gap: 1, flexWrap: "wrap", "&:last-child": { borderBottom: 0 } }}
    >
      {document.contentType.startsWith("image/") ? (
        <Box
          component="img"
          src={projectDocumentsApi.content(document)}
          alt={document.fileName}
          loading="lazy"
          onClick={() => setPreview(document)}
          sx={{
            width: 44,
            height: 38,
            objectFit: "cover",
            borderRadius: 1,
            bgcolor: "grey.100",
            cursor: "pointer",
          }}
        />
      ) : (
        <InsertDriveFileOutlined color="action" sx={{ width: 44 }} />
      )}
      <ListItemText
        primary={document.fileName}
        secondary={fileSize(document.size)}
        sx={{ flex: "1 1 160px", minWidth: 0, overflowWrap: "anywhere" }}
      />
      <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", flexWrap: "wrap" }}>
        {canPreviewProjectDocument(document) && (
          <Button
            size="small"
            startIcon={<OpenInNewRounded />}
            onClick={() => setPreview(document)}
            aria-label={translateUi("Mở ") + document.fileName}
          >{translateUi("Mở")}</Button>
        )}
        <Tooltip title={translateUi("Tải tệp gốc")}>
          <IconButton
            component="a"
            href={projectDocumentsApi.content(document, true)}
            size="small"
            aria-label={translateUi("Tải xuống ") + document.fileName}
          >
            <DownloadRounded fontSize="small" />
          </IconButton>
        </Tooltip>
        {link ? (
          <Button
            size="small"
            color="error"
            disabled={disabled}
            onClick={() => detach(document, link)}
          >{translateUi("Gỡ liên kết")}</Button>
        ) : (
          <>
            {document.links.length > 0 && (
              <Button
                size="small"
                startIcon={<LinkRounded />}
                onClick={() => setLinksId(document.id)}
              >
                {document.links.length} {translateUi("liên kết")}</Button>
            )}
            <Tooltip
              title={document.links.length ? translateUi("Xem liên kết đang dùng tài liệu") : translateUi("Xóa tài liệu")}
            >
              <span>
                <IconButton
                  size="small"
                  color="error"
                  disabled={disabled}
                  aria-label={translateUi("Xóa ") + document.fileName}
                  onClick={() =>
                    document.links.length ? setLinksId(document.id) : setDeleteTarget(document)
                  }
                >
                  <DeleteOutlineRounded fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          </>
        )}
      </Stack>
    </ListItem>
  );

  return (
    <>
      {visible && (
        <Card
          variant="outlined"
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes("Files")) event.preventDefault();
          }}
          onDrop={(event) => {
            event.preventDefault();
            if (!disabled && event.dataTransfer.files.length)
              upload(Array.from(event.dataTransfer.files));
          }}
          onPaste={(event) => {
            const pastedFiles = Array.from(event.clipboardData.files ?? []);
            if (!disabled && pastedFiles.length) {
              event.preventDefault();
              upload(pastedFiles);
            }
          }}
        >
          <CardContent>
            <Stack spacing={1.5}>
              <Stack
                direction={{ xs: "column", sm: "row" }}
                spacing={1}
                sx={{ justifyContent: "space-between", alignItems: { sm: "center" } }}
              >
                <Typography variant="h6">{translateUi("Tài liệu")}</Typography>
                <UploadButton disabled={disabled} onFiles={(files) => upload(files)} />
              </Stack>
              {!linksOf && !deleteTarget && status}
              {library.items.length > 0 ? (
                <List disablePadding>{library.items.map((document) => fileRow(document))}</List>
              ) : (
                !library.loading &&
                !library.error && (
                  <Typography color="text.secondary" variant="body2">{translateUi("Chưa có tài liệu. Chọn tệp hoặc kéo thả vào đây. Tối đa 20 MB mỗi tệp.")}</Typography>
                )
              )}
            </Stack>
          </CardContent>
        </Card>
      )}
      <Dialog
        open={Boolean(target)}
        onClose={busy ? undefined : onCloseTarget}
        fullWidth
        maxWidth="md"
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes("Files")) event.preventDefault();
        }}
        onDrop={(event) => {
          event.preventDefault();
          if (!disabled && target && event.dataTransfer.files.length)
            upload(Array.from(event.dataTransfer.files), target);
        }}
        onPaste={(event) => {
          const pastedFiles = Array.from(event.clipboardData.files ?? []);
          if (!disabled && target && pastedFiles.length) {
            event.preventDefault();
            upload(pastedFiles, target);
          }
        }}
      >
        <DialogTitle sx={{ overflowWrap: "anywhere" }}>{target?.label}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={1.5}>
            {target && status}
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
              <Autocomplete
                size="small"
                fullWidth
                options={candidates}
                value={candidates.find((item) => item.id === selectedId) ?? null}
                getOptionLabel={(item) => item.fileName}
                isOptionEqualToValue={(option, value) => option.id === value.id}
                onChange={(_, item) => setSelectedId(item?.id ?? "")}
                disabled={disabled}
                renderInput={(params) => <TextField {...params} label={translateUi("Chọn tài liệu đã có")} />}
              />
              <Button variant="outlined" disabled={!selectedId || disabled} onClick={attach}>{translateUi("Gắn vào")}</Button>
              <Box sx={{ whiteSpace: "nowrap" }}>
                <UploadButton disabled={disabled} onFiles={(files) => upload(files, target)} />
              </Box>
            </Stack>
            {attached.length ? (
              <List disablePadding>
                {attached.map((document) => fileRow(document, linkForTarget(document)))}
              </List>
            ) : (
              !library.loading && (
                <Typography color="text.secondary">{translateUi("Chưa đính kèm tài liệu. Có thể chọn tệp, kéo thả hoặc dán ảnh (Ctrl+V) vào hộp thoại này.")}</Typography>
              )
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onCloseTarget} disabled={busy}>{translateUi("Đóng")}</Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={Boolean(linksOf)}
        onClose={busy ? undefined : () => setLinksId("")}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle sx={{ overflowWrap: "anywhere" }}>{linksOf?.fileName}</DialogTitle>
        <DialogContent dividers>
          {linksOf && status}
          <List disablePadding>
            {linksOf?.links.map((link) => (
              <ListItem key={link.id} disableGutters sx={{ gap: 1 }}>
                <ListItemText primary={targetLabel(link)} />
                <Button color="error" disabled={disabled} onClick={() => detach(linksOf, link)}>{translateUi("Gỡ liên kết")}</Button>
              </ListItem>
            ))}
          </List>
          {linksOf?.links.length === 0 && (
            <Typography color="text.secondary">{translateUi("Tài liệu không còn liên kết.")}</Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setLinksId("")}>{translateUi("Đóng")}</Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={busy ? undefined : () => setDeleteTarget(undefined)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>{translateUi("Xóa tài liệu khỏi dự án?")}</DialogTitle>
        <DialogContent>
          {deleteTarget && status}
          <Typography sx={{ overflowWrap: "anywhere", mt: 1 }}>{deleteTarget?.fileName}</Typography>
        </DialogContent>
        <DialogActions>
          <Button autoFocus onClick={() => setDeleteTarget(undefined)} disabled={busy}>{translateUi("Hủy")}</Button>
          <Button
            variant="contained"
            color="error"
            disabled={disabled}
            onClick={() => {
              if (deleteTarget)
                void mutate(async () => {
                  await projectDocumentsApi.remove(deleteTarget);
                  setDeleteTarget(undefined);
                  showToast(translateUi("Đã xóa tài liệu khỏi dự án."));
                });
            }}
          >{translateUi("Xóa tài liệu")}</Button>
        </DialogActions>
      </Dialog>
      {preview && (
        <ProjectDocumentPreview
          key={preview.id}
          document={preview}
          onClose={() => setPreview(undefined)}
          onPreviousImage={
            previewIndex > 0 ? () => setPreview(gallery[previewIndex - 1]) : undefined
          }
          onNextImage={
            previewIndex >= 0 && previewIndex < gallery.length - 1
              ? () => setPreview(gallery[previewIndex + 1])
              : undefined
          }
        />
      )}
    </>
  );
}
