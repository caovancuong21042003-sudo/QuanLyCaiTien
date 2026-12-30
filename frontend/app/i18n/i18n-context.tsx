import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { messages, type AppLanguage, type MessageKey } from "./messages";
import { builtInJapaneseFor, translationKey } from "./kkv-glossary";
import { setCurrentLanguage } from "./lang-store";
import { translateUi } from "./ui-translate";
import {
  localizationApi,
  type LocalizedTextEntry,
  type LocalizedTextUpsert,
} from "../services/localization-api";
import type { KkvState } from "../domain/types";
import { linkStateProjection } from "../services/calculation-cache";

const STORAGE_KEY = "kkv:language";

export interface I18nContextValue {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
  tx: (viText: string, params?: Record<string, string | number>) => string;
  monthLabel: (month: number) => string;
  customTranslations: Map<string, string>;
  loadingTranslations: boolean;
  resolveLabel: (
    entityType: string,
    entityId: string,
    property: string,
    fallbackVi: string,
  ) => string;
  resolveOptionalLabel: (
    entityType: string,
    entityId: string,
    property: string,
    fallbackVi?: string,
  ) => string | undefined;
  localizeState: (state: KkvState) => KkvState;
  saveTranslations: (entries: LocalizedTextUpsert[]) => Promise<void>;
  reloadTranslations: () => Promise<void>;
}

function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, k) =>
    params[k] !== undefined ? String(params[k]) : `{${k}}`,
  );
}

function defaultT(key: MessageKey, params?: Record<string, string | number>) {
  return interpolate(messages.vi[key], params);
}

const defaultValue: I18nContextValue = {
  language: "vi",
  setLanguage: () => {},
  t: defaultT,
  tx: (viText, params) => translateUi(viText, params, "vi"),
  monthLabel: (m) => `T${m}`,
  customTranslations: new Map(),
  loadingTranslations: false,
  resolveLabel: (_et, _id, _prop, fallback) => fallback,
  resolveOptionalLabel: (_et, _id, _prop, fallback) => fallback,
  localizeState: (state) => state,
  saveTranslations: async () => {},
  reloadTranslations: async () => {},
};

const I18nContext = createContext<I18nContextValue>(defaultValue);

