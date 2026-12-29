import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { Box, Button, Divider, Paper, Popper, Stack, Typography } from "@mui/material";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";
import type { CalculationResult, TraceEntry } from "../../domain/calculation-result";
import type { KkvState, NumericValue, ProjectFieldDefinition } from "../../domain/types";
import {
  effectiveMonthlyField,
  effectiveProjectField,
  fieldDefinitionForProject,
  formatFieldValue,
  numericValueNotes,
  summaryMetricAsField,
} from "../../domain/metadata";
import { CalculationReader as FormulaEngine } from "../../services/calculation-reader";
import { useI18n } from "../../i18n/i18n-context";
import { translateMonth, translateUi } from "../../i18n/ui-translate";

export interface FormulaHoverValue {
  key: string;
  label: string;
  context?: string;
  value: string;
  formula?: string;
  children?: FormulaHoverValue[];
}

export interface FormulaHoverContent {
  formula: string;
  inputs?: FormulaHoverValue[];
  result?: string;
}

type FormulaHoverSource = string | FormulaHoverContent | (() => FormulaHoverContent | undefined);

interface HoveredFormula {
  anchor: HTMLElement;
  content: FormulaHoverContent;
}

interface FormulaHoverCardHandle {
  schedule: (
    anchor: HTMLElement,
    content: FormulaHoverContent | (() => FormulaHoverContent | undefined),
  ) => void;
  hide: () => void;
  scheduleHide: () => void;
  suppressUntilPointerUp: () => void;
}

interface BuildFormulaHoverContentOptions {
  formula?: string;
  result?: CalculationResult;
  state: KkvState;
  projectId?: string;
  resultField?: ProjectFieldDefinition;
}

const HOVER_DELAY_MS = 350;
const HIDE_DELAY_MS = 200;
const MAX_DEPENDENCY_DEPTH = 5;

function fieldForProject(
  state: KkvState,
  field: ProjectFieldDefinition,
  projectId?: string,
): ProjectFieldDefinition {
  if (!projectId) return field;
  if (field.scope === "project") return effectiveProjectField(state, projectId, field);
  if (field.scope === "monthly") return effectiveMonthlyField(state, projectId, field);
  return field;
}

function notesForProjectField(
  state: KkvState,
  field: ProjectFieldDefinition,
  projectId?: string,
): Pick<NumericValue, "leftNote" | "rightNote"> | undefined {
  if (!projectId || field.scope !== "project") return undefined;
  const stored = state.fieldValues.find(
    (item) => item.projectId === projectId && item.fieldId === field.id,
  )?.value;
  return numericValueNotes(stored);
}

function formulaValue(
  value: unknown,
  field: ProjectFieldDefinition,
  notes?: Pick<NumericValue, "leftNote" | "rightNote">,
) {
  return formatFieldValue(
    value,
    {
      ...field,
      // Hover hiển thị giá trị dùng để tính tiếp, không ép theo mức làm tròn của ô trên bảng.
      displayPrecision: Math.max(field.displayPrecision ?? 4, 4),
    },
    notes,
  );
}

function traceValue(
  entry: TraceEntry,
  state: KkvState,
  fallbackProjectId?: string,
  showProject: boolean = false,
): FormulaHoverValue | null {
  const projectId = entry.projectId ?? fallbackProjectId;
  const summaryMetric = state.monthlySummaryMetrics.find((metric) => metric.id === entry.fieldId);
  const baseField =
    (projectId
      ? fieldDefinitionForProject(state, projectId, entry.fieldId)
      : state.fieldDefinitions.find((field) => field.id === entry.fieldId)) ??
    (summaryMetric ? summaryMetricAsField(summaryMetric) : undefined);
  if (!baseField) return null;
  const field = fieldForProject(state, baseField, projectId);
  const project = state.projects.find((item) => item.id === projectId);
  const column = state.monthlyColumns.find((item) => item.id === entry.columnId);
  const context = [
    showProject ? project?.name : undefined,
    column?.label,
    entry.month ? translateMonth(entry.month) : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    key: `${projectId ?? "shared"}|${entry.fieldId}|${entry.label}|${entry.columnId ?? "project"}|${entry.month ?? 0}`,
    label: summaryMetric ? entry.label || field.label : field.label,
    context: context || undefined,
    value: formulaValue(entry.value, field, notesForProjectField(state, field, projectId)),
  };
}

