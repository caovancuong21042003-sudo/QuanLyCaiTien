/**
 * Từ điển tiếng Nhật chuẩn nhà máy KKV (đồng bộ 1-1 với backend KkvLocalization.cs).
 * Chỉ dùng cho nhãn trường / danh mục / cấu hình động (không dịch dữ liệu người dùng nhập).
 */
export const builtInJapaneseByKey: Record<string, string> = {
  "ProjectInformationField|name|label": "プロジェクト名",
  "ProjectInformationField|categoryId|label": "区分",
  "ProjectInformationField|strategicMeasureId|label": "重点施策",
  "ProjectInformationField|improvementItemId|label": "改善項目",
  "ProjectInformationField|departmentId|label": "部署",
  "ProjectInformationField|owner|label": "担当",
  "ProjectInformationField|startMonth|label": "開始月",
  "ProjectInformationField|targetName|label": "実施する製品/設備等",
  "ProjectInformationField|targetCode|label": "製品/設備コード",
  "ProjectInformationField|description|label": "説明",
  "MonthlyColumn|plan|label": "計画",
  "MonthlyColumn|actual|label": "実績",
  "FieldDefinition|workingDays|label": "稼働日",
  "FieldDefinition|workingDays|suffix": "日",
  "SummaryRow|total|label": "合計",
  "SummaryRow|cumulative|label": "累計",
  "SummaryRow|diffCumulative|label": "累計差異",
  "SummaryColumn|yearTotal|label": "合計",
};

const rawLabelsByVi: Record<string, string> = {
  "Tên dự án": "プロジェクト名",
  "Khối / nhóm": "区分",
  "Định hướng trọng điểm": "重点施策",
  "Hạng mục cải tiến": "改善項目",
  "Bộ phận thực hiện": "部署",
  "Bộ phận": "部署",
  "Người phụ trách": "担当",
  "Tháng bắt đầu": "開始月",
  "Bắt đầu": "開始月",
  "Sản phẩm / thiết bị / phạm vi áp dụng": "実施する製品/設備等",
  "Sản phẩm / thiết bị": "実施する製品/設備等",
  "Mã sản phẩm / thiết bị": "品番",
  "Nội dung cải tiến": "説明",
  "Khối sản xuất": "生産部門",
  "Nâng cao năng suất": "生産性向上",
  "Tiết kiệm năng lượng": "省エネ",
  "Cải tiến không gian": "スペース改善",
  "Cải tiến logistics": "物流改善",
  "Cải tiến bảo dưỡng khuôn": "金型メンテ改善",
  "Giảm lỗi": "不良削減",
  "Rút ngắn chu kỳ": "サイクル短縮",
  "Giảm sử dụng máy nén khí nhà máy": "工場エアーコンプレッサー削減",
  "Tự hoàn thiện công đoạn": "自工程完結",
  "Đa máy": "多台持ち",
  "Sản xuất": "製造",
  "Chất lượng": "品質",
  "Kỹ thuật": "生技",
  "Bảo trì": "保全",
  "Kế hoạch sản xuất": "生管",
  "Kế hoạch": "計画",
  "Thực tế": "実績",
  "Tổng năm": "年間合計",
  "Tổng cộng": "合計",
  "Lũy kế": "累計",
  "Chênh lệch": "差異",
  "Chênh lệch lũy kế": "累計差異",
  "Số ngày làm việc": "稼働日",
  "Hiện trạng": "現状",
  "Tỷ lệ hiện trạng": "現状不良率",
  "Mục tiêu đạt được": "達成目標",
  "Mục tiêu": "達成目標",
  "Ghi chú / lý do mục tiêu": "コメント・目標理由",
  "Sản lượng tháng": "月産数量",
  "Sản lượng tham chiếu": "基準生産数",
  "Sản lượng thực tế": "生産数",
  "Sản lượng": "生産数",
  "Đơn giá": "単価",
  "Đơn giá USD": "単価 USD",
  "Đơn giá tham chiếu": "基準単価",
  "Đơn giá điện": "電気代単価",
  "Vốn đầu tư cần thiết USD": "必要投資金額 USD",
  "Chi phí đầu tư": "必要投資金額",
  "Mục tiêu hiệu quả tháng": "月間効果目標",
  "Dự kiến giảm": "削減見込み",
  "Giảm USD": "削減USD",
  "Giảm USD/tháng": "月間削減USD",
  "Độ khó": "難易度",
  "Hiệu quả": "効果",
  "Hiệu quả tiết kiệm điện": "省エネ効果",
  "Tỷ lệ NG": "該当不良率",
  "Tỷ lệ lỗi": "不良率",
  "Thời gian chu kỳ": "サイクルタイム",
  "Điện tiết kiệm/ngày": "日次節電量",
  "Tiết kiệm điện": "省エネ",
  "Số giờ tiết kiệm": "削減工数",
};

const rawSuffixesByVi: Record<string, string> = {
  "ngày": "日",
  "giây/sp": "sec/個",
  "giây/cái": "sec/個",
  "giây": "sec",
  "giờ": "H",
  "giờ/tháng": "H/M",
  "giờ/ngày": "H/D",
  "USD/giờ": "USD/H",
  "USD/tháng": "USD/M",
  "USD/ngày": "USD/D",
  "USD/sp": "USD/個",
  "sản phẩm": "個",
  "sp": "個",
  "cái": "個",
  "người": "名",
  "người/ngày": "名/日",
  "lần/tháng": "回/月",
  "lần": "回",
  "kWh/ngày": "kWh/日",
  "kWh/tháng": "kWh/月",
  "tháng": "月",
};

const normalizedLabels = new Map(
  Object.entries(rawLabelsByVi).map(([k, v]) => [k.trim().toLowerCase(), v]),
);
const normalizedSuffixes = new Map(
  Object.entries(rawSuffixesByVi).map(([k, v]) => [k.trim().toLowerCase(), v]),
);

export function translationKey(entityType: string, entityId: string, property: string) {
  return `${entityType}|${entityId}|${property}`;
}

export function builtInJapaneseFor(
  entityType: string,
  entityId: string,
  property: string,
  vietnameseFallback?: string,
): string | undefined {
  const byKey = builtInJapaneseByKey[translationKey(entityType, entityId, property)];
  if (byKey) return byKey;
  const trimmed = vietnameseFallback?.trim().toLowerCase();
  if (!trimmed) return undefined;
  if (property === "suffix" || property === "prefix") {
    const s = normalizedSuffixes.get(trimmed);
    if (s) return s;
  }
  return normalizedLabels.get(trimmed);
}