function readStoredLanguage(): AppLanguage {
  if (typeof window === "undefined") return "vi";
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "ja" ? "ja" : "vi";
  } catch {
    return "vi";
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>(() => {
    const initial = readStoredLanguage();
    setCurrentLanguage(initial);
    return initial;
  });
  setCurrentLanguage(language);
  const [entries, setEntries] = useState<LocalizedTextEntry[]>([]);
  const [loadingTranslations, setLoadingTranslations] = useState(false);

  const setLanguage = useCallback((lang: AppLanguage) => {
    setCurrentLanguage(lang);
    setLanguageState(lang);
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
      document.documentElement.lang = lang;
    } catch {
      /* ignore storage errors in restricted contexts */
    }
  }, []);

  const reloadTranslations = useCallback(async () => {
    setLoadingTranslations(true);
    try {
      const list = await localizationApi.list("ja");
      setEntries(list);
    } catch {
      /* Không chặn giao diện nếu máy chủ chưa sẵn sàng; vẫn có từ điển chuẩn KKV */
    } finally {
      setLoadingTranslations(false);
    }
  }, []);

  useEffect(() => {
    try {
      document.documentElement.lang = language;
    } catch {
      /* ignore */
    }
  }, [language]);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingTranslations(true);
    localizationApi
      .list("ja", controller.signal)
      .then((list) => setEntries(list))
      .catch(() => {})
      .finally(() => setLoadingTranslations(false));
    return () => controller.abort();
  }, []);

  const customTranslations = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of entries) {
      if (item.language === "ja" && item.value.trim()) {
        map.set(translationKey(item.entityType, item.entityId, item.property), item.value.trim());
      }
    }
    return map;
  }, [entries]);

  const t = useCallback(
    (key: MessageKey, params?: Record<string, string | number>) => {
      const dict = messages[language] ?? messages.vi;
      return interpolate(dict[key] ?? messages.vi[key], params);
    },
    [language],
  );

  const tx = useCallback(
    (viText: string, params?: Record<string, string | number>) =>
      translateUi(viText, params, language),
    [language],
  );

  const monthLabel = useCallback(
    (month: number) => (language === "ja" ? `${month}月度` : `T${month}`),
    [language],
  );

  const resolveLabel = useCallback(
    (entityType: string, entityId: string, property: string, fallbackVi: string): string => {
      if (language === "vi") return fallbackVi;
      const custom = customTranslations.get(translationKey(entityType, entityId, property));
      if (custom) return custom;
      return builtInJapaneseFor(entityType, entityId, property, fallbackVi) ?? fallbackVi;
    },
    [customTranslations, language],
  );

  const resolveOptionalLabel = useCallback(
    (
      entityType: string,
      entityId: string,
      property: string,
      fallbackVi?: string,
    ): string | undefined => {
      if (!fallbackVi?.trim()) return fallbackVi;
      return resolveLabel(entityType, entityId, property, fallbackVi);
    },
    [resolveLabel],
  );

  /**
   * Tạo bản chiếu hiển thị (read-only projection) của KkvState theo ngôn ngữ đang chọn.
   * Khi language === "vi": trả nguyên tham chiếu state (O(1), không cấp phát mới).
   * KHÔNG dùng bản chiếu này làm nguồn cho updateState (tránh ghi đè nhãn gốc tiếng Việt).
   */
  const localizeState = useCallback(
    (state: KkvState): KkvState => {
      if (language === "vi") return state;
      const localized: KkvState = {
        ...state,
        periods: state.periods.map((p) => ({ ...p, label: `${p.month}月度` })),
        projects: state.projects.map((p) => ({
          ...p,
          // Chỉ dịch 4 nhãn danh mục dùng chung; KHÔNG bao giờ dịch tên dự án, sản phẩm, mô tả hay người phụ trách do người dùng nhập.
          category: p.categoryId
            ? resolveLabel("ProjectCatalogItem", p.categoryId, "label", p.category)
            : p.category,
          strategicMeasure: p.strategicMeasureId
            ? resolveLabel("ProjectCatalogItem", p.strategicMeasureId, "label", p.strategicMeasure)
            : p.strategicMeasure,
          improvementItem: p.improvementItemId
            ? resolveLabel("ProjectCatalogItem", p.improvementItemId, "label", p.improvementItem)
            : p.improvementItem,
          department: p.departmentId
            ? resolveLabel("ProjectCatalogItem", p.departmentId, "label", p.department)
            : p.department,
        })),
        projectInformationFields: state.projectInformationFields.map((f) => ({
          ...f,
          label: resolveLabel("ProjectInformationField", f.id, "label", f.label),
        })),
        projectCatalogItems: state.projectCatalogItems.map((item) => ({
          ...item,
          label: resolveLabel("ProjectCatalogItem", item.id, "label", item.label),
        })),
        monthlyColumns: state.monthlyColumns.map((col) => ({
          ...col,
          label: resolveLabel("MonthlyColumn", col.id, "label", col.label),
        })),
        fieldDefinitions: state.fieldDefinitions.map((f) => ({
          ...f,
          label: resolveLabel("FieldDefinition", f.id, "label", f.label),
          suffix: resolveOptionalLabel("FieldDefinition", f.id, "suffix", f.suffix),
          prefix: resolveOptionalLabel("FieldDefinition", f.id, "prefix", f.prefix),
        })),
        summaryProjectColumns: state.summaryProjectColumns.map((col) => ({
          ...col,
          label: resolveLabel("SummaryProjectColumn", col.id, "label", col.label),
        })),
        columnGroups: state.columnGroups.map((g) => ({
          ...g,
          label: resolveLabel("ColumnGroup", g.id, "label", g.label),
        })),
        monthlySummaryMetrics: state.monthlySummaryMetrics.map((m) => ({
          ...m,
          label: resolveLabel("SummaryMetric", m.id, "label", m.label),
          suffix: resolveOptionalLabel("SummaryMetric", m.id, "suffix", m.suffix),
          prefix: resolveOptionalLabel("SummaryMetric", m.id, "prefix", m.prefix),
        })),
        summaryColumns: state.summaryColumns.map((sc) => ({
          ...sc,
          label: resolveLabel("SummaryColumn", sc.id, "label", sc.label),
        })),
        summaryRows: state.summaryRows.map((sr) => ({
          ...sr,
          label: resolveLabel("SummaryRow", sr.id, "label", sr.label),
        })),
        projectFieldTemplates: state.projectFieldTemplates.map((tpl) => ({
          ...tpl,
          label: resolveLabel("FieldTemplate", tpl.id, "label", tpl.label),
          description: tpl.description
            ? resolveLabel("FieldTemplate", tpl.id, "description", tpl.description)
            : tpl.description,
          projectFields: (tpl.projectFields ?? []).map((pf) => ({
            ...pf,
            displayLabel: pf.displayLabel
              ? resolveLabel("FieldDefinition", pf.fieldId, "label", pf.displayLabel)
              : undefined,
            displaySuffix: pf.displaySuffix
              ? resolveLabel("FieldDefinition", pf.fieldId, "suffix", pf.displaySuffix)
              : undefined,
          })),
          fields: tpl.fields.map((mf) => ({
            ...mf,
            displayLabel: mf.displayLabel
              ? resolveLabel("FieldDefinition", mf.fieldId, "label", mf.displayLabel)
              : undefined,
            displaySuffix: mf.displaySuffix
              ? resolveLabel("FieldDefinition", mf.fieldId, "suffix", mf.displaySuffix)
              : undefined,
          })),
        })),
        projectFieldConfigs: state.projectFieldConfigs.map((cfg) => ({
          ...cfg,
          displayLabel: cfg.displayLabel
            ? resolveLabel("FieldDefinition", cfg.fieldId, "label", cfg.displayLabel)
            : undefined,
          displaySuffix: cfg.displaySuffix
            ? resolveLabel("FieldDefinition", cfg.fieldId, "suffix", cfg.displaySuffix)
            : undefined,
        })),
        projectMonthlyFieldConfigs: state.projectMonthlyFieldConfigs.map((cfg) => ({
          ...cfg,
          displayLabel: cfg.displayLabel
            ? resolveLabel("FieldDefinition", cfg.fieldId, "label", cfg.displayLabel)
            : undefined,
          displaySuffix: cfg.displaySuffix
            ? resolveLabel("FieldDefinition", cfg.fieldId, "suffix", cfg.displaySuffix)
            : undefined,
        })),
        chartDefinitions: state.chartDefinitions.map((chart) => ({
          ...chart,
          name: resolveLabel("ChartDefinition", chart.id, "label", chart.name),
          description: chart.description
            ? resolveLabel("ChartDefinition", chart.id, "description", chart.description)
            : chart.description,
          series: chart.series.map((s) => ({
            ...s,
            label: resolveLabel("ChartSeries", `${chart.id}:${s.id}`, "label", s.label),
          })),
        })),
      };
      return linkStateProjection(state, localized);
    },
    [language, resolveLabel, resolveOptionalLabel],
  );

  const saveTranslations = useCallback(async (upserts: LocalizedTextUpsert[]) => {
    const updated = await localizationApi.save("ja", upserts);
    setEntries(updated);
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      setLanguage,
      t,
      tx,
      monthLabel,
      customTranslations,
      loadingTranslations,
      resolveLabel,
      resolveOptionalLabel,
      localizeState,
      saveTranslations,
      reloadTranslations,
    }),
    [
      language,
      setLanguage,
      t,
      tx,
      monthLabel,
      customTranslations,
      loadingTranslations,
      resolveLabel,
      resolveOptionalLabel,
      localizeState,
      saveTranslations,
      reloadTranslations,
    ],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}

export function useLocalizedState(state: KkvState) {
  const { localizeState } = useI18n();
  return useMemo(() => localizeState(state), [localizeState, state]);
}
