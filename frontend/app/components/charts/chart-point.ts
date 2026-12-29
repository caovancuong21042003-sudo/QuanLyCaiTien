import type { KeyboardEvent } from "react";
import { translateUi } from "../../i18n/ui-translate";

export function chartPointProps(key: string, label: string, onSelect?: (key: string) => void) {
  if (!onSelect) return {};
  return {
    role: "button",
    tabIndex: 0,
    "aria-label": translateUi("Xem chi tiết ") + label,
    onClick: () => onSelect(key),
    onKeyDown: (event: KeyboardEvent<SVGElement>) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onSelect(key);
      }
    },
  };
}
