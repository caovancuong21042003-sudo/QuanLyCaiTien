import type {
  DisplayMode,
  FieldScope,
  InputMode,
  ProjectFieldDefinition,
  SemanticType,
} from "./types";
import type { FormulaErrorCode } from "./calculation-result";
import { translateUi } from "../i18n/ui-translate";

const scopeLabels: Record<FieldScope, string> = {
  project: "Thông tin dự án",
  monthly: "Dữ liệu theo tháng",
  calendar: "Dữ liệu lịch",
};

const semanticTypeLabels: Record<SemanticType, string> = {
  Number: "Số",
  Boolean: "Đúng / Sai",
  Text: "Văn bản",
  Date: "Ngày",
};

const displayModeLabels: Record<DisplayMode, string> = {
  number: "Số",
  text: "Văn bản",
  richText: "Văn bản định dạng",
  date: "Ngày",
  badge: "Nhãn trạng thái",
  progress: "Tiến độ",
};

const inputModeLabels: Record<InputMode, string> = {
  manual: "Nhập tay",
  fixed: "Giá trị cố định",
  formula: "Tự tính bằng công thức",
};

export const fieldScopeLabel = (scope: FieldScope) => translateUi(scopeLabels[scope]);
export const semanticTypeLabel = (type: SemanticType) => translateUi(semanticTypeLabels[type]);
export const displayModeLabel = (mode: DisplayMode) => translateUi(displayModeLabels[mode]);
export const inputModeLabel = (mode: InputMode) => translateUi(inputModeLabels[mode]);
export const columnTypeLabel = (type: ProjectFieldDefinition["columnType"]) =>
  translateUi(type === "child" ? "Thuộc nhóm" : "Độc lập");

const formulaErrorLabels: Record<FormulaErrorCode, string> = {
  DivideByZero: "Không thể chia cho 0",
  InvalidFormula: "Công thức không hợp lệ",
  InvalidType: "Kiểu dữ liệu không phù hợp",
  IncompatibleSeriesAxis: "Không thể tính trực tiếp giữa dữ liệu theo tháng và dữ liệu theo dự án",
  MissingField: "Không tìm thấy trường dữ liệu",
  AmbiguousMetricMapping: "Nhiều hàng của cùng dự án đang ánh xạ vào chỉ tiêu này",
  CircularDependency: "Công thức tham chiếu vòng",
};

export const formulaErrorLabel = (code?: FormulaErrorCode) =>
  translateUi(code ? formulaErrorLabels[code] : "Không thể tính công thức");