function dependencyFormula(
  entry: TraceEntry,
  state: KkvState,
  engine: FormulaEngine,
  fallbackProjectId?: string,
): string | undefined {
  const projectId = entry.projectId ?? fallbackProjectId;
  if (!projectId) return undefined;
  const field = fieldDefinitionForProject(state, projectId, entry.fieldId);
  if (!field) return undefined;
  const summaryMetric = state.monthlySummaryMetrics.find((metric) => metric.id === entry.fieldId);
  // Nhãn khác nhãn field nghĩa là trace của một dòng/cột tổng hợp. Không được gán nhầm
  // công thức field tháng cho node tổng hợp đó.
  if (summaryMetric && entry.label && entry.label !== field.label) return undefined;
  const month = entry.month ?? state.periods.at(-1)?.month ?? 12;
  return engine.formulaExpression(
    projectId,
    entry.fieldId,
    state.selectedYear,
    month,
    entry.columnId,
  );
}

function buildDependencyTree(
  trace: TraceEntry[],
  state: KkvState,
  fallbackProjectId?: string,
  showProject: boolean = false,
): FormulaHoverValue[] {
  const roots: FormulaHoverValue[] = [];
  const stack: Array<{ depth: number; node: FormulaHoverValue }> = [];
  const engine = new FormulaEngine(state);

  trace.forEach((entry) => {
    const depth = Math.min(entry.referenceDepth ?? 0, MAX_DEPENDENCY_DEPTH);
    const value = traceValue(entry, state, fallbackProjectId, showProject);
    if (!value) return;
    const node: FormulaHoverValue = {
      ...value,
      formula: dependencyFormula(entry, state, engine, fallbackProjectId),
      children: [],
    };

    while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
    const parent = stack.at(-1)?.node;
    if (parent && depth > 0) parent.children?.push(node);
    else roots.push(node);
    stack.push({ depth, node });
  });

  const removeDuplicateSiblings = (items: FormulaHoverValue[]): FormulaHoverValue[] => {
    const seen = new Map<string, FormulaHoverValue>();
    items.forEach((item) => {
      const children = removeDuplicateSiblings(item.children ?? []);
      const normalized = { ...item, children };
      const existing = seen.get(item.key);
      if (!existing) {
        seen.set(item.key, normalized);
        return;
      }
      existing.children = removeDuplicateSiblings([...(existing.children ?? []), ...children]);
      existing.formula ||= normalized.formula;
    });
    return [...seen.values()];
  };

  return removeDuplicateSiblings(roots);
}

export function buildFormulaHoverContent({
  formula,
  result,
  state,
  projectId,
  resultField,
}: BuildFormulaHoverContentOptions): FormulaHoverContent | undefined {
  if (!formula) return undefined;
  if (!result || !resultField) return { formula };

  const directTrace = result.trace.filter((entry) => (entry.referenceDepth ?? 0) === 0);
  const traceProjectIds = new Set(directTrace.map((entry) => entry.projectId).filter(Boolean));
  const inputs = buildDependencyTree(result.trace, state, projectId, traceProjectIds.size > 1);
  const decoratedResultField = fieldForProject(state, resultField, projectId);
  const resultValue = result.value.kind === "scalar" ? result.value.value : null;

  return {
    formula,
    inputs,
    result:
      result.state === "Error"
        ? translateUi("Lỗi công thức")
        : formulaValue(
            resultValue,
            decoratedResultField,
            notesForProjectField(state, decoratedResultField, projectId),
          ),
  };
}

