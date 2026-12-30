using backend.Models;

namespace backend.Data;

/// <summary>
/// Bộ phân giải nhãn đa ngôn ngữ (vi / ja / vi-ja) cho cấu hình động & bộ nhãn cố định trên file Excel xuất ra.
/// Thứ tự ưu tiên: Bản dịch Admin lưu trong SQL Server (LocalizedTexts) -> Từ điển KKV Nhật chuẩn -> Nhãn gốc tiếng Việt.
/// </summary>
public sealed class KkvTextResolver
{
    public string LanguageMode { get; }
    private readonly Dictionary<string, string> overrides;

    public KkvTextResolver(string? languageMode, IEnumerable<LocalizedText>? entries)
    {
        var normalized = (languageMode ?? "vi").Trim().ToLowerInvariant();
        LanguageMode = normalized is "ja" or "vi-ja" ? normalized : "vi";
        overrides = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (entries != null)
        {
            foreach (var item in entries.Where(e => string.Equals(e.Language, "ja", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(e.Value)))
                overrides[Key(item.EntityType, item.EntityId, item.Property)] = item.Value.Trim();
        }
    }

    public static string Key(string entityType, string entityId, string property) =>
        $"{entityType}|{entityId}|{property}";

    /// <summary>Tra bản dịch tiếng Nhật (ưu tiên DB, tiếp theo từ điển chuẩn KKV). Trả về null nếu chưa có.</summary>
    public string? TryGetJapanese(string entityType, string entityId, string property, string? vietnameseFallback)
    {
        if (overrides.TryGetValue(Key(entityType, entityId, property), out var saved) && !string.IsNullOrWhiteSpace(saved))
            return saved;

        if (BuiltInByKey.TryGetValue(Key(entityType, entityId, property), out var byKey))
            return byKey;

        if (!string.IsNullOrWhiteSpace(vietnameseFallback))
        {
            var trimmed = vietnameseFallback.Trim();
            if (property.Equals("suffix", StringComparison.OrdinalIgnoreCase) || property.Equals("prefix", StringComparison.OrdinalIgnoreCase))
            {
                if (BuiltInSuffixesByVi.TryGetValue(trimmed, out var sJa)) return sJa;
            }
            if (BuiltInLabelsByVi.TryGetValue(trimmed, out var lJa))
                return lJa;
        }
        return null;
    }

    /// <summary>Trả về nhãn hiển thị theo LanguageMode: vi, ja, hoặc vi-ja (song ngữ 2 dòng hoặc ngăn cách).</summary>
    public string Resolve(
        string entityType,
        string entityId,
        string property,
        string? vietnameseFallback,
        bool bilingualInline = false)
    {
        var vi = vietnameseFallback?.Trim() ?? "";
        if (LanguageMode == "vi") return vi;

        var ja = TryGetJapanese(entityType, entityId, property, vi);
        if (string.IsNullOrWhiteSpace(ja)) return vi;
        if (LanguageMode == "ja") return ja;

        // Chế độ song ngữ vi-ja
        if (string.IsNullOrWhiteSpace(vi) || string.Equals(vi, ja, StringComparison.OrdinalIgnoreCase))
            return ja;
        return bilingualInline ? $"{vi} / {ja}" : $"{vi}\n{ja}";
    }

    public string? ResolveNullable(
        string entityType,
        string entityId,
        string property,
        string? vietnameseFallback,
        bool bilingualInline = true)
    {
        if (string.IsNullOrWhiteSpace(vietnameseFallback)) return null;
        var res = Resolve(entityType, entityId, property, vietnameseFallback, bilingualInline);
        return string.IsNullOrWhiteSpace(res) ? null : res;
    }

    /// <summary>Từ điển chuẩn KKV (theo EntityType + ID chuẩn của hệ thống).</summary>
    public static readonly IReadOnlyDictionary<string, string> BuiltInByKey = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        // ProjectInformationFields
        ["ProjectInformationField|name|label"] = "プロジェクト名",
        ["ProjectInformationField|categoryId|label"] = "区分",
        ["ProjectInformationField|strategicMeasureId|label"] = "重点施策",
        ["ProjectInformationField|improvementItemId|label"] = "改善項目",
        ["ProjectInformationField|departmentId|label"] = "部署",
        ["ProjectInformationField|owner|label"] = "担当",
        ["ProjectInformationField|startMonth|label"] = "開始月",
        ["ProjectInformationField|targetName|label"] = "実施する製品/設備等",
        ["ProjectInformationField|targetCode|label"] = "製品/設備コード",
        ["ProjectInformationField|description|label"] = "説明",

        // MonthlyColumns
        ["MonthlyColumn|plan|label"] = "計画",
        ["MonthlyColumn|actual|label"] = "実績",

        // Calendar / System fields
        ["FieldDefinition|workingDays|label"] = "稼働日",
        ["FieldDefinition|workingDays|suffix"] = "日",

        // SummaryRows & SummaryColumns chuẩn
        ["SummaryRow|total|label"] = "合計",
        ["SummaryRow|cumulative|label"] = "累計",
        ["SummaryRow|diffCumulative|label"] = "累計差異",
        ["SummaryColumn|yearTotal|label"] = "合計",
    };

