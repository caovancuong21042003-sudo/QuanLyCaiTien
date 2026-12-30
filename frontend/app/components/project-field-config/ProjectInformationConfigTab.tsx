import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Switch,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import ArrowUpwardRounded from "@mui/icons-material/ArrowUpwardRounded";
import ArrowDownwardRounded from "@mui/icons-material/ArrowDownwardRounded";
import type {
  KkvState,
  ProjectCatalogItem,
  ProjectCatalogKind,
  ProjectInformationField,
} from "../../domain/types";
import {
  informationDisplayModes,
  informationSections,
  projectCatalogLabels,
} from "../../domain/project-information";
import { BufferedTextField } from "../BufferedTextField";
import { createClientId } from "../../utils/id";
import { createTechnicalCode } from "../../utils/technical-code";
import { translateUi } from "../../i18n/ui-translate";
import { useI18n } from "../../i18n/i18n-context";

const formats = {
  text: "Văn bản",
  multiline: "Văn bản nhiều dòng",
  richText: "Văn bản định dạng",
  select: "Danh sách lựa chọn",
};
export function ProjectInformationConfigTab({
  state,
  updateState,
}: {
  state: KkvState;
  updateState: (updater: (s: KkvState) => KkvState) => void;
}) {
  useI18n();
  const [tab, setTab] = useState("catalogs");
  const [kind, setKind] = useState<ProjectCatalogKind>("category");
  const [draft, setDraft] = useState<ProjectCatalogItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectCatalogItem | null>(null);
  const [error, setError] = useState("");
  const parentKind =
    kind === "strategicMeasure"
      ? "category"
      : kind === "improvementItem"
        ? "strategicMeasure"
        : null;
  const items = state.projectCatalogItems
    .filter((i) => i.kind === kind)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, "vi"));
  const fields = [...state.projectInformationFields].sort(
    (a, b) => a.section.localeCompare(b.section) || a.sortOrder - b.sortOrder,
  );
  const patchField = (id: string, patch: Partial<ProjectInformationField>) =>
    updateState((s) => {
      const next = s.projectInformationFields.map((f) =>
        f.id === id ? { ...f, ...patch } : { ...f },
      );
      const fields = new Map(next.map((f) => [f.id, f]));
      const hierarchy = ["categoryId", "strategicMeasureId", "improvementItemId"] as const;
      const index = hierarchy.indexOf(id as (typeof hierarchy)[number]);
      if (index >= 0) {
        if (patch.visible === false || patch.required === false)
          for (const child of hierarchy.slice(index + 1))
            Object.assign(fields.get(child)!, {
              required: false,
              ...(patch.visible === false ? { visible: false } : {}),
            });
        if (patch.visible === true || patch.required === true)
          for (const parent of hierarchy.slice(0, index))
            Object.assign(fields.get(parent)!, {
              visible: true,
              ...(patch.required === true ? { required: true } : {}),
            });
      }
      return { ...s, projectInformationFields: next };
    });
  const referenced = (item: ProjectCatalogItem) =>
    state.projectCatalogItems.some((i) => i.parentId === item.id) ||
    state.projects.some((p) =>
      [p.categoryId, p.strategicMeasureId, p.improvementItemId, p.departmentId].includes(item.id),
    );
  const move = (field: ProjectInformationField, direction: number) => {
    const group = fields.filter((f) => f.section === field.section);
    const index = group.findIndex((f) => f.id === field.id);
    const next = index + direction;
    if (next < 0 || next >= group.length) return;
    [group[index], group[next]] = [group[next], group[index]];
    const orders = new Map(group.map((f, i) => [f.id, (i + 1) * 10]));
    updateState((s) => ({
      ...s,
      projectInformationFields: s.projectInformationFields.map((f) =>
        orders.has(f.id) ? { ...f, sortOrder: orders.get(f.id)! } : f,
      ),
    }));
  };
  const save = () => {
    if (!draft) return;
    if (!draft.label.trim() || (parentKind && !draft.parentId)) {
      setError(translateUi("Nhập tên và chọn danh mục cha."));
      return;
    }
    const item = {
      ...draft,
      label: draft.label.trim(),
      code:
        draft.code ||
        createTechnicalCode(
          draft.label,
          state.projectCatalogItems.filter((i) => i.kind === kind).map((i) => i.code),
        ),
    };
    updateState((s) => ({
      ...s,
      projectCatalogItems: [...s.projectCatalogItems.filter((i) => i.id !== item.id), item],
    }));
    setDraft(null);
    setError("");
  };
  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h6">{translateUi("Thông tin chung của dự án")}</Typography>
        <Typography color="text.secondary" variant="body2">{translateUi("Danh mục và bố cục dùng chung cho form tạo, chỉnh sửa và xem dự án.")}</Typography>
      </Box>
      <Tabs value={tab} onChange={(_, v) => setTab(v)}>
        <Tab value="catalogs" label={translateUi("Danh mục phân loại")} />
        <Tab value="fields" label={translateUi("Bố cục và trường thông tin")} />
      </Tabs>
      {tab === "catalogs" ? (
        <>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            sx={{ gap: 2, alignItems: { sm: "center" }, justifyContent: "space-between" }}
          >
            <TextField
              select
              label={translateUi("Loại danh mục")}
              value={kind}
              onChange={(e) => setKind(e.target.value as ProjectCatalogKind)}
              sx={{ minWidth: 260 }}
            >
              {Object.entries(projectCatalogLabels).map(([id, label]) => (
                <MenuItem key={id} value={id}>
                  {translateUi(label)}
                </MenuItem>
              ))}
            </TextField>
            <Button
              variant="contained"
              startIcon={<AddRounded />}
              onClick={() => {
                setError("");
                setDraft({
                  id: createClientId("project-catalog"),
                  kind,
                  code: "",
                  label: "",
                  parentId: null,
                  sortOrder: Math.max(0, ...items.map((i) => i.sortOrder)) + 10,
                  enabled: true,
                });
              }}
            >{translateUi("Thêm")} {translateUi(projectCatalogLabels[kind]).toLowerCase()}
            </Button>
          </Stack>
          <Paper variant="outlined" sx={{ overflow: "auto" }}>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>{translateUi("Tên")}</TableCell>
                  {parentKind && <TableCell>{translateUi(projectCatalogLabels[parentKind])}</TableCell>}
                  <TableCell>{translateUi("Trạng thái")}</TableCell>
                  <TableCell align="right">{translateUi("Thao tác")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>{item.label}</TableCell>
                    {parentKind && (
                      <TableCell>
                        {state.projectCatalogItems.find((i) => i.id === item.parentId)?.label}
                      </TableCell>
                    )}
                    <TableCell>
                      <Chip
                        size="small"
                        label={item.enabled ? translateUi("Đang sử dụng") : translateUi("Ngừng sử dụng")}
                        color={item.enabled ? "success" : "default"}
                      />
                    </TableCell>
                    <TableCell align="right">
                      <IconButton
                        aria-label={translateUi(`Sửa ${item.label}`)}
                        onClick={() => {
                          setError("");
                          setDraft({ ...item });
                        }}
                      >
                        <EditRounded />
                      </IconButton>
                      <Tooltip
                        title={
                          referenced(item)
                            ? translateUi("Danh mục đang được dùng; có thể ngừng sử dụng.")
                            : translateUi("Xóa danh mục")
                        }
                      >
                        <span>
                          <IconButton
                            color="error"
                            aria-label={translateUi(`Xóa ${item.label}`)}
                            disabled={referenced(item)}
                            onClick={() => setDeleteTarget(item)}
                          >
                            <DeleteOutlineRounded />
                          </IconButton>
                        </span>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
                {!items.length && (
                  <TableRow>
                    <TableCell colSpan={4}>{translateUi("Chưa có danh mục. Thêm danh mục để lựa chọn khi tạo dự án.")}</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Paper>
        </>
      ) : (
        <>
          <Alert severity="info">{translateUi("Tên dự án và tháng bắt đầu luôn được hiển thị và bắt buộc. Các trường còn lại có thể đổi tên, sắp xếp hoặc ẩn.")}</Alert>
          <Paper variant="outlined" sx={{ overflow: "auto" }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{translateUi("Thứ tự")}</TableCell>
                  <TableCell>{translateUi("Tên hiển thị")}</TableCell>
                  <TableCell>{translateUi("Nhóm")}</TableCell>
                  <TableCell>{translateUi("Định dạng")}</TableCell>
                  <TableCell>{translateUi("Hiển thị")}</TableCell>
                  <TableCell>{translateUi("Bắt buộc")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {fields.map((field) => {
                  const locked = ["name", "startMonth"].includes(field.id);
                  const siblings = fields.filter((f) => f.section === field.section);
                  const index = siblings.findIndex((f) => f.id === field.id);
                  return (
                    <TableRow key={field.id}>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>
                        <IconButton
                          size="small"
                          disabled={index === 0}
                          aria-label={translateUi(`Đưa ${field.label} lên`)}
                          onClick={() => move(field, -1)}
                        >
                          <ArrowUpwardRounded fontSize="small" />
                        </IconButton>
                        <IconButton
                          size="small"
                          disabled={index === siblings.length - 1}
                          aria-label={translateUi(`Đưa ${field.label} xuống`)}
                          onClick={() => move(field, 1)}
                        >
                          <ArrowDownwardRounded fontSize="small" />
                        </IconButton>
                      </TableCell>
                      <TableCell>
                        <BufferedTextField
                          size="small"
                          value={field.label}
                          onCommit={(label) => {
                            if (label.trim()) patchField(field.id, { label: label.trim() });
                          }}
                          fullWidth
                          sx={{ minWidth: 270 }}
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          select
                          size="small"
                          value={field.section}
                          onChange={(e) =>
                            patchField(field.id, {
                              section: e.target.value as ProjectInformationField["section"],
                            })
                          }
                        >
                          {Object.entries(informationSections).map(([id, name]) => (
                            <MenuItem key={id} value={id}>
                              {translateUi(name)}
                            </MenuItem>
                          ))}
                        </TextField>
                      </TableCell>
                      <TableCell>
                        <TextField
                          select
                          size="small"
                          value={field.displayMode}
                          onChange={(e) =>
                            patchField(field.id, {
                              displayMode: e.target.value as ProjectInformationField["displayMode"],
                            })
                          }
                        >
                          {informationDisplayModes(field.id).map((mode) => (
                            <MenuItem key={mode} value={mode}>
                              {translateUi(formats[mode])}
                            </MenuItem>
                          ))}
                        </TextField>
                      </TableCell>
                      <TableCell>
                        <Switch
                          checked={field.visible}
                          disabled={locked}
                          slotProps={{ input: { "aria-label": translateUi(`Hiển thị ${field.label}`) } }}
                          onChange={(e) =>
                            patchField(field.id, {
                              visible: e.target.checked,
                              required: e.target.checked && field.required,
                            })
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <Switch
                          checked={field.required}
                          disabled={locked}
                          slotProps={{ input: { "aria-label": translateUi(`Bắt buộc ${field.label}`) } }}
                          onChange={(e) =>
                            patchField(field.id, {
                              required: e.target.checked,
                              visible: e.target.checked || field.visible,
                            })
                          }
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Paper>
        </>
      )}
      {draft && (
        <Dialog open onClose={() => setDraft(null)} fullWidth maxWidth="sm">
          <DialogTitle>
            {state.projectCatalogItems.some((i) => i.id === draft.id) ? translateUi("Chỉnh sửa") : translateUi("Thêm")}{" "}
            {translateUi(projectCatalogLabels[kind]).toLowerCase()}
          </DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {error && <Alert severity="warning">{error}</Alert>}
              <TextField
                autoFocus
                required
                label={translateUi("Tên danh mục")}
                value={draft.label}
                onChange={(e) => setDraft({ ...draft, label: e.target.value })}
              />
              {parentKind && (
                <TextField
                  select
                  required
                  label={translateUi(projectCatalogLabels[parentKind])}
                  value={draft.parentId ?? ""}
                  onChange={(e) => setDraft({ ...draft, parentId: e.target.value || null })}
                >
                  <MenuItem value="">{translateUi("Chưa chọn")}</MenuItem>
                  {state.projectCatalogItems
                    .filter((i) => i.kind === parentKind && (i.enabled || i.id === draft.parentId))
                    .map((i) => (
                      <MenuItem key={i.id} value={i.id}>
                        {i.label}
                      </MenuItem>
                    ))}
                </TextField>
              )}
              <FormControlLabel
                label={translateUi("Cho phép chọn khi tạo dự án")}
                control={
                  <Switch
                    checked={draft.enabled}
                    onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                  />
                }
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDraft(null)}>{translateUi("Hủy")}</Button>
            <Button variant="contained" onClick={save}>{translateUi("Lưu")}</Button>
          </DialogActions>
        </Dialog>
      )}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>{translateUi("Xóa danh mục?")}</DialogTitle>
        <DialogContent>
          <Typography>{translateUi("Danh mục “")}{deleteTarget?.label}{translateUi("” sẽ bị xóa khỏi cấu hình.")}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)}>{translateUi("Hủy")}</Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              if (!deleteTarget) return;
              const removeId = deleteTarget.id;
              updateState((s) => ({
                ...s,
                projectCatalogItems: s.projectCatalogItems.filter((i) => i.id !== removeId),
              }));
              setDeleteTarget(null);
            }}
          >{translateUi("Xóa danh mục")}</Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
