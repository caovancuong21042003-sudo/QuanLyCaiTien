import { useEffect, useRef, useState, type PointerEvent, type WheelEvent } from "react";
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import CloseRounded from "@mui/icons-material/CloseRounded";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import ZoomInRounded from "@mui/icons-material/ZoomInRounded";
import ZoomOutRounded from "@mui/icons-material/ZoomOutRounded";
import RestartAltRounded from "@mui/icons-material/RestartAltRounded";
import RotateLeftRounded from "@mui/icons-material/RotateLeftRounded";
import RotateRightRounded from "@mui/icons-material/RotateRightRounded";
import FullscreenRounded from "@mui/icons-material/FullscreenRounded";
import FullscreenExitRounded from "@mui/icons-material/FullscreenExitRounded";
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded";
import {
  projectDocumentsApi,
  workbookType,
  wordType,
  type ProjectDocument,
  type WorkbookPreview,
  type WorkbookPreviewCell,
  type WorkbookPreviewStyle,
  type WordPreviewBlock,
} from "../../services/project-documents-api";
import { translateUi } from "../../i18n/ui-translate";
import { useI18n } from "../../i18n/i18n-context";

export function ProjectDocumentPreview({
  document,
  onClose,
  onPreviousImage,
  onNextImage,
}: {
  document: ProjectDocument;
  onClose: () => void;
  onPreviousImage?: () => void;
  onNextImage?: () => void;
}) {
  useI18n();
  const url = projectDocumentsApi.content(document);
  const isImage = document.contentType.startsWith("image/");
  const [fullScreen, setFullScreen] = useState(false);
  useEffect(() => {
    if (!onPreviousImage && !onNextImage) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" && onPreviousImage) {
        event.preventDefault();
        onPreviousImage();
      } else if (event.key === "ArrowRight" && onNextImage) {
        event.preventDefault();
        onNextImage();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onNextImage, onPreviousImage]);
  return (
    <Dialog
      open
      onClose={onClose}
      fullScreen={fullScreen}
      fullWidth
      maxWidth={isImage || document.contentType === workbookType ? "xl" : "lg"}
    >
      <DialogTitle
        sx={{
          display: "flex",
          gap: 1,
          alignItems: "center",
          justifyContent: "space-between",
          py: 1.25,
        }}
      >
        <Typography variant="h6" component="span" sx={{ overflowWrap: "anywhere", fontSize: 17 }}>
          {document.fileName}
        </Typography>
        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", flexShrink: 0 }}>
          <Tooltip title={fullScreen ? translateUi("Thu gọn cửa sổ") : translateUi("Xem toàn màn hình")}>
            <IconButton
              size="small"
              aria-label={fullScreen ? translateUi("Thu gọn cửa sổ") : translateUi("Xem toàn màn hình")}
              onClick={() => setFullScreen((prev) => !prev)}
            >
              {fullScreen ? <FullscreenExitRounded fontSize="small" /> : <FullscreenRounded fontSize="small" />}
            </IconButton>
          </Tooltip>
          <IconButton onClick={onClose} aria-label={translateUi("Đóng xem trước tài liệu")} size="small">
            <CloseRounded />
          </IconButton>
        </Stack>
      </DialogTitle>
      <DialogContent
        dividers
        sx={{
          bgcolor: isImage ? "#0F172A" : "grey.50",
          p: isImage ? 0 : undefined,
          display: isImage ? "flex" : undefined,
          flexDirection: isImage ? "column" : undefined,
          overflow: isImage ? "hidden" : undefined,
        }}
      >
        {isImage && (
          <ImagePreview
            url={url}
            name={document.fileName}
            fullScreen={fullScreen}
            onPreviousImage={onPreviousImage}
            onNextImage={onNextImage}
          />
        )}
        {document.contentType === "application/pdf" && (
          <Box
            component="iframe"
            src={url}
            title={document.fileName}
            sx={{
              display: "block",
              width: "100%",
              height: fullScreen ? "calc(100vh - 150px)" : "72vh",
              border: 0,
            }}
          />
        )}
        {document.contentType === workbookType && (
          <ExcelPreview document={document} fullScreen={fullScreen} />
        )}
        {document.contentType === wordType && <WordPreview document={document} />}
      </DialogContent>
      <DialogActions>
        {(onPreviousImage || onNextImage) && (
          <>
            <Button size="small" disabled={!onPreviousImage} onClick={onPreviousImage}>{translateUi("Ảnh trước")}</Button>
            <Button size="small" disabled={!onNextImage} onClick={onNextImage}>{translateUi("Ảnh tiếp")}</Button>
          </>
        )}
        {(isImage || document.contentType === "application/pdf") && (
          <Button
            component="a"
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            startIcon={<OpenInNewRounded />}
          >
            {translateUi("Mở tab mới")}
          </Button>
        )}
        <Button
          component="a"
          href={projectDocumentsApi.content(document, true)}
          startIcon={<DownloadRounded />}
        >{translateUi("Tải tệp gốc")}</Button>
        <Button onClick={onClose}>{translateUi("Đóng")}</Button>
      </DialogActions>
    </Dialog>
  );
}

