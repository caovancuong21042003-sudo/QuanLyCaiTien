import { useState } from "react";
import {
  AppBar,
  Avatar,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
} from "@mui/material";
import MenuRounded from "@mui/icons-material/MenuRounded";
import TableChartRounded from "@mui/icons-material/TableChartRounded";
import TuneRounded from "@mui/icons-material/TuneRounded";
import FunctionsRounded from "@mui/icons-material/FunctionsRounded";
import SummarizeRounded from "@mui/icons-material/SummarizeRounded";
import InsightsRounded from "@mui/icons-material/InsightsRounded";
import RestartAltRounded from "@mui/icons-material/RestartAltRounded";
import DescriptionRounded from "@mui/icons-material/DescriptionRounded";
import AddRounded from "@mui/icons-material/AddRounded";
import TranslateRounded from "@mui/icons-material/TranslateRounded";
import { useTheme } from "@mui/material/styles";
import { useKkv, useWorkspaceUI, WorkspaceBoundary } from "../context/kkv-context";
import { useToast } from "../context/toast-context";
import { useI18n } from "../i18n/i18n-context";
import type { AppLanguage } from "../i18n/messages";
import { projectsForYear } from "../domain/metadata";
import { Outlet, useLocation, useNavigate } from "react-router";
const drawerWidth = 248;

