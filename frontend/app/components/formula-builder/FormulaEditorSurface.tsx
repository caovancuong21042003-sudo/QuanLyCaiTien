import type { ReactNode } from "react";
import {
  Box,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  Typography,
} from "@mui/material";
import CloseRounded from "@mui/icons-material/CloseRounded";
import { translateUi } from "../../i18n/ui-translate";
import { useI18n } from "../../i18n/i18n-context";

export function FormulaEditorSurface({
  open,
  title,
  context,
  actions,
  saving = false,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  context: string;
  actions?: ReactNode;
  saving?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  useI18n();
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xl" scroll="paper">
      <DialogTitle>
        <Stack
          direction="row"
          sx={{ alignItems: "center", justifyContent: "space-between", gap: 2 }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h6">{title}</Typography>
            <Typography variant="body2" color="text.secondary" noWrap title={context}>
              {context}
            </Typography>
          </Box>
          <Stack
            direction="row"
            inert={saving}
            sx={{ alignItems: "center", gap: 0.75, flexShrink: 0 }}
          >
            {actions}
            <IconButton aria-label={translateUi("Đóng trình soạn công thức")} onClick={onClose}>
              <CloseRounded />
            </IconButton>
          </Stack>
        </Stack>
      </DialogTitle>
      <DialogContent
        dividers
        inert={saving}
        sx={{
          p: { xs: 1.5, md: 2 },
          bgcolor: "#F5F8F8",
          height: { lg: "calc(100vh - 150px)" },
          overflow: { lg: "hidden" },
        }}
      >
        {children}
      </DialogContent>
    </Dialog>
  );
}
