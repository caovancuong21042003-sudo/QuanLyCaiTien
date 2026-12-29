import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Box, IconButton, Paper, Stack, Tooltip, Typography } from "@mui/material";
import FullscreenRounded from "@mui/icons-material/FullscreenRounded";
import FullscreenExitRounded from "@mui/icons-material/FullscreenExitRounded";
import PanToolAltRounded from "@mui/icons-material/PanToolAltRounded";
import VerticalAlignTopRounded from "@mui/icons-material/VerticalAlignTopRounded";
import { useI18n } from "../../i18n/i18n-context";

interface TableWorkspaceProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  height?: number | string;
  panMode?: { active: boolean; onToggle: () => void };
  panCellSelector?: string;
  onPanStart?: () => void;
}

interface DragState {
  pointerId: number;
  x: number;
  y: number;
  scrollLeft: number;
  scrollTop: number;
  pending: boolean;
  previousFocus: Element | null;
}

export function TableWorkspace({
  title,
  subtitle,
  actions,
  children,
  height = 560,
  panMode,
  panCellSelector,
  onPanStart,
}: TableWorkspaceProps) {
  const { tx } = useI18n();
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClick = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);

  useEffect(() => {
    if (!fullScreen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !document.querySelector('[role="dialog"], [role="menu"], [role="listbox"]')
      )
        setFullScreen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [fullScreen]);

  // Chỉ kéo để cuộn khi bắt đầu từ vùng trống, tránh chiếm thao tác của nút, ô nhập và editor.
  const isInteractive = (target: EventTarget | null) =>
    target instanceof Element &&
    Boolean(
      target.closest(
        "button, input, textarea, select, a, [role='button'], [role='combobox'], [contenteditable='true']",
      ),
    );
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || event.button !== 0 || !viewportRef.current) return;
    const interactive = isInteractive(event.target);
    const activeEditableInput =
      event.target instanceof HTMLElement &&
      event.target === document.activeElement &&
      Boolean(event.target.closest("input, textarea"));
    const pending = Boolean(
      panCellSelector &&
      !panMode?.active &&
      !event.shiftKey &&
      !activeEditableInput &&
      event.target instanceof Element &&
      event.target.closest(panCellSelector) &&
      (!interactive ||
        (event.target.closest("input, textarea") && !event.target.closest("[role='combobox']"))),
    );
    if (interactive && !pending) return;
    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      scrollLeft: viewportRef.current.scrollLeft,
      scrollTop: viewportRef.current.scrollTop,
      pending,
      previousFocus: document.activeElement,
    };
    if (!interactive) event.preventDefault();
    if (!pending) startDragging(event);
  };
  const startDragging = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    onPanStart?.();
    setDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !viewportRef.current) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (drag.pending) {
      if (Math.abs(dx) < 6 || Math.abs(dx) <= Math.abs(dy)) return;
      drag.pending = false;
      suppressClick.current = true;
      const focused = document.activeElement;
      if (
        focused instanceof HTMLElement &&
        focused !== drag.previousFocus &&
        viewportRef.current.contains(focused)
      ) {
        focused.blur();
      }
      startDragging(event);
    }
    event.preventDefault();
    viewportRef.current.scrollLeft = drag.scrollLeft - dx;
    viewportRef.current.scrollTop = drag.scrollTop - dy;
  };
  const stopDragging = (event: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
      setDragging(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId))
        event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <Paper
      variant="outlined"
      sx={
        fullScreen
          ? {
              position: "fixed",
              inset: 0,
              zIndex: (theme) => theme.zIndex.drawer - 1,
              borderRadius: 0,
              display: "flex",
              flexDirection: "column",
              bgcolor: "background.default",
            }
          : { overflow: "hidden" }
      }
    >
      <Stack
        direction="row"
        sx={{
          minHeight: 52,
          px: 1.5,
          gap: 1,
          alignItems: "center",
          borderBottom: 1,
          borderColor: "divider",
          bgcolor: "background.paper",
        }}
      >
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 750 }}>
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="caption" color="text.secondary" noWrap>
              {subtitle}
            </Typography>
          )}
        </Box>
        {actions}
        <Tooltip title={tx(panMode?.active ? "Quay lại chọn ô" : "Giữ chuột và kéo để cuộn bảng")}>
          {panMode ? (
            <IconButton
              size="small"
              color={panMode.active ? "primary" : "default"}
              aria-label={tx("Kéo để cuộn bảng")}
              aria-pressed={panMode.active}
              onClick={panMode.onToggle}
              sx={panMode.active ? { bgcolor: "action.selected" } : undefined}
            >
              <PanToolAltRounded fontSize="small" />
            </IconButton>
          ) : (
            <PanToolAltRounded
              color="action"
              fontSize="small"
              sx={{ display: { xs: "none", sm: "block" } }}
            />
          )}
        </Tooltip>
        <Tooltip title={tx("Về góc trên bên trái")}>
          <IconButton
            size="small"
            onClick={() => viewportRef.current?.scrollTo({ left: 0, top: 0, behavior: "smooth" })}
          >
            <VerticalAlignTopRounded />
          </IconButton>
        </Tooltip>
        <Tooltip
          title={tx(fullScreen ? "Thoát toàn màn hình (Esc)" : "Chỉ xem bảng toàn màn hình")}
        >
          <IconButton color="primary" onClick={() => setFullScreen((value) => !value)}>
            {fullScreen ? <FullscreenExitRounded /> : <FullscreenRounded />}
          </IconButton>
        </Tooltip>
      </Stack>
      <Box
        ref={viewportRef}
        role="region"
        aria-label={title}
        tabIndex={0}
        onPointerDownCapture={() => {
          suppressClick.current = false;
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={stopDragging}
        onPointerCancel={stopDragging}
        onLostPointerCapture={stopDragging}
        onPointerLeave={(event) => {
          if (dragRef.current?.pending) stopDragging(event);
        }}
        onClickCapture={(event) => {
          if (!suppressClick.current || event.detail === 0) return;
          suppressClick.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
        sx={{
          height: fullScreen ? "calc(100dvh - 53px)" : height,
          overflow: "auto",
          cursor: dragging ? "grabbing" : "grab",
          userSelect: dragging ? "none" : "auto",
          scrollbarWidth: "thin",
          bgcolor: "background.paper",
          "&:focus-visible": { outline: 2, outlineColor: "primary.main", outlineOffset: -2 },
        }}
      >
        {children}
      </Box>
    </Paper>
  );
}
