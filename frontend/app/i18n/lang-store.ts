import type { AppLanguage } from "./messages";

let activeLanguage: AppLanguage = "vi";

export function getCurrentLanguage(): AppLanguage {
  return activeLanguage;
}

export function setCurrentLanguage(lang: AppLanguage) {
  activeLanguage = lang;
}
