import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from "@mui/material";
import { useI18n } from "../i18n/i18n-context";

export function DiscardChangesDialog({
  open,
  onContinue,
  onDiscard,
  title = "Bỏ thay đổi chưa lưu?",
  message = "Bạn có thể tiếp tục chỉnh sửa để lưu thay đổi.",
  continueLabel = "Tiếp tục sửa",
  discardLabel = "Bỏ thay đổi",
}: {
  open: boolean;
  onContinue: () => void;
  onDiscard: () => void;
  title?: string;
  message?: string;
  continueLabel?: string;
  discardLabel?: string;
}) {
  const { tx } = useI18n();
  return (
    <Dialog open={open} onClose={onContinue} maxWidth="xs" fullWidth>
      <DialogTitle>{tx(title)}</DialogTitle>
      <DialogContent>
        <DialogContentText>{tx(message)}</DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button autoFocus onClick={onContinue}>
          {tx(continueLabel)}
        </Button>
        <Button variant="contained" color="error" onClick={onDiscard}>
          {tx(discardLabel)}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