const FormulaHoverCard = forwardRef<FormulaHoverCardHandle>(function FormulaHoverCard(_, ref) {
  const { tx } = useI18n();
  const [hovered, setHovered] = useState<HoveredFormula | null>(null);
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerDownRef = useRef(false);

  const clearOpenTimer = useCallback(() => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
  }, []);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearOpenTimer();
    clearCloseTimer();
    setHovered((current) => (current ? null : current));
  }, [clearCloseTimer, clearOpenTimer]);

  const scheduleHide = useCallback(() => {
    clearOpenTimer();
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      setHovered((current) => (current ? null : current));
    }, HIDE_DELAY_MS);
  }, [clearCloseTimer, clearOpenTimer]);

  useImperativeHandle(
    ref,
    () => ({
      schedule: (anchor, content) => {
        clearOpenTimer();
        clearCloseTimer();
        if (pointerDownRef.current) return;
        openTimerRef.current = setTimeout(() => {
          openTimerRef.current = null;
          if (pointerDownRef.current) return;
          const resolved = typeof content === "function" ? content() : content;
          if (resolved) {
            setExpandedKeys(new Set());
            setHovered({ anchor, content: resolved });
          }
        }, HOVER_DELAY_MS);
      },
      hide,
      scheduleHide,
      suppressUntilPointerUp: () => {
        pointerDownRef.current = true;
        hide();
      },
    }),
    [clearCloseTimer, clearOpenTimer, hide, scheduleHide],
  );

  useEffect(() => {
    // Kéo bảng được ưu tiên hơn hover; chỉ cho phép hover lại sau khi đã thả chuột.
    const releasePointer = () => {
      pointerDownRef.current = false;
    };
    window.addEventListener("pointerup", releasePointer, true);
    window.addEventListener("pointercancel", releasePointer, true);
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") hide();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      clearOpenTimer();
      clearCloseTimer();
      window.removeEventListener("pointerup", releasePointer, true);
      window.removeEventListener("pointercancel", releasePointer, true);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [clearCloseTimer, clearOpenTimer, hide]);

  const expandableKeys = (() => {
    const keys: string[] = [];
    const visit = (items: FormulaHoverValue[]) =>
      items.forEach((item) => {
        if (item.formula || item.children?.length) keys.push(item.key);
        visit(item.children ?? []);
      });
    visit(hovered?.content.inputs ?? []);
    return [...new Set(keys)];
  })();

  const renderDependency = (input: FormulaHoverValue, depth = 0) => {
    const expandable = Boolean(input.formula || input.children?.length);
    const expanded = expandedKeys.has(input.key);
    return (
      <Box key={`${depth}-${input.key}`} sx={{ minWidth: 0 }}>
        <Stack
          direction="row"
          onClick={
            expandable
              ? () =>
                  setExpandedKeys((current) => {
                    const next = new Set(current);
                    if (next.has(input.key)) next.delete(input.key);
                    else next.add(input.key);
                    return next;
                  })
              : undefined
          }
          sx={{
            justifyContent: "space-between",
            gap: 2,
            alignItems: "center",
            cursor: expandable ? "pointer" : "default",
            borderRadius: 1,
            py: 0.25,
            pr: 0.25,
            "&:hover": expandable ? { bgcolor: "action.hover" } : undefined,
          }}
        >
          <Stack direction="row" sx={{ minWidth: 0, alignItems: "center", gap: 0.25 }}>
            <Box sx={{ width: 22, flexShrink: 0, display: "grid", placeItems: "center" }}>
              {expandable &&
                (expanded ? (
                  <ExpandMoreRounded fontSize="small" color="action" />
                ) : (
                  <ChevronRightRounded fontSize="small" color="action" />
                ))}
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2">{input.label}</Typography>
              {input.context && (
                <Typography variant="caption" color="text.secondary">
                  {input.context}
                </Typography>
              )}
            </Box>
          </Stack>
          <Typography variant="body2" sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>
            {input.value}
          </Typography>
        </Stack>
        {expanded && (
          <Box
            sx={{
              ml: 1.35,
              pl: 1.35,
              mt: 0.35,
              borderLeft: 2,
              borderColor: "divider",
            }}
          >
            {input.formula && (
              <Box sx={{ mb: input.children?.length ? 0.65 : 0.25 }}>
                <Typography variant="caption" color="text.secondary">
                  {tx("Công thức")}
                </Typography>
                <Typography variant="body2" sx={{ lineHeight: 1.5 }}>
                  {input.formula}
                </Typography>
              </Box>
            )}
            <Stack spacing={0.35}>
              {input.children?.map((child) => renderDependency(child, depth + 1))}
            </Stack>
          </Box>
        )}
      </Box>
    );
  };

  return (
    <Popper
      open={Boolean(hovered)}
      anchorEl={hovered?.anchor}
      placement="top"
      popperOptions={{ strategy: "fixed" }}
      modifiers={[
        { name: "offset", options: { offset: [0, 8] } },
        { name: "flip", options: { rootBoundary: "viewport", padding: 12 } },
        {
          name: "preventOverflow",
          options: { rootBoundary: "viewport", altAxis: true, tether: false, padding: 12 },
        },
      ]}
      sx={{
        zIndex: (theme) => theme.zIndex.tooltip,
        pointerEvents: "none",
        "&[data-popper-reference-hidden]": { visibility: "hidden" },
      }}
    >
      <Paper
        elevation={8}
        onMouseEnter={clearCloseTimer}
        onMouseLeave={scheduleHide}
        sx={{
          width: 560,
          maxWidth: "calc(100vw - 24px)",
          maxHeight: "min(520px, calc(50dvh - 24px))",
          overflow: "auto",
          pointerEvents: "auto",
          px: 1.5,
          py: 1.25,
          border: 1,
          borderColor: "divider",
        }}
      >
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.35 }}>
          {tx("CÔNG THỨC")}
        </Typography>
        <Typography variant="body2" sx={{ lineHeight: 1.55 }}>
          {hovered?.content.formula}
        </Typography>

        {Boolean(hovered?.content.inputs?.length) && (
          <Box sx={{ mt: 1.25 }}>
            <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
              <Typography variant="caption" color="text.secondary">
                {tx("DỮ LIỆU THAM GIA")}
              </Typography>
              {expandableKeys.length > 0 && (
                <Button
                  size="small"
                  onClick={() =>
                    setExpandedKeys((current) =>
                      current.size === expandableKeys.length ? new Set() : new Set(expandableKeys),
                    )
                  }
                  sx={{ minWidth: 0, px: 0.75 }}
                >
                  {tx(expandedKeys.size === expandableKeys.length ? "Thu gọn" : "Mở tất cả")}
                </Button>
              )}
            </Stack>
            <Stack spacing={0.65} sx={{ mt: 0.5 }}>
              {hovered?.content.inputs?.map((input) => renderDependency(input))}
            </Stack>
          </Box>
        )}

        {hovered?.content.result !== undefined && (
          <Box
            sx={{
              position: "sticky",
              bottom: -10,
              bgcolor: "background.paper",
              pt: 0.75,
              pb: 0.5,
              mt: 1,
              borderTop: 1,
              borderColor: "divider",
            }}
          >
            <Stack direction="row" sx={{ justifyContent: "space-between", gap: 2 }}>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {tx("Kết quả")}
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 800 }}>
                {hovered.content.result}
              </Typography>
            </Stack>
          </Box>
        )}
      </Paper>
    </Popper>
  );
});

export function useFormulaHoverCard() {
  const cardRef = useRef<FormulaHoverCardHandle>(null);

  const formulaHoverProps = useCallback((value?: FormulaHoverSource) => {
    const content = typeof value === "string" ? { formula: value } : value;
    return content
      ? {
          onMouseEnter: (event: MouseEvent<HTMLElement>) => {
            if (event.buttons !== 0) {
              cardRef.current?.hide();
              return;
            }
            cardRef.current?.schedule(event.currentTarget, content);
          },
          onMouseLeave: () => cardRef.current?.scheduleHide(),
          onPointerDown: (_event: PointerEvent<HTMLElement>) =>
            cardRef.current?.suppressUntilPointerUp(),
        }
      : {};
  }, []);

  return {
    formulaHoverProps,
    formulaHoverCard: <FormulaHoverCard ref={cardRef} />,
    suppressFormulaHover: () => cardRef.current?.suppressUntilPointerUp(),
  };
}