const MIN_IMAGE_ZOOM = 0.25;
const MAX_IMAGE_ZOOM = 4;

function clampZoom(value: number) {
  return Math.max(MIN_IMAGE_ZOOM, Math.min(MAX_IMAGE_ZOOM, Math.round(value * 100) / 100));
}

function ImagePreview({
  url,
  name,
  fullScreen,
  onPreviousImage,
  onNextImage,
}: {
  url: string;
  name: string;
  fullScreen: boolean;
  onPreviousImage?: () => void;
  onNextImage?: () => void;
}) {
  useI18n();
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  useEffect(() => {
    setScale(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
    setNaturalSize(null);
    setLoading(true);
    setError(false);
  }, [url]);

  const resetView = () => {
    setScale(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  };

  const adjustZoom = (delta: number) => {
    setScale((prev) => {
      const next = clampZoom(prev + delta);
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
        return;
      if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        adjustZoom(0.25);
      } else if (event.key === "-") {
        event.preventDefault();
        adjustZoom(-0.25);
      } else if (event.key === "0") {
        event.preventDefault();
        resetView();
      } else if (event.key.toLowerCase() === "r") {
        event.preventDefault();
        setRotation((prev) => (prev + 90) % 360);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleWheel = (event: WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const delta = event.deltaY < 0 ? 0.2 : -0.2;
    adjustZoom(delta);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || scale <= 1) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.x,
      originY: offset.y,
    };
    setDragging(true);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setOffset({
      x: drag.originX + (event.clientX - drag.startX),
      y: drag.originY + (event.clientY - drag.startY),
    });
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
      setDragging(false);
    }
  };

  const handleDoubleClick = () => {
    if (scale > 1.05) {
      setScale(1);
      setOffset({ x: 0, y: 0 });
    } else {
      setScale(2);
    }
  };

  if (error) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="warning">{translateUi("Không tải được ảnh. Có thể thử tải tệp gốc.")}</Alert>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        flex: 1,
        height: fullScreen ? "calc(100vh - 116px)" : "72vh",
        minHeight: 380,
        bgcolor: "#0F172A",
        userSelect: "none",
      }}
    >
      {/* Thanh công cụ xem ảnh */}
      <Stack
        direction="row"
        sx={{
          px: 1.5,
          py: 0.75,
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
          flexWrap: "wrap",
          bgcolor: "rgba(15, 23, 42, 0.92)",
          borderBottom: "1px solid rgba(255,255,255,0.12)",
          color: "#F8FAFC",
          zIndex: 2,
        }}
      >
        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
          <Tooltip title={translateUi("Thu nhỏ (-)")}>
            <span>
              <IconButton
                size="small"
                disabled={scale <= MIN_IMAGE_ZOOM}
                onClick={() => adjustZoom(-0.25)}
                aria-label={translateUi("Thu nhỏ ảnh")}
                sx={{ color: "#E2E8F0", "&.Mui-disabled": { color: "rgba(226,232,240,0.3)" } }}
              >
                <ZoomOutRounded fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Typography
            variant="caption"
            sx={{ minWidth: 46, textAlign: "center", fontWeight: 700, color: "#F8FAFC" }}
          >
            {Math.round(scale * 100)}%
          </Typography>
          <Tooltip title={translateUi("Phóng to (+)")}>
            <span>
              <IconButton
                size="small"
                disabled={scale >= MAX_IMAGE_ZOOM}
                onClick={() => adjustZoom(0.25)}
                aria-label={translateUi("Phóng to ảnh")}
                sx={{ color: "#E2E8F0", "&.Mui-disabled": { color: "rgba(226,232,240,0.3)" } }}
              >
                <ZoomInRounded fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Divider orientation="vertical" flexItem sx={{ borderColor: "rgba(255,255,255,0.15)", mx: 0.5 }} />
          <Tooltip title={translateUi("Xoay trái 90°")}>
            <IconButton
              size="small"
              onClick={() => setRotation((prev) => (prev - 90 + 360) % 360)}
              aria-label={translateUi("Xoay trái 90°")}
              sx={{ color: "#E2E8F0" }}
            >
              <RotateLeftRounded fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title={translateUi("Xoay phải 90° (R)")}>
            <IconButton
              size="small"
              onClick={() => setRotation((prev) => (prev + 90) % 360)}
              aria-label={translateUi("Xoay phải 90°")}
              sx={{ color: "#E2E8F0" }}
            >
              <RotateRightRounded fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title={translateUi("Đặt lại góc nhìn (0)")}>
            <IconButton
              size="small"
              onClick={resetView}
              aria-label={translateUi("Đặt lại góc nhìn")}
              sx={{ color: "#E2E8F0" }}
            >
              <RestartAltRounded fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>

        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          {naturalSize && (
            <Typography variant="caption" sx={{ color: "rgba(226,232,240,0.75)" }}>
              {naturalSize.width} × {naturalSize.height} px
            </Typography>
          )}
          <Typography variant="caption" sx={{ color: "rgba(226,232,240,0.65)", display: { xs: "none", sm: "block" } }}>
            {translateUi("Lăn chuột để phóng to · Kéo để di chuyển · Nhấp đúp để zoom")}
          </Typography>
        </Stack>
      </Stack>

      {/* Vùng hiển thị ảnh tương tác */}
      <Box
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        sx={{
          position: "relative",
          flex: 1,
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: scale > 1 ? (dragging ? "grabbing" : "grab") : "zoom-in",
        }}
      >
        {loading && (
          <CircularProgress size={32} sx={{ position: "absolute", color: "#38BDF8" }} />
        )}
        <Box
          component="img"
          src={url}
          alt={name}
          draggable={false}
          onLoad={(event) => {
            const img = event.currentTarget;
            setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
            setLoading(false);
          }}
          onError={() => {
            setLoading(false);
            setError(true);
          }}
          sx={{
            display: "block",
            maxWidth: "92%",
            maxHeight: "92%",
            objectFit: "contain",
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale}) rotate(${rotation}deg)`,
            transition: dragging ? "none" : "transform 140ms ease-out",
            boxShadow: "0 16px 40px rgba(0,0,0,0.45)",
            borderRadius: 0.5,
          }}
        />

        {onPreviousImage && (
          <Tooltip title={translateUi("Ảnh trước (←)")}>
            <IconButton
              aria-label={translateUi("Ảnh trước")}
              onClick={(event) => {
                event.stopPropagation();
                onPreviousImage();
              }}
              sx={{
                position: "absolute",
                left: 14,
                top: "50%",
                transform: "translateY(-50%)",
                bgcolor: "rgba(15,23,42,0.7)",
                color: "#F8FAFC",
                border: "1px solid rgba(255,255,255,0.2)",
                "&:hover": { bgcolor: "rgba(15,23,42,0.92)" },
              }}
            >
              <ChevronLeftRounded />
            </IconButton>
          </Tooltip>
        )}

        {onNextImage && (
          <Tooltip title={translateUi("Ảnh tiếp (→)")}>
            <IconButton
              aria-label={translateUi("Ảnh tiếp")}
              onClick={(event) => {
                event.stopPropagation();
                onNextImage();
              }}
              sx={{
                position: "absolute",
                right: 14,
                top: "50%",
                transform: "translateY(-50%)",
                bgcolor: "rgba(15,23,42,0.7)",
                color: "#F8FAFC",
                border: "1px solid rgba(255,255,255,0.2)",
                "&:hover": { bgcolor: "rgba(15,23,42,0.92)" },
              }}
            >
              <ChevronRightRounded />
            </IconButton>
          </Tooltip>
        )}
      </Box>
    </Box>
  );
}

function columnLabel(column: number) {
  let label = "";
  while (column > 0) {
    column--;
    label = String.fromCharCode(65 + (column % 26)) + label;
    column = Math.floor(column / 26);
  }
  return label;
}

function ExcelPreview({
  document,
  fullScreen = false,
}: {
  document: ProjectDocument;
  fullScreen?: boolean;
}) {
  useI18n();
  const [position, setPosition] = useState({ sheet: "", row: 1, column: 1 });
  const [jumpRowDraft, setJumpRowDraft] = useState("1");
  const [view, setView] = useState<WorkbookPreview>();
  const [activeCell, setActiveCell] = useState<WorkbookPreviewCell>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setActiveCell(undefined);
    void projectDocumentsApi
      .workbook(document, position.sheet, position.row, position.column, controller.signal)
      .then(
        (data) => {
          if (!controller.signal.aborted) {
            setView(data);
            setJumpRowDraft(String(data.row));
            setLoading(false);
          }
        },
        (error: Error) => {
          if (!controller.signal.aborted) {
            setError(error.message);
            setLoading(false);
          }
        },
      );
    return () => controller.abort();
  }, [document, position]);
  const changePage = (row: number, column: number) => {
    if (view) setPosition({ sheet: view.sheet, row, column });
  };
  const jumpToRow = () => {
    if (!view) return;
    const parsed = Math.trunc(Number(jumpRowDraft));
    if (!Number.isFinite(parsed)) return;
    const targetRow = Math.max(1, Math.min(view.lastRow, parsed));
    setJumpRowDraft(String(targetRow));
    if (targetRow !== view.row) changePage(targetRow, view.column);
  };
  const reading = loading || Boolean(error);
  const endRow = view ? (view.endRow ?? view.row + view.rows.length - 1) : 0;
  const endColumn = view ? (view.endColumn ?? view.column + (view.rows[0]?.length ?? 0) - 1) : 0;
  return (
    <Stack spacing={1.5}>
      {view && (
        <Stack
          direction={{ xs: "column", md: "row" }}
          spacing={1}
          sx={{ alignItems: { md: "center" } }}
        >
          <TextField
            select
            label="Sheet"
            size="small"
            value={view.sheet}
            disabled={loading}
            onChange={(event) => setPosition({ sheet: event.target.value, row: 1, column: 1 })}
            sx={{ minWidth: 170, maxWidth: 280 }}
          >
            {view.sheets.map((sheet) => (
              <MenuItem value={sheet} key={sheet}>
                {sheet}
              </MenuItem>
            ))}
          </TextField>
          <Stack direction="row" sx={{ flexWrap: "wrap", alignItems: "center" }}>
            <Button
              size="small"
              disabled={reading || view.row === 1}
              onClick={() =>
                changePage(Math.max(1, view.row - (view.rowPageSize ?? 60)), view.column)
              }
            >{translateUi("Hàng trước")}</Button>
            <Button
              size="small"
              disabled={reading || endRow >= view.lastRow}
              onClick={() => changePage(endRow + 1, view.column)}
            >{translateUi("Hàng tiếp")}</Button>
            <Button
              size="small"
              disabled={reading || view.column === 1}
              onClick={() =>
                changePage(view.row, Math.max(1, view.column - (view.columnPageSize ?? 24)))
              }
            >{translateUi("Cột trước")}</Button>
            <Button
              size="small"
              disabled={reading || endColumn >= view.lastColumn}
              onClick={() => changePage(view.row, endColumn + 1)}
            >{translateUi("Cột tiếp")}</Button>
          </Stack>
          {view.lastRow > (view.rowPageSize ?? 60) && (
            <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
              <TextField
                size="small"
                type="number"
                label={translateUi("Tới hàng")}
                value={jumpRowDraft}
                disabled={reading}
                slotProps={{ htmlInput: { min: 1, max: view.lastRow, step: 1 } }}
                onChange={(event) => setJumpRowDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    jumpToRow();
                  }
                }}
                sx={{ width: 108 }}
              />
              <Button size="small" variant="outlined" disabled={reading} onClick={jumpToRow}>{translateUi("Đi")}</Button>
            </Stack>
          )}
          <Typography variant="caption" color="text.secondary">{translateUi("Hàng")} {view.row}–{endRow} / {view.lastRow} {translateUi("· Cột")} {columnLabel(view.column)}–
            {columnLabel(endColumn)}
          </Typography>
        </Stack>
      )}
      {loading && <CircularProgress size={22} aria-label={translateUi("Đang đọc tệp Excel")} />}
      {error && <Alert severity="warning">{error}</Alert>}
      {!reading && view && (
        <>
          <Paper variant="outlined" sx={{ p: 1, minHeight: 40, overflowWrap: "anywhere" }}>
            <Typography variant="body2" color={activeCell ? "text.primary" : "text.secondary"}>
              {activeCell
                ? [activeCell.address, activeCell.formula || activeCell.value || translateUi("Ô trống")].join(
                    " · ",
                  )
                : translateUi("Chọn một ô để xem giá trị hoặc công thức.")}
            </Typography>
          </Paper>
          <ExcelSheetGrid
            view={view}
            activeAddress={activeCell?.address}
            fullScreen={fullScreen}
            onCell={setActiveCell}
          />
        </>
      )}
    </Stack>
  );
}

function ExcelSheetGrid({
  view,
  activeAddress,
  fullScreen = false,
  onCell,
}: {
  view: WorkbookPreview;
  activeAddress?: string;
  fullScreen?: boolean;
  onCell: (cell: WorkbookPreviewCell) => void;
}) {
  useI18n();
  const rowHeaders =
    view.rowDimensions ??
    view.rows.map((_, index) => ({
      index: view.row + index,
      size: 30,
    }));
  const columnHeaders =
    view.columnDimensions ??
    (view.rows[0] ?? []).map((_, index) => ({
      index: view.column + index,
      size: 100,
    }));
  if (!rowHeaders.length || !columnHeaders.length)
    return <Alert severity="info">{translateUi("Vùng này chỉ có hàng hoặc cột đã ẩn.")}</Alert>;

  const rowHeadingWidth = 52;
  const tableWidth = columnHeaders.reduce((width, column) => width + column.size, rowHeadingWidth);
  const gridLine = view.showGridLines === false ? "none" : "1px solid #dfe4e8";
  const border = (line: WorkbookPreviewStyle["top"] | undefined, fallback = "none") =>
    line ? `${line.width}px ${line.style} ${line.color}` : fallback;
  const headerSx = {
    bgcolor: "#edf1f3",
    color: "#41535c",
    textAlign: "center",
    p: 0,
    fontSize: "0.72rem",
    fontWeight: 650,
    borderRight: "1px solid #d3dbe0",
    borderBottom: "1px solid #d3dbe0",
    lineHeight: 1,
  } as const;

  return (
    <TableContainer
      component={Paper}
      variant="outlined"
      sx={{ maxHeight: fullScreen ? "calc(100vh - 245px)" : "60vh", bgcolor: "white" }}
    >
      <Table
        stickyHeader
        size="small"
        aria-label={"Sheet " + view.sheet}
        sx={{ tableLayout: "fixed", width: tableWidth }}
      >
        <colgroup>
          <col style={{ width: rowHeadingWidth }} />
          {columnHeaders.map((column) => (
            <col key={column.index} style={{ width: column.size }} />
          ))}
        </colgroup>
        <TableHead>
          <TableRow sx={{ height: 26 }}>
            <TableCell scope="col" aria-label={translateUi("Số hàng")} sx={{ ...headerSx, left: 0, zIndex: 3 }} />
            {columnHeaders.map((column) => (
              <TableCell key={column.index} scope="col" sx={headerSx}>
                {columnLabel(column.index)}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {view.rows.map((cells, index) => {
            const row = rowHeaders[index];
            return (
              <TableRow key={row.index} sx={{ height: row.size }}>
                <TableCell
                  scope="row"
                  component="th"
                  sx={{ ...headerSx, position: "sticky", left: 0, zIndex: 1 }}
                >
                  {row.index}
                </TableCell>
                {cells.map((cell) => {
                  const style = cell.style;
                  const active = activeAddress === cell.address;
                  return (
                    <TableCell
                      key={cell.address}
                      padding="none"
                      rowSpan={cell.rowSpan}
                      colSpan={cell.columnSpan}
                      style={{
                        position: "relative",
                        backgroundColor: style?.fill ?? "#ffffff",
                        borderTop: border(style?.top),
                        borderRight: border(style?.right, style?.fill ? "none" : gridLine),
                        borderBottom: border(style?.bottom, style?.fill ? "none" : gridLine),
                        borderLeft: border(style?.left),
                      }}
                    >
                      <ButtonBase
                        aria-label={cell.address + (cell.formula ? translateUi(" · Có công thức") : "")}
                        aria-pressed={active}
                        onClick={() => onCell(cell)}
                        sx={{
                          position: "absolute",
                          inset: 0,
                          overflow: "hidden",
                          flexDirection: "column",
                          alignItems: "stretch",
                          justifyContent:
                            style?.verticalAlign === "start"
                              ? "flex-start"
                              : style?.verticalAlign === "end"
                                ? "flex-end"
                                : "center",
                          px: 0.5,
                          boxShadow: active ? "inset 0 0 0 2px #17616b" : undefined,
                          "&.Mui-focusVisible": { boxShadow: "inset 0 0 0 2px #17616b" },
                        }}
                      >
                        <Box
                          component="span"
                          style={{ fontFamily: style?.font || "Arial, sans-serif" }}
                          sx={{
                            display: "block",
                            overflow: "hidden",
                            textAlign: style?.align ?? "left",
                            color: style?.color ?? "#222222",
                            fontSize: style ? `${style.fontSize}pt` : "0.875rem",
                            lineHeight: 1.2,
                            fontWeight: style?.bold ? 700 : 400,
                            fontStyle: style?.italic ? "italic" : "normal",
                            textDecoration:
                              [
                                style?.underline ? "underline" : "",
                                style?.strikethrough ? "line-through" : "",
                              ]
                                .filter(Boolean)
                                .join(" ") || "none",
                            whiteSpace: style?.wrap ? "pre-wrap" : "nowrap",
                            overflowWrap: style?.wrap ? "anywhere" : "normal",
                            textOverflow: style?.wrap ? "clip" : "ellipsis",
                            paddingInlineStart:
                              style?.align === "left" ? style.indent * 8 + "px" : undefined,
                            paddingInlineEnd:
                              style?.align === "right" ? style.indent * 8 + "px" : undefined,
                          }}
                        >
                          {cell.value || (cell.formula ? "ƒ" : "")}
                        </Box>
                      </ButtonBase>
                    </TableCell>
                  );
                })}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

function WordBlocks({
  blocks,
  document,
}: {
  blocks: WordPreviewBlock[];
  document: ProjectDocument;
}) {
  useI18n();
  return blocks.map((block, index) =>
    block.kind === "table" ? (
      <TableContainer key={index} sx={{ my: 1 }}>
        <Table size="small">
          <TableBody>
            {block.rows?.map((row, rowIndex) => (
              <TableRow key={rowIndex}>
                {row.map((cell, columnIndex) => (
                  <TableCell
                    key={columnIndex}
                    sx={{ border: 1, borderColor: "divider", verticalAlign: "top" }}
                  >
                    <WordBlocks blocks={cell} document={document} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    ) : (
      <Typography
        key={index}
        component="div"
        variant={block.kind === "heading" ? "h5" : block.kind === "subheading" ? "h6" : "body2"}
        sx={{ my: 0.75, whiteSpace: "pre-wrap", overflowWrap: "anywhere", minHeight: "1em" }}
      >
        {block.runs?.map((run, runIndex) =>
          run.imageId ? (
            <WordEmbeddedImage key={runIndex} document={document} imageId={run.imageId} />
          ) : (
            <Box
              component="span"
              key={runIndex}
              sx={{
                fontWeight: run.bold ? 700 : undefined,
                fontStyle: run.italic ? "italic" : undefined,
              }}
            >
              {run.text}
            </Box>
          ),
        )}
      </Typography>
    ),
  );
}

function WordEmbeddedImage({
  document,
  imageId,
}: {
  document: ProjectDocument;
  imageId: string;
}) {
  useI18n();
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <Alert severity="info" sx={{ my: 1 }}>{translateUi("Ảnh nhúng không hiển thị được trong bản xem trước. Hãy tải tệp gốc để xem đầy đủ.")}</Alert>
    );
  }
  return (
    <Tooltip title={translateUi("Ảnh trong tài liệu")}>
      <Box
        component="img"
        src={projectDocumentsApi.wordImage(document, imageId)}
        alt={translateUi("Ảnh trong tài liệu")}
        loading="lazy"
        onError={() => setFailed(true)}
        sx={{ display: "block", maxWidth: "100%", my: 1 }}
      />
    </Tooltip>
  );
}

function WordPreview({ document }: { document: ProjectDocument }) {
  useI18n();
  const [blocks, setBlocks] = useState<WordPreviewBlock[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void projectDocumentsApi.word(document, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setBlocks(data);
      },
      (error: Error) => {
        if (!controller.signal.aborted) setError(error.message);
      },
    );
    return () => controller.abort();
  }, [document]);
  if (error) return <Alert severity="warning">{error}</Alert>;
  if (!blocks) return <CircularProgress size={22} aria-label={translateUi("Đang đọc tài liệu Word")} />;
  if (!blocks.length)
    return <Typography color="text.secondary">{translateUi("Tài liệu chưa có nội dung hiển thị.")}</Typography>;
  return (
    <Paper variant="outlined" sx={{ maxWidth: 860, mx: "auto", p: { xs: 2, md: 4 } }}>
      <WordBlocks blocks={blocks} document={document} />
    </Paper>
  );
}
