import { useCalculationScope } from "../../context/kkv-context";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
  Box,
  Card,
  CardContent,
  Chip,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import EditOutlined from "@mui/icons-material/EditOutlined";
import { buildChartData } from "../../domain/chart-data";
import { chartQueries } from "../../services/chart-queries";
import type { ChartDefinition, KkvState, Project } from "../../domain/types";
import { FlexibleChart } from "./FlexibleChart";
import { translateUi } from "../../i18n/ui-translate";
import { useI18n } from "../../i18n/i18n-context";

export function ChartCard({
  definition,
  state,
  scopedProjects,
  onEdit,
  onDelete,
}: {
  definition: ChartDefinition;
  state: KkvState;
  scopedProjects: Project[];
  onEdit: () => void;
  onDelete: () => void;
}) {
  useI18n();
  const navigate = useNavigate();
  const [activeMonth, setActiveMonth] = useState("");
  useCalculationScope(
    scopedProjects.map((project) => project.id),
    chartQueries(state, definition, scopedProjects),
  );
  const data = useMemo(
    () => buildChartData(state, definition, scopedProjects),
    [definition, scopedProjects, state],
  );
  const monthIndex = data.categories.findIndex((category) => category.key === activeMonth);
  const onCategorySelect = (key: string) => {
    if (definition.categoryAxis === "month") setActiveMonth(key);
    else if (scopedProjects.some((project) => project.id === key))
      navigate("/project-management/" + encodeURIComponent(key) + "/monthly");
  };
  const monthlySeries =
    definition.presentation === "pie" || definition.presentation === "donut"
      ? data.series.slice(0, 1)
      : data.series;

  return (
    <Card
      variant="outlined"
      sx={{
        gridColumn: {
          xs: "span 1",
          xl: definition.size === "full" ? "span 2" : "span 1",
        },
        minWidth: 0,
      }}
    >
      <CardContent>
        <Stack
          direction="row"
          sx={{ alignItems: "flex-start", justifyContent: "space-between", gap: 1, mb: 1.5 }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h6">{definition.name}</Typography>
            <Typography variant="body2" color="text.secondary">
              {definition.description || translateUi("Không có mô tả")}
            </Typography>
            <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap", mt: 1 }}>
              <Chip
                size="small"
                color={definition.presentation === "donut" ? "secondary" : "default"}
                label={
                  definition.presentation === "pie"
                    ? translateUi("Biểu đồ tròn")
                    : definition.presentation === "donut"
                      ? translateUi("Vành khuyên")
                      : definition.orientation === "horizontal"
                        ? "Thanh ngang"
                        : translateUi("Biểu đồ kết hợp")
                }
              />
              <Chip
                size="small"
                label={definition.categoryAxis === "month" ? translateUi("Theo tháng") : translateUi("Theo dự án")}
              />
              <Chip
                size="small"
                variant="outlined"
                label={
                  definition.dashboardScope === "project"
                    ? scopedProjects[0]
                      ? `${scopedProjects[0].name}`
                      : translateUi("Chưa chọn dự án")
                    : definition.filterScope === "followPageFilters"
                      ? translateUi(`${scopedProjects.length} dự án theo bộ lọc`)
                      : translateUi(`${scopedProjects.length} dự án trong năm`)
                }
              />
            </Stack>
          </Box>
          <Stack direction="row">
            <Tooltip title={translateUi("Sửa biểu đồ")}>
              <IconButton aria-label={translateUi(`Sửa ${definition.name}`)} onClick={onEdit}>
                <EditOutlined />
              </IconButton>
            </Tooltip>
            <Tooltip title={translateUi("Xóa biểu đồ")}>
              <IconButton color="error" aria-label={translateUi(`Xóa ${definition.name}`)} onClick={onDelete}>
                <DeleteOutlineRounded />
              </IconButton>
            </Tooltip>
          </Stack>
        </Stack>
        <FlexibleChart
          definition={definition}
          data={data}
          compact={definition.size === "half"}
          onCategorySelect={onCategorySelect}
        />
      </CardContent>
      <Dialog open={monthIndex >= 0} onClose={() => setActiveMonth("")} fullWidth maxWidth="xs">
        <DialogTitle>
          {definition.name} · {data.categories[monthIndex]?.label}
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={1}>
            {monthlySeries.map(({ definition: series, values, prefix, suffix }) => (
              <Stack
                key={series.id}
                direction="row"
                sx={{ justifyContent: "space-between", gap: 2 }}
              >
                <Typography>{series.label}</Typography>
                <Typography sx={{ fontWeight: 700 }}>
                  {values[monthIndex] == null
                    ? "—"
                    : [
                        prefix,
                        new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 4 }).format(
                          values[monthIndex]!,
                        ),
                        suffix,
                      ]
                        .filter(Boolean)
                        .join(" ")}
                </Typography>
              </Stack>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setActiveMonth("")}>{translateUi("Đóng")}</Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
}