export function AppShell() {
  const { state, updateState, reloadProjects } = useKkv();
  const { language, setLanguage, t } = useI18n();
  const ui = useWorkspaceUI();
  const years = [...new Set([...state.availableYears, ...ui.years])].sort((a, b) => a - b);
  const { showToast } = useToast();
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up("lg"));
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [yearDialogOpen, setYearDialogOpen] = useState(false);
  const [yearDraft, setYearDraft] = useState(state.selectedYear + 1);
  const [yearError, setYearError] = useState("");
  const activeProjects = projectsForYear(state);
  const navigateAfterYearChange = () => {
    if (location.pathname.startsWith("/projects/")) {
      navigate("/projects");
    }
  };
  const selectYear = (year: number) => {
    updateState((current) => ({ ...current, selectedYear: year }));
    navigateAfterYearChange();
  };
  const addYear = () => {
    if (!Number.isInteger(yearDraft) || yearDraft < 1900 || yearDraft > 9999) {
      setYearError(t("app.addYearError"));
      return;
    }
    setYearError("");
    updateState((current) => ({
      ...current,
      selectedYear: yearDraft,
      availableYears: [...new Set([...current.availableYears, yearDraft])].sort((a, b) => a - b),
    }));
    navigateAfterYearChange();
    setYearDialogOpen(false);
  };
  const navigation = [
    {
      id: "table",
      label: t("nav.table"),
      icon: <TableChartRounded />,
      path: "/projects",
      selected: location.pathname === "/projects",
    },
    {
      id: "detail",
      label: t("nav.projects"),
      icon: <DescriptionRounded />,
      path: "/project-management",
      selected:
        location.pathname.startsWith("/project-management") ||
        location.pathname.startsWith("/projects/"),
    },
    {
      id: "structure",
      label: t("nav.structure"),
      icon: <TuneRounded />,
      path: "/structure",
      selected: location.pathname === "/structure",
    },
    {
      id: "summary",
      label: t("nav.summary"),
      icon: <SummarizeRounded />,
      path: "/summaries",
      selected: location.pathname === "/summaries",
    },
    {
      id: "formula",
      label: t("nav.formula"),
      icon: <FunctionsRounded />,
      path: "/formulas",
      selected: location.pathname === "/formulas",
    },
    {
      id: "charts",
      label: t("nav.charts"),
      icon: <InsightsRounded />,
      path: "/charts",
      selected: location.pathname === "/charts",
    },
  ];
  const languageSwitcher = (
    <ToggleButtonGroup
      size="small"
      exclusive
      value={language}
      aria-label={t("app.languageLabel")}
      onChange={(_, next: AppLanguage | null) => {
        if (next) setLanguage(next);
      }}
      sx={{
        "& .MuiToggleButton-root": {
          px: 1.25,
          py: 0.35,
          fontSize: 12,
          fontWeight: 700,
          textTransform: "none",
        },
      }}
    >
      <ToggleButton value="vi">VI</ToggleButton>
      <ToggleButton value="ja">日本語</ToggleButton>
    </ToggleButtonGroup>
  );
  const drawer = (
    <Stack sx={{ height: "100%" }}>
      <Toolbar sx={{ gap: 1.25, px: 2.25 }}>
        <Avatar
          variant="rounded"
          sx={{ bgcolor: "primary.main", width: 36, height: 36, fontWeight: 800 }}
        >
          K
        </Avatar>
        <Box>
          <Typography sx={{ fontWeight: 800 }}>{t("app.brandTitle")}</Typography>
          <Typography variant="caption" color="text.secondary">
            {t("app.brandSubtitle")}
          </Typography>
        </Box>
      </Toolbar>
      <Divider />
      <Box sx={{ px: 1.5, py: 1.5 }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
          {t("app.factoryName")}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {t("app.projectsInYear", { count: activeProjects.length })}
        </Typography>
        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", mt: 1.25 }}>
          <TextField
            select
            fullWidth
            size="small"
            label={t("app.yearLabel")}
            value={state.selectedYear}
            onChange={(event) => selectYear(Number(event.target.value))}
          >
            {years.map((year) => (
              <MenuItem key={year} value={year}>
                {year}
              </MenuItem>
            ))}
          </TextField>
          <Tooltip title={t("app.addYearTooltip")}>
            <IconButton
              aria-label={t("app.addYearTooltip")}
              onClick={() => {
                setYearDraft(Math.max(...years, state.selectedYear) + 1);
                setYearError("");
                setYearDialogOpen(true);
              }}
            >
              <AddRounded />
            </IconButton>
          </Tooltip>
        </Stack>
        <Stack
          direction="row"
          spacing={1}
          sx={{ alignItems: "center", justifyContent: "space-between", mt: 1.25 }}
        >
          <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", color: "text.secondary" }}>
            <TranslateRounded sx={{ fontSize: 16 }} />
            <Typography variant="caption" sx={{ fontWeight: 600 }}>
              {t("app.languageLabel")}
            </Typography>
          </Stack>
          {languageSwitcher}
        </Stack>
      </Box>
      <Divider />
      <List sx={{ px: 1.25, py: 1.5 }}>
        {navigation.map((item) => (
          <ListItemButton
            key={item.id}
            selected={item.selected}
            onClick={() => {
              navigate(item.path);
              setDrawerOpen(false);
            }}
            sx={{ borderRadius: 1.5, mb: 0.5 }}
          >
            <ListItemIcon sx={{ minWidth: 40 }}>{item.icon}</ListItemIcon>
            <ListItemText
              primary={
                <Typography sx={{ fontWeight: item.selected ? 700 : 500 }}>{item.label}</Typography>
              }
            />
          </ListItemButton>
        ))}
      </List>
      <Box sx={{ mt: "auto", p: 1.5 }}>
        <Button
          fullWidth
          color="inherit"
          startIcon={<RestartAltRounded />}
          onClick={async () => {
            try {
              await reloadProjects();
              showToast(t("app.reloadSuccess"));
            } catch (error) {
              showToast((error as Error).message, { severity: "error" });
            }
          }}
        >
          {t("app.reloadData")}
        </Button>
        <Divider sx={{ my: 1.5 }} />
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <Avatar sx={{ width: 32, height: 32, bgcolor: "secondary.main", fontSize: 13 }}>
            CV
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {t("app.currentUser")}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {t("app.serverStorageNote")}
            </Typography>
          </Box>
        </Stack>
      </Box>
    </Stack>
  );
  return (
    <Box sx={{ display: "flex", minHeight: "100vh" }}>
      <AppBar
        position="fixed"
        color="inherit"
        elevation={0}
        sx={{
          display: { xs: "block", lg: "none" },
          borderBottom: 1,
          borderColor: "divider",
        }}
      >
        <Toolbar>
          <IconButton
            edge="start"
            onClick={() => setDrawerOpen(true)}
            sx={{ display: { lg: "none" }, mr: 1 }}
          >
            <MenuRounded />
          </IconButton>
          <Box sx={{ flexGrow: 1 }}>
            <Typography variant="subtitle2">{t("app.factoryName")}</Typography>
            <Typography variant="caption" color="text.secondary">
              {t("app.yearPrefix", { year: state.selectedYear })}
            </Typography>
          </Box>
          {languageSwitcher}
        </Toolbar>
      </AppBar>
      <Box component="nav" sx={{ width: { lg: drawerWidth }, flexShrink: { lg: 0 } }}>
        <Drawer
          variant={desktop ? "permanent" : "temporary"}
          open={desktop || drawerOpen}
          onClose={() => setDrawerOpen(false)}
          ModalProps={{ keepMounted: true }}
          sx={(theme) => ({
            // Sidebar nhường lớp toàn màn hình cho bảng. Drawer thao tác vẫn dùng lớp mặc định.
            zIndex: theme.zIndex.drawer - 2,
            "& .MuiDrawer-paper": {
              width: drawerWidth,
              boxSizing: "border-box",
              zIndex: theme.zIndex.drawer - 2,
            },
          })}
        >
          {drawer}
        </Drawer>
      </Box>
      <Box
        component="main"
        sx={{ flexGrow: 1, minWidth: 0, p: { xs: 1.5, sm: 2.5, lg: 3 } }}
      >
        <Toolbar sx={{ display: { xs: "block", lg: "none" } }} />
        <WorkspaceBoundary>
          <Outlet />
        </WorkspaceBoundary>
      </Box>
      <Dialog
        open={yearDialogOpen}
        onClose={() => setYearDialogOpen(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>{t("app.addYearTitle")}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            type="number"
            label={t("app.addYearField")}
            value={yearDraft}
            error={Boolean(yearError)}
            helperText={yearError || undefined}
            slotProps={{ htmlInput: { min: 1900, max: 9999 } }}
            onChange={(event) => {
              setYearDraft(Number(event.target.value));
              if (yearError) setYearError("");
            }}
            sx={{ mt: 1 }}
          />
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
            {t("app.addYearHelp")}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setYearDialogOpen(false)}>{t("common.cancel")}</Button>
          <Button variant="contained" onClick={addYear}>
            {t("app.createYear")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