    /// <summary>Từ điển nhãn chuẩn KKV theo văn bản tiếng Việt phổ biến (khớp 1-1 thuật ngữ xưởng Nhật).</summary>
    public static readonly IReadOnlyDictionary<string, string> BuiltInLabelsByVi = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        // Thông tin dự án
        ["Tên dự án"] = "プロジェクト名",
        ["Khối / nhóm"] = "区分",
        ["Định hướng trọng điểm"] = "重点施策",
        ["Hạng mục cải tiến"] = "改善項目",
        ["Bộ phận thực hiện"] = "部署",
        ["Bộ phận"] = "部署",
        ["Người phụ trách"] = "担当",
        ["Tháng bắt đầu"] = "開始月",
        ["Bắt đầu"] = "開始月",
        ["Sản phẩm / thiết bị / phạm vi áp dụng"] = "実施する製品/設備等",
        ["Sản phẩm / thiết bị"] = "実施する製品/設備等",
        ["Mã sản phẩm / thiết bị"] = "品番",
        ["Nội dung cải tiến"] = "説明",

        // Danh mục chuẩn KKV
        ["Khối sản xuất"] = "生産部門",
        ["Nâng cao năng suất"] = "生産性向上",
        ["Tiết kiệm năng lượng"] = "省エネ",
        ["Cải tiến không gian"] = "スペース改善",
        ["Cải tiến logistics"] = "物流改善",
        ["Cải tiến bảo dưỡng khuôn"] = "金型メンテ改善",
        ["Giảm lỗi"] = "不良削減",
        ["Rút ngắn chu kỳ"] = "サイクル短縮",
        ["Giảm sử dụng máy nén khí nhà máy"] = "工場エアーコンプレッサー削減",
        ["Tự hoàn thiện công đoạn"] = "自工程完結",
        ["Đa máy"] = "多台持ち",
        ["Sản xuất"] = "製造",
        ["Chất lượng"] = "品質",
        ["Kỹ thuật"] = "生技",
        ["Bảo trì"] = "保全",
        ["Kế hoạch sản xuất"] = "生管",

        // Cột tháng & tổng hợp
        ["Kế hoạch"] = "計画",
        ["Thực tế"] = "実績",
        ["Tổng năm"] = "年間合計",
        ["Tổng cộng"] = "合計",
        ["Lũy kế"] = "累計",
        ["Chênh lệch"] = "差異",
        ["Chênh lệch lũy kế"] = "累計差異",

        // Chỉ tiêu dự án & tháng phổ biến
        ["Số ngày làm việc"] = "稼働日",
        ["Hiện trạng"] = "現状",
        ["Tỷ lệ hiện trạng"] = "現状不良率",
        ["Mục tiêu đạt được"] = "達成目標",
        ["Mục tiêu"] = "達成目標",
        ["Ghi chú / lý do mục tiêu"] = "コメント・目標理由",
        ["Sản lượng tháng"] = "月産数量",
        ["Sản lượng tham chiếu"] = "基準生産数",
        ["Sản lượng thực tế"] = "生産数",
        ["Sản lượng"] = "生産数",
        ["Đơn giá"] = "単価",
        ["Đơn giá USD"] = "単価 USD",
        ["Đơn giá tham chiếu"] = "基準単価",
        ["Đơn giá điện"] = "電気代単価",
        ["Vốn đầu tư cần thiết USD"] = "必要投資金額 USD",
        ["Chi phí đầu tư"] = "必要投資金額",
        ["Mục tiêu hiệu quả tháng"] = "月間効果目標",
        ["Dự kiến giảm"] = "削減見込み",
        ["Giảm USD"] = "削減USD",
        ["Giảm USD/tháng"] = "月間削減USD",
        ["Độ khó"] = "難易度",
        ["Hiệu quả"] = "効果",
        ["Hiệu quả tiết kiệm điện"] = "省エネ効果",
        ["Tỷ lệ NG"] = "該当不良率",
        ["Tỷ lệ lỗi"] = "不良率",
        ["Thời gian chu kỳ"] = "サイクルタイム",
        ["Điện tiết kiệm/ngày"] = "日次節電量",
        ["Tiết kiệm điện"] = "省エネ",
        ["Số giờ tiết kiệm"] = "削減工数",

        // Chuẩn KKV bổ sung (biểu đồ, mẫu, chỉ tiêu mặc định & quý)
        ["Quý 1"] = "第1四半期",
        ["Quý 2"] = "第2四半期",
        ["Quý 3"] = "第3四半期",
        ["Quý 4"] = "第4四半期",
        ["Tự cấu hình"] = "カスタム構成",
        ["Giảm Cycle"] = "サイクルタイム短縮",
        ["Giảm lỗi / NG"] = "不良・NG削減",
        ["Cycle thực tế"] = "実績サイクルタイム",
        ["Cycle hiện tại"] = "現状サイクルタイム",
        ["Cycle mục tiêu"] = "目標サイクルタイム",
        ["Tỷ lệ NG hiện tại"] = "現状不良率",
        ["Tỷ lệ NG mục tiêu"] = "目標不良率",
        ["Đơn giá sản phẩm"] = "製品単価",
        ["Mức giảm dự kiến"] = "見込削減率",
        ["Hiệu quả dự kiến"] = "見込効果",
        ["Chi phí quy đổi"] = "換算単価",
        ["Thời gian giảm dự kiến"] = "見込短縮時間",
        ["Nhân lực giảm"] = "省人化人数",
        ["Lũy kế nhân lực giảm"] = "累計省人化人数",
        ["Giờ cải thiện"] = "改善工数",
        ["Lũy kế hiệu quả"] = "累計効果",
        ["Kế hoạch và thực tế theo tháng"] = "月別計画・実績推移",
        ["Hiệu quả lũy kế"] = "累計効果推移",
        ["Kế hoạch lũy kế"] = "累計計画",
        ["Thực tế lũy kế"] = "累計実績",
        ["So sánh hiệu quả theo dự án"] = "プロジェクト別効果比較",
        ["Hiệu quả thực tế"] = "実績効果",
        ["Hiệu quả dự án theo tháng"] = "プロジェクト月別効果",

        // Mô tả mặc định của biểu đồ & mẫu KKV
        ["Tổng hiệu quả của các dự án theo từng tháng."] = "各プロジェクトの月別効果合計。",
        ["So sánh kế hoạch và thực tế lũy kế."] = "計画と実績の累計を比較します。",
        ["Hiệu quả thực tế cả năm của từng dự án."] = "各プロジェクトの年間実績効果。",
        ["Kế hoạch và thực tế của dự án đang chọn."] = "選択中のプロジェクトの計画と実績。",
        ["Bắt đầu với bảng trống và tự bật từng trường cần dùng."] = "空のテーブルから始め、必要な項目だけを手動で追加します。",
        ["Sản lượng, hiệu quả và Cycle thực tế."] = "生産数・効果・実績サイクルタイム。",
        ["Sản lượng thực tế, tỷ lệ NG và hiệu quả."] = "生産数・該当不良率・効果。",
    };

    /// <summary>Từ điển hậu tố / đơn vị có chứa từ tiếng Việt (giữ nguyên đơn vị quốc tế như USD, %, kWh, pcs).</summary>
    public static readonly IReadOnlyDictionary<string, string> BuiltInSuffixesByVi = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        ["ngày"] = "日",
        ["giây/sp"] = "sec/個",
        ["giây/cái"] = "sec/個",
        ["giây"] = "sec",
        ["giờ"] = "H",
        ["giờ/tháng"] = "H/M",
        ["giờ/ngày"] = "H/D",
        ["USD/giờ"] = "USD/H",
        ["USD/tháng"] = "USD/M",
        ["USD/ngày"] = "USD/D",
        ["USD/sp"] = "USD/個",
        ["sản phẩm"] = "個",
        ["sp"] = "個",
        ["cái"] = "個",
        ["người"] = "名",
        ["người/ngày"] = "名/日",
        ["lần/tháng"] = "回/月",
        ["lần"] = "回",
        ["kWh/ngày"] = "kWh/日",
        ["kWh/tháng"] = "kWh/月",
        ["tháng"] = "月",
    };
}

/// <summary>Bộ nhãn cố định trên file Excel xuất ra cho 3 chế độ: Tiếng Việt (vi), Tiếng Nhật (ja), Song ngữ (vi-ja).</summary>
internal sealed record ExcelUiLabels(
    string MainSheetName,
    string ChartSheetName,
    string ParamSheetName,
    string DocIndexSheetName,
    string ReportTitle,
    string AllProjectsScope,
    string FilteredProjectsScope,
    string ExportedAtPrefix,
    string LiveFormulaHint,
    string DefaultCalShort,
    string MonthlyMetricColHeader,
    string DocumentsColHeader,
    string MonthFormat,
    string YearTotalLabel,
    string BackToSummary,
    string ChartHeaderTitle,
    string ChartYearHeader,
    string MonthlySuffixParen,
    string CumulativePrefix,
    string VarianceTableTitle,
    string CodeHeader,
    string MetricHeader,
    string MonthlyDiffLabel,
    string CumulativeDiffLabel,
    string MonthlyAttainmentLabel,
    string CumulativeAttainmentLabel,
    string ChartGraphicTitle,
    string ParamSheetTitle,
    string[] ParamHeaders,
    string ProjectFieldKind,
    string MonthlyFieldKind,
    string FullYearLabel,
    string DocIndexTitle,
    string[] DocIndexHeadersZip,
    string[] DocIndexHeadersXlsx,
    string DocFileCountUnit,
    string BoolTrue,
    string BoolFalse,
    string FileNameStem,
    string ZipFileNameStem)
{
    public string FormatMonth(int month) => string.Format(MonthFormat, month);

    public static ExcelUiLabels For(string mode, int year) => mode switch
    {
        "ja" => new ExcelUiLabels(
            MainSheetName: $"{year}年KKV改善計画及び実績",
            ChartSheetName: "グラフ",
            ParamSheetName: "計算パラメータ",
            DocIndexSheetName: "添付資料一覧",
            ReportTitle: $"{year}年 KKV 製造部 通期改善計画及び実績",
            AllProjectsScope: "対象: 全{0}件のプロジェクト",
            FilteredProjectsScope: "対象: {0} / {1}件 (フィルター適用)",
            ExportedAtPrefix: "出力日時",
            LiveFormulaHint: "Excel数式連動 · 部署列フィルター対応",
            DefaultCalShort: "稼働日",
            MonthlyMetricColHeader: "月次指標",
            DocumentsColHeader: "添付資料",
            MonthFormat: "{0}月度",
            YearTotalLabel: "年間合計",
            BackToSummary: "← 集計表に戻る",
            ChartHeaderTitle: $"{year}年 KKV改善積上げ グラフ・予実対比",
            ChartYearHeader: $"{year}年",
            MonthlySuffixParen: "(月度)",
            CumulativePrefix: "累計 ",
            VarianceTableTitle: "全体 改善積上げ金額 計画・実績・達成率",
            CodeHeader: "区分",
            MetricHeader: "項目",
            MonthlyDiffLabel: "実績 - 計画（差）",
            CumulativeDiffLabel: "実績累計 - 計画累計（差）",
            MonthlyAttainmentLabel: "達成率（月度）",
            CumulativeAttainmentLabel: "達成率（累計）",
            ChartGraphicTitle: $"{year}年 改善積上",
            ParamSheetTitle: $"計算パラメータ（非表示・未マッピング項目）— {year}年",
            ParamHeaders: ["プロジェクト", "種別", "項目名", "対象月・列", "値 / 数式", "単位"],
            ProjectFieldKind: "プロジェクト項目",
            MonthlyFieldKind: "月次項目",
            FullYearLabel: "通期",
            DocIndexTitle: "添付資料・改善エビデンス一覧",
            DocIndexHeadersZip: ["No.", "プロジェクト", "部署", "ファイル名", "形式", "サイズ", "添付箇所", "Excel内参照", "元ファイル (ZIP)"],
            DocIndexHeadersXlsx: ["No.", "プロジェクト", "部署", "ファイル名", "形式", "サイズ", "添付箇所", "Excel内参照"],
            DocFileCountUnit: "件 ↗",
            BoolTrue: "あり",
            BoolFalse: "なし",
            FileNameStem: $"KKV-Kaizen-Summary-{year}-JP",
            ZipFileNameStem: $"KKV-Kaizen-Package-{year}-JP"),

        "vi-ja" => new ExcelUiLabels(
            MainSheetName: $"KKV {year} (VI-JP)",
            ChartSheetName: "Biểu đồ - グラフ",
            ParamSheetName: "Tham số - 計算パラメータ",
            DocIndexSheetName: "Tài liệu - 添付資料",
            ReportTitle: $"TỔNG HỢP CẢI TIẾN KKV {year} / {year}年KKV改善計画及び実績",
            AllProjectsScope: "Phạm vi / 対象: {0} dự án / 件",
            FilteredProjectsScope: "Phạm vi / 対象: {0} / {1} dự án (lọc / フィルター)",
            ExportedAtPrefix: "Xuất lúc / 出力",
            LiveFormulaHint: "Công thức sống / 数式連動",
            DefaultCalShort: "Ngày LV\n稼働日",
            MonthlyMetricColHeader: "Chỉ tiêu tháng\n月次指標",
            DocumentsColHeader: "Tài liệu phụ\n添付資料",
            MonthFormat: "T{0} / {0}月度",
            YearTotalLabel: "Tổng năm / 年間合計",
            BackToSummary: "← Quay lại Bảng tổng hợp / 集計表に戻る",
            ChartHeaderTitle: $"BIỂU ĐỒ & ĐỐI CHIẾU KKV {year} / {year}年改善積上げグラフ",
            ChartYearHeader: $"Năm {year} / 年",
            MonthlySuffixParen: "(tháng / 月度)",
            CumulativePrefix: "Lũy kế / 累計 ",
            VarianceTableTitle: "ĐỐI CHIẾU TIẾN ĐỘ & TỶ LỆ ĐẠT / 予実対比・達成率",
            CodeHeader: "Mã\n区分",
            MetricHeader: "Chỉ tiêu / 項目",
            MonthlyDiffLabel: "Chênh lệch tháng / 月度差",
            CumulativeDiffLabel: "Chênh lệch lũy kế / 累計差",
            MonthlyAttainmentLabel: "% Đạt KH (tháng) / 月度達成率",
            CumulativeAttainmentLabel: "% Đạt KH (lũy kế) / 累計達成率",
            ChartGraphicTitle: $"KKV {year} / 改善積上",
            ParamSheetTitle: $"THAM SỐ TÍNH TOÁN / 計算パラメータ — {year}",
            ParamHeaders: ["Dự án / プロジェクト", "Loại / 種別", "Chỉ tiêu / 項目", "Tháng·Cột / 対象", "Giá trị / 値·数式", "Đơn vị / 単位"],
            ProjectFieldKind: "Dự án / プロジェクト",
            MonthlyFieldKind: "Tháng / 月次",
            FullYearLabel: "Cả năm / 通期",
            DocIndexTitle: "DANH MỤC TÀI LIỆU PHỤ / 添付資料一覧",
            DocIndexHeadersZip: ["STT", "Dự án / プロジェクト", "Bộ phận / 部署", "Tên tệp / ファイル名", "Định dạng / 形式", "Dung lượng", "Vị trí gắn / 添付箇所", "Sheet Excel", "Mở ZIP / 元ファイル"],
            DocIndexHeadersXlsx: ["STT", "Dự án / プロジェクト", "Bộ phận / 部署", "Tên tệp / ファイル名", "Định dạng / 形式", "Dung lượng", "Vị trí gắn / 添付箇所", "Sheet Excel"],
            DocFileCountUnit: " tệp / 件 ↗",
            BoolTrue: "Có / あり",
            BoolFalse: "Không / なし",
            FileNameStem: $"KKV-Bang-Tong-Hop-{year}-VI-JP",
            ZipFileNameStem: $"KKV-Bao-Cao-Day-Du-{year}-VI-JP"),

        _ => new ExcelUiLabels(
            MainSheetName: $"Tổng hợp KKV {year}",
            ChartSheetName: "Biểu đồ",
            ParamSheetName: "Tham số tính toán",
            DocIndexSheetName: "Danh mục tài liệu",
            ReportTitle: $"TỔNG HỢP KẾ HOẠCH & THỰC TẾ CẢI TIẾN KKV NĂM {year}",
            AllProjectsScope: "Phạm vi: Toàn bộ {0} dự án",
            FilteredProjectsScope: "Phạm vi: {0} / {1} dự án (theo bộ lọc)",
            ExportedAtPrefix: "Xuất lúc",
            LiveFormulaHint: "Công thức Excel sống · Lọc theo cột Bộ phận",
            DefaultCalShort: "Ngày LV",
            MonthlyMetricColHeader: "Chỉ tiêu tháng",
            DocumentsColHeader: "Tài liệu phụ",
            MonthFormat: "T{0}",
            YearTotalLabel: "Tổng năm",
            BackToSummary: "← Quay lại Bảng tổng hợp",
            ChartHeaderTitle: $"BIỂU ĐỒ & ĐỐI CHIẾU TỔNG HỢP KKV NĂM {year}",
            ChartYearHeader: $"Năm {year}",
            MonthlySuffixParen: "(tháng)",
            CumulativePrefix: "Lũy kế ",
            VarianceTableTitle: "BẢNG ĐỐI CHIẾU TIẾN ĐỘ, CHÊNH LỆCH & TỶ LỆ ĐẠT KẾ HOẠCH",
            CodeHeader: "Mã",
            MetricHeader: "Chỉ tiêu",
            MonthlyDiffLabel: "Chênh lệch tháng",
            CumulativeDiffLabel: "Chênh lệch lũy kế",
            MonthlyAttainmentLabel: "% Đạt kế hoạch (tháng)",
            CumulativeAttainmentLabel: "% Đạt kế hoạch (lũy kế)",
            ChartGraphicTitle: $"Biểu đồ KKV {year}",
            ParamSheetTitle: $"THAM SỐ TÍNH TOÁN (TRƯỜNG ẨN / CHƯA ÁNH XẠ LÊN BẢNG TỔNG HỢP) — NĂM {year}",
            ParamHeaders: ["Dự án", "Loại trường", "Tên chỉ tiêu", "Tháng / Cột", "Giá trị / Công thức", "Đơn vị"],
            ProjectFieldKind: "Chỉ tiêu dự án",
            MonthlyFieldKind: "Chỉ tiêu tháng",
            FullYearLabel: "Cả năm",
            DocIndexTitle: "DANH MỤC TÀI LIỆU PHỤ & MINH CHỨNG DỰ ÁN",
            DocIndexHeadersZip: ["STT", "Dự án", "Bộ phận", "Tên tệp", "Định dạng", "Dung lượng", "Vị trí đính kèm", "Xem trong Excel", "Mở tệp gốc (ZIP)"],
            DocIndexHeadersXlsx: ["STT", "Dự án", "Bộ phận", "Tên tệp", "Định dạng", "Dung lượng", "Vị trí đính kèm", "Xem trong Excel"],
            DocFileCountUnit: " tệp ↗",
            BoolTrue: "Có",
            BoolFalse: "Không",
            FileNameStem: $"KKV-Bang-Tong-Hop-{year}",
            ZipFileNameStem: $"KKV-Bao-Cao-Day-Du-{year}")
    };
}
