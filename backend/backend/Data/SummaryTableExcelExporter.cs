using System.Globalization;
using System.Text;
using System.Text.Json;
using backend.Calculations;
using backend.Models;
using ClosedXML.Excel;

namespace backend.Data;

public sealed record SummaryExportOptions(
    string Mode = "xlsx",
    bool IncludeDocuments = true,
    bool IncludeCharts = true,
    bool HideParametersSheet = false,
    string Language = "vi");

public sealed record SummaryExportResult(
    byte[] Bytes,
    string ContentType,
    string FileName);

/// <summary>
/// Xuất Bảng tổng hợp KKV ra tệp Excel (.xlsx) hoặc gói báo cáo đầy đủ (.zip):
/// - Cấu trúc chuẩn theo bảng KKV thực tế: KPI đỉnh, hàng Ngày làm việc, merge dọc cột phân cấp
///   (Khối / Định hướng / Hạng mục), "giả merge" cột Bộ phận tô màu riêng giữ tương thích AutoFilter + SUBTOTAL,
///   bố cục 3 tầng Tiền tố – Giá trị/Công thức – Hậu tố nền vàng cho cụm Chỉ tiêu dự án,
///   nút thu gọn Outline [-], tô xám các tháng trước StartMonth, mỗi chỉ tiêu tháng 1 hàng riêng với công thức sống.
/// - Sheet Biểu đồ & Đối chiếu liên kết công thức sống + % Đạt kế hoạch + Native Excel Combo Chart (Cột + Đường 2 trục).
/// - Sheet Tham số tính toán tự động (nếu công thức tham chiếu trường ẩn/chưa ánh xạ).
/// - Xuất tài liệu phụ (Danh mục tài liệu, sheet ảnh/Word/copy sheet Excel, và thư mục tệp gốc trong gói ZIP).
/// </summary>
public static class SummaryTableExcelExporter
{
    public const string ZipContentType = "application/zip";

    private static readonly string[] DepartmentPalette =
    [
        "#93C5FD", // xanh dương dịu
        "#86EFAC", // xanh lá dịu
        "#F9A8D4", // hồng dịu
        "#FCD34D", // vàng cam dịu
        "#C4B5FD", // tím dịu
        "#67E8F9", // xanh ngọc dịu
        "#FDA4AF", // đỏ hồng dịu
        "#A5B4FC", // chàm dịu
    ];

    public static byte[] Export(
        int year,
        ConfigurationDocument config,
        ProjectDataDocument data,
        List<Project> allYearProjects,
        IReadOnlyCollection<string>? filteredProjectIds) =>
        ExportDetailed(year, config, data, allYearProjects, filteredProjectIds, [], null, new SummaryExportOptions("xlsx", IncludeDocuments: false)).Bytes;

    public static SummaryExportResult ExportDetailed(
        int year,
        ConfigurationDocument config,
        ProjectDataDocument data,
        List<Project> allYearProjects,
        IReadOnlyCollection<string>? filteredProjectIds,
        IReadOnlyList<ProjectDocument> documents,
        Func<Guid, Stream?>? openDocumentStream,
        SummaryExportOptions? options = null,
        IReadOnlyList<LocalizedText>? localizedTexts = null)
    {
        options ??= new SummaryExportOptions();
        var isZip = string.Equals(options.Mode, "zip", StringComparison.OrdinalIgnoreCase);
        var text = new KkvTextResolver(options.Language, localizedTexts);
        var ui = ExcelUiLabels.For(text.LanguageMode, year);

        var filterSet = filteredProjectIds != null && filteredProjectIds.Count > 0
            ? filteredProjectIds.ToHashSet()
            : null;
        var exportedProjects = SortProjectsByHierarchy(
            filterSet == null
                ? allYearProjects
                : allYearProjects.Where(p => filterSet.Contains(p.Id)).ToList(),
            config);

        var engine = new FieldFormulaEngine(config, data, allYearProjects, filterSet);
        var visibleInfo = config.ProjectInformationFields.Where(f => f.Visible).Select(f => f.Id).ToHashSet();
        string InfoLabel(string role, string fallback) =>
            text.Resolve("ProjectInformationField", role, "label",
                config.ProjectInformationFields.Find(f => f.Id == role)?.Label ?? fallback);

        string CatalogLabel(ProjectCatalogItem? item, bool inline = false) =>
            item == null ? "" : text.Resolve("ProjectCatalogItem", item.Id, "label", item.Label, bilingualInline: inline);

        string ColLabel(MonthlyColumn mc, bool inline = false) =>
            text.Resolve("MonthlyColumn", mc.Id, "label", mc.Label, bilingualInline: inline);

        string FieldLabel(FieldDefinition f, string effectiveVi, bool inline = false) =>
            text.Resolve("FieldDefinition", f.Id, "label", effectiveVi, bilingualInline: inline);

        string? FieldSuffix(FieldDefinition f, string? effectiveVi) =>
            text.ResolveNullable("FieldDefinition", f.Id, "suffix", effectiveVi, bilingualInline: true);

        string MetricLabel(SummaryMetric m, bool inline = false) =>
            text.Resolve("SummaryMetric", m.Id, "label", m.Label, bilingualInline: inline);

        string? MetricSuffix(SummaryMetric m) =>
            text.ResolveNullable("SummaryMetric", m.Id, "suffix", m.Suffix, bilingualInline: true);

        string SummaryRowLabel(SummaryRow sr, bool inline = false) =>
            text.Resolve("SummaryRow", sr.Id, "label", sr.Label, bilingualInline: inline);

        string SummaryColLabel(SummaryColumn sc, bool inline = false) =>
            text.Resolve("SummaryColumn", sc.Id, "label", sc.Label, bilingualInline: inline);

        var monthlyColumns = config.MonthlyColumns.OrderBy(c => c.SortOrder).ToList();
        var defaultColumnId = monthlyColumns.FirstOrDefault(c => c.Role == "actual")?.Id
            ?? monthlyColumns.FirstOrDefault()?.Id
            ?? "actual";
        var summaryProjectColumns = BuildSummaryProjectColumns(config);
        var orderedProjectCols = summaryProjectColumns.SelectMany(x => x.Children).ToList();
        var summaryColumns = config.SummaryColumns
            .Where(c => c.Enabled && monthlyColumns.Any(m => c.ColumnIds.Contains(m.Id)))
            .OrderBy(c => c.SortOrder)
            .ToList();
        var summaryRows = config.SummaryRows.Where(r => r.Enabled).OrderBy(r => r.SortOrder).ToList();
        var calendarFields = config.FieldDefinitions
            .Where(f => f.DeletedAt == null && f.Scope == "calendar")
            .OrderBy(f => f.SortOrder)
            .ToList();

        var exportedProjectIds = exportedProjects.Select(p => p.Id).ToHashSet();
        var relevantDocuments = options.IncludeDocuments
            ? documents.Where(d => d.DeletedAt == null && exportedProjectIds.Contains(d.ProjectId)).ToList()
            : [];
        var hasDocColumn = relevantDocuments.Count > 0;

        var mainSheetName = ui.MainSheetName;
        var chartSheetName = ui.ChartSheetName;
        var paramSheetName = ui.ParamSheetName;

        var registry = new ExcelCellRegistry();
        var cachedValues = new Dictionary<string, Dictionary<string, object?>>();
        var charts = new List<ExcelComboChartSpec>();
        var zipEntries = new List<ZipAttachmentEntry>();

        // Bảng màu cố định theo từng Bộ phận (tôn trọng thứ tự danh mục)
        var deptColorMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var orderedDepts = config.ProjectCatalogItems
            .Where(i => i.Kind == "department")
            .OrderBy(i => i.SortOrder)
            .ThenBy(i => i.Label, StringComparer.CurrentCultureIgnoreCase)
            .ToList();
        for (var i = 0; i < orderedDepts.Count; i++)
            deptColorMap[orderedDepts[i].Label] = DepartmentPalette[i % DepartmentPalette.Length];

        string GetDepartmentColor(string? deptLabel)
        {
            if (string.IsNullOrWhiteSpace(deptLabel)) return "#F1F5F9";
            if (!deptColorMap.TryGetValue(deptLabel, out var hex))
            {
                hex = DepartmentPalette[deptColorMap.Count % DepartmentPalette.Length];
                deptColorMap[deptLabel] = hex;
            }
            return hex;
        }

        void RecordCachedValue(string sheetName, int row, int col, object? val)
        {
            if (val == null) return;
            if (!cachedValues.TryGetValue(sheetName, out var map))
            {
                map = [];
                cachedValues[sheetName] = map;
            }
            map[$"{ExcelCellRegistry.ToColumnLetter(col)}{row}"] = val;
        }

        using var workbook = new XLWorkbook();
        var ws = workbook.AddWorksheet(mainSheetName);
        ws.Style.Font.FontName = "Arial";
        ws.Style.Font.FontSize = 10;

        // Hàng 1: Tiêu đề, Hàng 2..topStripEnd: KPI + Lịch làm việc, tiếp theo 2 hàng Header (Row 5–6)
        var calendarStartRow = 4;
        var calendarRowsCount = Math.Max(1, calendarFields.Count);
        var headerRow1 = calendarStartRow + calendarRowsCount;
        var headerRow2 = headerRow1 + 1;
        var dataStartRow = headerRow2 + 1;

        // 1. Định vị toàn bộ các cột động trên Sheet 1
        var col = 1;
        var projectMergedInfoCols = new List<int>();

        int AddInfoCol(string label, double width, bool mergePerProject)
        {
            var c = col++;
            ws.Range(headerRow1, c, headerRow2, c).Merge();
            ws.Cell(headerRow1, c).Value = label;
            ws.Column(c).Width = width;
            if (mergePerProject) projectMergedInfoCols.Add(c);
            return c;
        }

        // 3 cột phân cấp lớn (merge dọc xuyên các dự án cùng nhóm)
        var categoryCol = visibleInfo.Contains("categoryId") ? AddInfoCol(InfoLabel("categoryId", "Khối / nhóm"), 13, false) : -1;
        var strategicCol = visibleInfo.Contains("strategicMeasureId") ? AddInfoCol(InfoLabel("strategicMeasureId", "Định hướng trọng điểm"), 17, false) : -1;
        var itemCol = visibleInfo.Contains("improvementItemId") ? AddInfoCol(InfoLabel("improvementItemId", "Hạng mục cải tiến"), 18, false) : -1;

        // Cột Bộ phận (merge/giả merge thông minh theo PrimaryMetricRow -> luôn căn giữa đẹp và giữ AutoFilter + SUBTOTAL chuẩn 100%)
        var deptCol = visibleInfo.Contains("departmentId") ? AddInfoCol(InfoLabel("departmentId", "Bộ phận thực hiện"), 15, false) : -1;

        // Các cột thông tin định danh dự án (merge dọc trong nội bộ từng dự án)
        var nameCol = AddInfoCol(InfoLabel("name", "Tên dự án"), 28, true);
        var targetCol = visibleInfo.Contains("targetName") ? AddInfoCol(InfoLabel("targetName", "Sản phẩm / thiết bị"), 24, true) : -1;
        var descCol = visibleInfo.Contains("description") ? AddInfoCol(InfoLabel("description", "Nội dung cải tiến"), 28, true) : -1;
        var ownerCol = visibleInfo.Contains("owner") ? AddInfoCol(InfoLabel("owner", "Người phụ trách"), 15, true) : -1;
        var startMonthCol = visibleInfo.Contains("startMonth") ? AddInfoCol(InfoLabel("startMonth", "Tháng bắt đầu"), 14, true) : -1;

        var projectColStart = col;
        foreach (var node in summaryProjectColumns)
        {
            if (node.GroupLabel == null)
            {
                var c = col++;
                var cLabel = text.Resolve("SummaryProjectColumn", node.Children[0].Id, "label", node.Children[0].Label);
                ws.Range(headerRow1, c, headerRow2, c).Merge();
                ws.Cell(headerRow1, c).Value = cLabel;
                ws.Column(c).Width = ComputeHeaderColWidth(cLabel, minWidth: 14.5, maxWidth: 20);
            }
            else
            {
                var start = col;
                foreach (var child in node.Children)
                {
                    var childLabel = text.Resolve("SummaryProjectColumn", child.Id, "label", child.Label);
                    ws.Cell(headerRow2, col).Value = childLabel;
                    ws.Column(col).Width = ComputeHeaderColWidth(childLabel, minWidth: 14.5, maxWidth: 19);
                    col++;
                }
                if (col - start > 1) ws.Range(headerRow1, start, headerRow1, col - 1).Merge();
                var gLabel = node.GroupId != null
                    ? text.Resolve("ColumnGroup", node.GroupId, "label", node.GroupLabel)
                    : node.GroupLabel;
                ws.Cell(headerRow1, start).Value = gLabel;
            }
        }
        var projectColEnd = col - 1;

        var metricLabelCol = col++;
        ws.Range(headerRow1, metricLabelCol, headerRow2, metricLabelCol).Merge();
        ws.Cell(headerRow1, metricLabelCol).Value = ui.MonthlyMetricColHeader;
        ws.Column(metricLabelCol).Width = 24;

        var monthStartCol = col;
        var monthColMap = new Dictionary<(int Month, string ColId), int>();
        for (var month = 1; month <= 12; month++)
        {
            var start = col;
            foreach (var mc in monthlyColumns)
            {
                ws.Cell(headerRow2, col).Value = ColLabel(mc);
                ws.Column(col).Width = 13;
                monthColMap[(month, mc.Id)] = col;
                col++;
            }
            if (col - start > 1) ws.Range(headerRow1, start, headerRow1, col - 1).Merge();
            ws.Cell(headerRow1, start).Value = ui.FormatMonth(month);
        }

        var summaryColStart = col;
        var summaryColSubColumns = new List<(SummaryColumn Summary, List<MonthlyColumn> Columns)>();
        var summaryColMap = new Dictionary<(string SummaryColId, string ColId), int>();
        foreach (var sc in summaryColumns)
        {
            var cols = monthlyColumns.Where(m => sc.ColumnIds.Contains(m.Id)).ToList();
            summaryColSubColumns.Add((sc, cols));
            if (sc.SingleColumn && cols.Count == 1)
            {
                var mc = cols[0];
                ws.Range(headerRow1, col, headerRow2, col).Merge();
                ws.Cell(headerRow1, col).Value = SummaryColLabel(sc);
                ws.Column(col).Width = 15.5;
                summaryColMap[(sc.Id, mc.Id)] = col;
                col++;
                continue;
            }
            var start = col;
            foreach (var mc in cols)
            {
                ws.Cell(headerRow2, col).Value = ColLabel(mc);
                ws.Column(col).Width = 14.5;
                summaryColMap[(sc.Id, mc.Id)] = col;
                col++;
            }
            if (col - start > 1) ws.Range(headerRow1, start, headerRow1, col - 1).Merge();
            ws.Cell(headerRow1, start).Value = SummaryColLabel(sc);
        }

        var docCol = -1;
        if (hasDocColumn)
        {
            docCol = col++;
            ws.Range(headerRow1, docCol, headerRow2, docCol).Merge();
            ws.Cell(headerRow1, docCol).Value = ui.DocumentsColHeader;
            ws.Column(docCol).Width = 14;
            projectMergedInfoCols.Add(docCol);
        }

        var lastCol = col - 1;

        // 2. Tiêu đề báo cáo (Rows 1–2) & Hàng Trường lịch / Ngày làm việc (Rows 4..)
        var titleEndCol = Math.Min(lastCol, Math.Max(nameCol + 2, metricLabelCol));
        ws.Range(1, 1, 1, titleEndCol).Merge();
        ws.Cell(1, 1).Value = ui.ReportTitle;
        ws.Cell(1, 1).Style.Font.Bold = true;
        ws.Cell(1, 1).Style.Font.FontSize = 14;
        ws.Cell(1, 1).Style.Font.FontColor = XLColor.FromHtml("#0F3D44");
        ws.Cell(1, 1).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Row(1).Height = 28;

        var scopeNote = filterSet == null
            ? string.Format(CultureInfo.InvariantCulture, ui.AllProjectsScope, exportedProjects.Count)
            : string.Format(CultureInfo.InvariantCulture, ui.FilteredProjectsScope, exportedProjects.Count, allYearProjects.Count);
        var dateStamp = text.LanguageMode == "ja"
            ? DateTime.Now.ToString("yyyy/MM/dd HH:mm", CultureInfo.InvariantCulture)
            : DateTime.Now.ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture);
        ws.Range(2, 1, 2, titleEndCol).Merge();
        ws.Cell(2, 1).Value = $"{scopeNote}   |   {ui.ExportedAtPrefix}: {dateStamp}   |   {ui.LiveFormulaHint}";
        ws.Cell(2, 1).Style.Font.FontSize = 9.5;
        ws.Cell(2, 1).Style.Font.FontColor = XLColor.FromHtml("#475569");
        ws.Row(2).Height = 20;
        ws.Row(3).Height = 20;

        for (var cIdx = 0; cIdx < calendarFields.Count; cIdx++)
        {
            var calField = calendarFields[cIdx];
            var calRow = calendarStartRow + cIdx;
            ws.Row(calRow).Height = text.LanguageMode == "vi-ja" ? 28 : 22;

            ws.Cell(calRow, metricLabelCol).Value = FieldLabel(calField, calField.Label, inline: true);
            ws.Cell(calRow, metricLabelCol).Style.Font.Bold = true;
            ws.Cell(calRow, metricLabelCol).Style.Font.FontColor = XLColor.FromHtml("#1E3A5F");
            ws.Cell(calRow, metricLabelCol).Style.Fill.BackgroundColor = XLColor.FromHtml("#EEF4F8");
            ws.Cell(calRow, metricLabelCol).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(calRow, metricLabelCol).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;

            var calShortLabel = FieldSuffix(calField, calField.Suffix) ?? ui.DefaultCalShort;
            for (var month = 1; month <= 12; month++)
            {
                var monthFirstCol = monthStartCol + (month - 1) * monthlyColumns.Count;
                var valueCol = monthlyColumns.Count >= 2 ? monthFirstCol + 1 : monthFirstCol;
                if (monthlyColumns.Count >= 2)
                {
                    var labelCell = ws.Cell(calRow, monthFirstCol);
                    labelCell.Value = text.LanguageMode == "ja" ? ui.DefaultCalShort : calShortLabel;
                    labelCell.Style.Font.FontSize = 9;
                    labelCell.Style.Font.FontColor = XLColor.FromHtml("#475569");
                    labelCell.Style.Fill.BackgroundColor = XLColor.FromHtml("#F8FAFC");
                    labelCell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                    labelCell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
                    labelCell.Style.Alignment.WrapText = true;
                }

                var valCell = ws.Cell(calRow, valueCol);
                var stored = calField.InputMode == "fixed"
                    ? calField.FixedValue
                    : data.CalendarValues.Find(v => v.FieldId == calField.Id && v.Year == year && v.Month == month)?.Value;
                var raw = AstEvaluator.Raw(stored);
                WriteLiteralScalar(valCell, raw, calField, null, ui: ui);
                valCell.Style.Font.Bold = true;
                valCell.Style.Fill.BackgroundColor = XLColor.FromHtml("#FFFFFF");
                valCell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                valCell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;

                var monthCalRange = ws.Range(calRow, monthFirstCol, calRow, monthFirstCol + monthlyColumns.Count - 1);
                monthCalRange.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
                monthCalRange.Style.Border.InsideBorder = XLBorderStyleValues.Thin;
                monthCalRange.Style.Border.OutsideBorderColor = XLColor.FromHtml("#CBD5E1");
                monthCalRange.Style.Border.InsideBorderColor = XLColor.FromHtml("#E2E8F0");

                registry.Register(
                    ExcelCellRegistry.CalendarKey(calField.Id, month),
                    new ExcelCellRegistry.CellRef(mainSheetName, calRow, valueCol, AbsoluteRow: true));
            }
        }

        // Style Header 2 tầng với chiều cao tự động theo số dòng chữ (chừa khoảng cho nút AutoFilter ở hàng 6)
        var headerRange = ws.Range(headerRow1, 1, headerRow2, lastCol);
        headerRange.Style.Font.Bold = true;
        headerRange.Style.Fill.BackgroundColor = XLColor.FromHtml("#D8EAEB");
        headerRange.Style.Font.FontColor = XLColor.FromHtml("#153A40");
        headerRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        headerRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        headerRange.Style.Alignment.WrapText = true;

        var maxMergedHeaderLines = 1;
        var maxRow1OnlyLines = 1;
        var maxRow2OnlyLines = 1;
        for (var c = 1; c <= lastCol; c++)
        {
            var colW = Math.Max(8, ws.Column(c).Width - 3.2); // trừ khoảng nút AutoFilter ▼
            var c1 = ws.Cell(headerRow1, c);
            var c2 = ws.Cell(headerRow2, c);
            if (c1.IsMerged() && c1.MergedRange()!.RowCount() == 2)
            {
                maxMergedHeaderLines = Math.Max(maxMergedHeaderLines, EstimateWrappedLines(c1.GetString(), colW, bold: true));
            }
            else
            {
                if (!string.IsNullOrWhiteSpace(c1.GetString()))
                {
                    var spanW = c1.IsMerged()
                        ? Enumerable.Range(c1.MergedRange()!.FirstColumn().ColumnNumber(), c1.MergedRange()!.ColumnCount())
                            .Sum(ci => ws.Column(ci).Width) - 2
                        : colW;
                    maxRow1OnlyLines = Math.Max(maxRow1OnlyLines, EstimateWrappedLines(c1.GetString(), Math.Max(8, spanW), bold: true));
                }
                if (!string.IsNullOrWhiteSpace(c2.GetString()))
                    maxRow2OnlyLines = Math.Max(maxRow2OnlyLines, EstimateWrappedLines(c2.GetString(), colW, bold: true));
            }
        }
        var h1Height = Math.Max(26.0, maxRow1OnlyLines * 15.0 + 10.0);
        var h2Height = Math.Max(24.0, maxRow2OnlyLines * 15.0 + 10.0);
        var neededTotalHeader = maxMergedHeaderLines * 15.5 + 18; // thêm đệm để chữ không chạm nút lọc ▼ góc dưới
        if (h1Height + h2Height < neededTotalHeader)
        {
            var extra = Math.Ceiling((neededTotalHeader - h1Height - h2Height) / 2.0);
            h1Height += extra;
            h2Height += extra;
        }
        ws.Row(headerRow1).Height = h1Height;
        ws.Row(headerRow2).Height = h2Height;

        for (var month = 1; month <= 12; month++)
        {
            foreach (var mc in monthlyColumns)
            {
                var c = monthColMap[(month, mc.Id)];
                ws.Cell(headerRow2, c).Style.Fill.BackgroundColor = HeaderTintForColumn(mc);
            }
        }
        foreach (var (sc, cols) in summaryColSubColumns)
        {
            foreach (var mc in cols)
            {
                var c = summaryColMap[(sc.Id, mc.Id)];
                ws.Cell(sc.SingleColumn && cols.Count == 1 ? headerRow1 : headerRow2, c).Style.Fill.BackgroundColor = XLColor.FromHtml("#C8E3E5");
            }
        }

        // Tiền kiểm tra xem bảng có dùng hậu tố chỉ tiêu dự án hay không để đồng nhất dải nền vàng đáy khối
        var preparedProjects = exportedProjects.Select(p =>
        {
            var monthlyItems = EffectiveMonthlyFields(config, p);
            var projFields = new List<PreparedProjectCol>();
            var hasPrefix = false;
            var hasSuffix = false;
            for (var i = 0; i < orderedProjectCols.Count; i++)
            {
                var c = projectColStart + i;
                var pFields = ProjectFieldsForSummaryColumn(config, p, orderedProjectCols[i].Id);
                string? prefix = null;
                string? suffix = null;
                if (pFields.Count == 1)
                {
                    var pf = pFields[0];
                    var stored = pf.Field.InputMode == "fixed"
                        ? pf.Field.FixedValue
                        : data.FieldValues.Find(x => x.ProjectId == p.Id && x.FieldId == pf.Field.Id)?.Value;
                    prefix = FirstNonBlank(ExtractNumericLeftNote(stored), text.ResolveNullable("FieldDefinition", pf.Field.Id, "prefix", pf.Field.Prefix));
                    suffix = FirstNonBlank(ExtractNumericRightNote(stored), FieldSuffix(pf.Field, pf.Suffix));
                    if (!string.IsNullOrWhiteSpace(prefix)) hasPrefix = true;
                    if (!string.IsNullOrWhiteSpace(suffix)) hasSuffix = true;
                }
                projFields.Add(new(c, pFields, prefix, suffix));
            }
            return new PreparedProject(p, monthlyItems, projFields, hasPrefix, hasSuffix);
        }).ToList();

        var workbookUsesYellowSuffixStrip = orderedProjectCols.Count > 0 && preparedProjects.Any(x => x.HasSuffix);

        // 3. PASS 1: Bố trí dòng dự án (hỗ trợ 3 tầng Tiền tố – Số/Công thức – Hậu tố vàng) & đăng ký tọa độ
        var projectBlocks = new List<ProjectBlockLayout>();
        var projectFirstRowMap = new Dictionary<string, int>();
        var currentRow = dataStartRow;

        foreach (var prep in preparedProjects)
        {
            var p = prep.Project;
            // Chỉ bật dải vàng chân khối khi dự án thực sự có ít nhất 1 chỉ tiêu dự án hiển thị trên cụm cột dự án
            var hasAnyMappedProjectField = prep.ProjectCols.Any(x => x.Fields.Count > 0);
            var hasYellowStrip = workbookUsesYellowSuffixStrip && hasAnyMappedProjectField && (prep.HasSuffix || prep.MonthlyItems.Count >= 2);
            var minRowsForTiers = prep.HasPrefix && hasYellowStrip ? 3
                : (prep.HasPrefix || hasYellowStrip) ? 2 : 1;
            var rowCount = Math.Max(Math.Max(1, prep.MonthlyItems.Count), minRowsForTiers);
            var startRow = currentRow;
            var endRow = startRow + rowCount - 1;
            projectFirstRowMap[p.Id] = startRow;

            // Tính vị trí từng tầng cho từng cột chỉ tiêu dự án và đăng ký đúng tọa độ valueRow
            var projColLayouts = new List<ProjectColCellLayout>();
            foreach (var colInfo in prep.ProjectCols)
            {
                var (prefixRow, valStartRow, valEndRow, suffixRow) = ComputeProjectFieldTiers(
                    startRow, endRow, rowCount, hasYellowStrip, !string.IsNullOrWhiteSpace(colInfo.Prefix));
                projColLayouts.Add(new(colInfo.Col, colInfo.Fields, colInfo.Prefix, colInfo.Suffix,
                    prefixRow, valStartRow, valEndRow, suffixRow));

                if (colInfo.Fields.Count == 1)
                {
                    registry.Register(
                        ExcelCellRegistry.ProjectFieldKey(p.Id, colInfo.Fields[0].Field.Id),
                        new ExcelCellRegistry.CellRef(mainSheetName, valStartRow, colInfo.Col, AbsoluteRow: true, AbsoluteCol: true));
                }
            }

            // Gán từng chỉ tiêu tháng vào 1 hàng riêng trong khối dự án
            var monthlyRows = new List<(int Row, EffectiveMonthlyItem? Item)>();
            var itemByRow = new Dictionary<int, EffectiveMonthlyItem>();
            if (prep.MonthlyItems.Count == 1 && rowCount == 3)
            {
                // 1 chỉ tiêu tháng duy nhất trong khối 3 hàng -> đặt ngay hàng giữa cho cân đối với hàng giá trị & Bộ phận
                itemByRow[startRow + 1] = prep.MonthlyItems[0];
            }
            else
            {
                for (var i = 0; i < prep.MonthlyItems.Count; i++)
                    itemByRow[startRow + i] = prep.MonthlyItems[i];
            }

            int? primaryMetricRow = null;
            for (var r = startRow; r <= endRow; r++)
            {
                itemByRow.TryGetValue(r, out var item);
                monthlyRows.Add((r, item));
                if (item == null) continue;

                if (primaryMetricRow == null && !string.IsNullOrEmpty(item.SummaryMetricId))
                    primaryMetricRow = r;

                for (var month = 1; month <= 12; month++)
                {
                    foreach (var mc in monthlyColumns)
                    {
                        if (!item.AllowedColumnIds.Contains(mc.Id)) continue;
                        registry.Register(
                            ExcelCellRegistry.MonthlyFieldKey(p.Id, item.Field.Id, month, mc.Id),
                            new ExcelCellRegistry.CellRef(mainSheetName, r, monthColMap[(month, mc.Id)]));
                    }
                }

                if (!string.IsNullOrEmpty(item.SummaryMetricId))
                {
                    foreach (var (sc, cols) in summaryColSubColumns)
                    {
                        foreach (var mc in cols)
                        {
                            if (!sc.SingleColumn && !item.AllowedColumnIds.Contains(mc.Id)) continue;
                            var hasFormula = SummaryFormula.ResolveColumnFormula(
                                config.SummaryFormulas, sc.Id, item.SummaryMetricId, mc.Id, p.Id) != null;
                            if (!hasFormula) continue;
                            registry.Register(
                                ExcelCellRegistry.SummaryColumnKey(p.Id, sc.Id, item.SummaryMetricId, mc.Id),
                                new ExcelCellRegistry.CellRef(mainSheetName, r, summaryColMap[(sc.Id, mc.Id)]));
                        }
                    }
                }
            }

            var resolvedPrimaryRow = primaryMetricRow ?? (rowCount >= 3 ? startRow + 1 : startRow);
            projectBlocks.Add(new(p, startRow, endRow, resolvedPrimaryRow, hasYellowStrip, projColLayouts, monthlyRows));
            currentRow = endRow + 1;
        }

        var lastProjectRow = Math.Max(headerRow2, currentRow - 1);

        // 4. Chân bảng tổng hợp: mỗi cặp (SummaryRow × SummaryMetric) 1 hàng Excel riêng
        var footerRows = new List<FooterRowLayout>();
        var orderedMetrics = config.MonthlySummaryMetrics.Where(m => m.Enabled).OrderBy(m => m.SortOrder).ToList();

        foreach (var sr in summaryRows)
        {
            var rowDefs = config.SummaryFormulas.Where(f => f.TargetKind == "row" && f.SummaryId == sr.Id).ToList();
            var metricsInRow = orderedMetrics.Where(m => rowDefs.Any(d => d.MetricId == m.Id)).ToList();
            foreach (var metricId in rowDefs.Select(d => d.MetricId).Distinct())
            {
                if (metricsInRow.All(m => m.Id != metricId))
                {
                    var found = config.MonthlySummaryMetrics.Find(m => m.Id == metricId);
                    if (found != null) metricsInRow.Add(found);
                }
            }

            foreach (var metric in metricsInRow)
            {
                var r = currentRow++;
                footerRows.Add(new(r, sr, metric));

                if (sr.ShowInMonthlyColumns)
                {
                    for (var month = 1; month <= 12; month++)
                    {
                        foreach (var mc in monthlyColumns)
                        {
                            if (rowDefs.Any(d => d.MetricId == metric.Id && d.ColumnId == mc.Id))
                            {
                                registry.Register(
                                    ExcelCellRegistry.SummaryRowKey(sr.Id, metric.Id, month, mc.Id),
                                    new ExcelCellRegistry.CellRef(mainSheetName, r, monthColMap[(month, mc.Id)]));
                            }
                        }
                    }
                }

                foreach (var (sc, cols) in summaryColSubColumns)
                {
                    if (!sr.SummaryColumnIds.Contains(sc.Id)) continue;
                    foreach (var mc in cols)
                    {
                        if (rowDefs.Any(d => d.MetricId == metric.Id && d.ColumnId == mc.Id))
                        {
                            registry.Register(
                                ExcelCellRegistry.SummaryIntersectionKey(sr.Id, sc.Id, metric.Id, mc.Id),
                                new ExcelCellRegistry.CellRef(mainSheetName, r, summaryColMap[(sc.Id, mc.Id)]));
                        }
                    }
                }
            }
        }

        // 5. PASS 2: Khám phá trường ẩn / chưa ánh xạ có tham gia công thức → sheet Tham số tính toán
        var compiler = new ExcelFormulaCompiler(config, allYearProjects, exportedProjects, filterSet, registry, mainSheetName);
        var pendingMissing = new Queue<ExcelFormulaCompiler.MissingReference>();
        var discoveredMissing = new List<ExcelFormulaCompiler.MissingReference>();
        var discoveredKeys = new HashSet<string>();

        void EnqueueMissing(CalculationQuery q, JsonElement ast)
        {
            foreach (var m in compiler.CollectMissingReferences(q, ast))
            {
                var key = m.Scope == "project"
                    ? ExcelCellRegistry.ProjectFieldKey(m.ProjectId, m.FieldId)
                    : ExcelCellRegistry.MonthlyFieldKey(m.ProjectId, m.FieldId, m.Month ?? 1, m.ColumnId ?? defaultColumnId);
                if (discoveredKeys.Add(key))
                {
                    discoveredMissing.Add(m);
                    pendingMissing.Enqueue(m);
                }
            }
        }

        foreach (var block in projectBlocks)
        {
            foreach (var colLayout in block.ProjectColLayouts)
            {
                if (colLayout.Fields.Count != 1) continue;
                var q = new CalculationQuery(block.Project.Id, colLayout.Fields[0].Field.Id, year, 12, defaultColumnId);
                var f = engine.EffectiveFormula(q);
                if (f is { ValueKind: JsonValueKind.Object } obj && obj.TryGetProperty("ast", out var ast))
                    EnqueueMissing(q, ast);
            }
            foreach (var (_, item) in block.MonthlyRows)
            {
                if (item == null) continue;
                for (var month = 1; month <= 12; month++)
                {
                    foreach (var mc in monthlyColumns)
                    {
                        if (!item.AllowedColumnIds.Contains(mc.Id)) continue;
                        var q = new CalculationQuery(block.Project.Id, item.Field.Id, year, month, mc.Id);
                        var f = engine.EffectiveFormula(q);
                        if (f is { ValueKind: JsonValueKind.Object } obj && obj.TryGetProperty("ast", out var ast))
                            EnqueueMissing(q, ast);
                    }
                }
                if (!string.IsNullOrEmpty(item.SummaryMetricId))
                {
                    foreach (var (sc, cols) in summaryColSubColumns)
                    {
                        foreach (var mc in cols)
                        {
                            if (!sc.SingleColumn && !item.AllowedColumnIds.Contains(mc.Id)) continue;
                            var def = SummaryFormula.ResolveColumnFormula(
                                config.SummaryFormulas, sc.Id, item.SummaryMetricId, mc.Id, block.Project.Id);
                            if (def != null && def.Formula.ValueKind == JsonValueKind.Object && def.Formula.TryGetProperty("ast", out var ast))
                                EnqueueMissing(new CalculationQuery(block.Project.Id, item.SummaryMetricId, year, sc.Months.DefaultIfEmpty(12).Max(), mc.Id, "summaryColumn", sc.Id), ast);
                        }
                    }
                }
            }
        }
        var repProjectId = exportedProjects.FirstOrDefault()?.Id ?? allYearProjects.FirstOrDefault()?.Id ?? "";
        foreach (var fr in footerRows)
        {
            var rowDefs = config.SummaryFormulas.Where(f => f.TargetKind == "row" && f.SummaryId == fr.SummaryRow.Id && f.MetricId == fr.Metric.Id).ToList();
            if (fr.SummaryRow.ShowInMonthlyColumns)
            {
                for (var month = 1; month <= 12; month++)
                {
                    foreach (var def in rowDefs)
                    {
                        if (def.Formula.ValueKind == JsonValueKind.Object && def.Formula.TryGetProperty("ast", out var ast))
                            EnqueueMissing(new CalculationQuery(repProjectId, fr.Metric.Id, year, month, def.ColumnId, "summaryRow", fr.SummaryRow.Id), ast);
                    }
                }
            }
        }

        var guard = 0;
        while (pendingMissing.Count > 0 && guard++ < 5000)
        {
            var item = pendingMissing.Dequeue();
            var q = item.Scope == "project"
                ? new CalculationQuery(item.ProjectId, item.FieldId, year, 12, defaultColumnId)
                : new CalculationQuery(item.ProjectId, item.FieldId, year, item.Month ?? 1, item.ColumnId ?? defaultColumnId);
            var f = engine.EffectiveFormula(q);
            if (f is { ValueKind: JsonValueKind.Object } obj && obj.TryGetProperty("ast", out var ast))
                EnqueueMissing(q, ast);
        }

        IXLWorksheet? paramSheet = null;
        var paramRowsToCompile = new List<(int Row, ExcelFormulaCompiler.MissingReference Ref, FieldDefinition Field, string? Suffix)>();
        if (discoveredMissing.Count > 0)
        {
            paramSheet = workbook.AddWorksheet(paramSheetName);
            paramSheet.Style.Font.FontName = "Arial";
            paramSheet.Style.Font.FontSize = 10;
            if (options.HideParametersSheet) paramSheet.Visibility = XLWorksheetVisibility.Hidden;

            paramSheet.Range(1, 1, 1, 6).Merge();
            paramSheet.Cell(1, 1).Value = ui.ParamSheetTitle;
            paramSheet.Cell(1, 1).Style.Font.Bold = true;
            paramSheet.Cell(1, 1).Style.Font.FontSize = 12;
            paramSheet.Cell(1, 1).Style.Font.FontColor = XLColor.FromHtml("#0F3D44");
            paramSheet.Row(1).Height = 24;

            var pHeaders = ui.ParamHeaders;
            var pWidths = new double[] { 34, 16, 28, 18, 18, 14 };
            for (var c = 0; c < pHeaders.Length; c++)
            {
                paramSheet.Cell(3, c + 1).Value = pHeaders[c];
                paramSheet.Column(c + 1).Width = pWidths[c];
            }
            var pHeaderRange = paramSheet.Range(3, 1, 3, 6);
            pHeaderRange.Style.Font.Bold = true;
            pHeaderRange.Style.Fill.BackgroundColor = XLColor.FromHtml("#D8EAEB");
            pHeaderRange.Style.Font.FontColor = XLColor.FromHtml("#153A40");
            pHeaderRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            paramSheet.Row(3).Height = 22;

            var pRow = 4;
            var colLabels = config.MonthlyColumns.ToDictionary(c => c.Id, c => ColLabel(c, inline: true));
            foreach (var mRef in discoveredMissing)
            {
                var proj = allYearProjects.Find(p => p.Id == mRef.ProjectId);
                var field = config.FieldDefinitions.Find(f => f.Id == mRef.FieldId);
                if (proj == null || field == null) continue;

                var suffix = FieldSuffix(field, ResolveEffectiveSuffix(config, proj, field));
                var label = FieldLabel(field, ResolveEffectiveLabel(config, proj, field), inline: true);
                paramSheet.Cell(pRow, 1).Value = proj.Name;
                paramSheet.Cell(pRow, 2).Value = mRef.Scope == "project" ? ui.ProjectFieldKind : ui.MonthlyFieldKind;
                paramSheet.Cell(pRow, 3).Value = label;
                paramSheet.Cell(pRow, 4).Value = mRef.Scope == "project"
                    ? ui.FullYearLabel
                    : $"{ui.FormatMonth(mRef.Month ?? 1)} · {colLabels.GetValueOrDefault(mRef.ColumnId ?? "", mRef.ColumnId ?? "")}";
                paramSheet.Cell(pRow, 6).Value = suffix ?? "";

                var key = mRef.Scope == "project"
                    ? ExcelCellRegistry.ProjectFieldKey(mRef.ProjectId, mRef.FieldId)
                    : ExcelCellRegistry.MonthlyFieldKey(mRef.ProjectId, mRef.FieldId, mRef.Month ?? 1, mRef.ColumnId ?? defaultColumnId);
                registry.Register(key, new ExcelCellRegistry.CellRef(paramSheetName, pRow, 5, AbsoluteRow: true, AbsoluteCol: true));
                paramRowsToCompile.Add((pRow, mRef, field, suffix));
                pRow++;
            }

            if (pRow > 4)
            {
                var pr = paramSheet.Range(3, 1, pRow - 1, 6);
                pr.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
                pr.Style.Border.InsideBorder = XLBorderStyleValues.Thin;
                pr.Style.Border.OutsideBorderColor = XLColor.FromHtml("#CBD5E1");
                pr.Style.Border.InsideBorderColor = XLColor.FromHtml("#CBD5E1");
            }
            paramSheet.SheetView.Freeze(3, 0);
        }

        if (paramSheet != null)
        {
            foreach (var (pRow, mRef, field, suffix) in paramRowsToCompile)
            {
                var q = mRef.Scope == "project"
                    ? new CalculationQuery(mRef.ProjectId, mRef.FieldId, year, 12, defaultColumnId)
                    : new CalculationQuery(mRef.ProjectId, mRef.FieldId, year, mRef.Month ?? 1, mRef.ColumnId ?? defaultColumnId);
                WriteComputedOrFormulaCell(paramSheet, paramSheetName, pRow, 5, q, field, suffix, engine, compiler, RecordCachedValue, data, suppressSuffixInFormat: true);
            }
        }

        // 6. PASS 3: Ghi dữ liệu & công thức sống + trình bày đẹp cho từng khối dự án trên Sheet 1
        var yellowStripColor = XLColor.FromHtml("#FEF08A");
        var preStartGray = XLColor.FromHtml("#CBD5E1");

        foreach (var block in projectBlocks)
        {
            var p = block.Project;
            var targetText = visibleInfo.Contains("targetCode") && !string.IsNullOrWhiteSpace(p.TargetCode)
                ? $"{p.TargetName}\n{p.TargetCode}"
                : p.TargetName;
            var descText = RichTextToPlainText(p.DescriptionJson);

            // Tính chiều cao hàng ĐỘNG cho khối dự án theo số dòng chữ thực tế (chống cắt chữ trên dự án 1 hàng!)
            var blockRowCount = block.EndRow - block.StartRow + 1;
            var maxBlockLines = 1;
            maxBlockLines = Math.Max(maxBlockLines, EstimateWrappedLines(p.Name, ws.Column(nameCol).Width, bold: true));
            if (targetCol > 0) maxBlockLines = Math.Max(maxBlockLines, EstimateWrappedLines(targetText, ws.Column(targetCol).Width, bold: false));
            if (descCol > 0) maxBlockLines = Math.Max(maxBlockLines, EstimateWrappedLines(descText, ws.Column(descCol).Width, bold: false));
            if (ownerCol > 0) maxBlockLines = Math.Max(maxBlockLines, EstimateWrappedLines(p.Owner, ws.Column(ownerCol).Width, bold: false));
            var requiredBlockHeight = Math.Max(blockRowCount * 22.0, maxBlockLines * 15.5 + 12.0);
            var baseRowHeight = Math.Ceiling(requiredBlockHeight / blockRowCount);

            for (var r = block.StartRow; r <= block.EndRow; r++)
            {
                var h = baseRowHeight;
                var mItem = block.MonthlyRows.FirstOrDefault(x => x.Row == r).Item;
                if (mItem != null)
                {
                    var mDispLabel = FieldLabel(mItem.Field, mItem.Label, inline: true);
                    var mDispSuffix = FieldSuffix(mItem.Field, mItem.Suffix);
                    var mLabel = string.IsNullOrWhiteSpace(mDispSuffix) ? mDispLabel : $"{mDispLabel} ({mDispSuffix})";
                    var mLines = EstimateWrappedLines(mLabel, ws.Column(metricLabelCol).Width, bold: !string.IsNullOrEmpty(mItem.SummaryMetricId));
                    h = Math.Max(h, mLines * 15.0 + 8.0);
                }
                ws.Row(r).Height = h;
            }

            // Các cột thông tin định danh (merge dọc trong khối từng dự án — sạch sẽ, không lặp chữ)
            ws.Cell(block.StartRow, nameCol).Value = p.Name;
            ws.Cell(block.StartRow, nameCol).Style.Font.Bold = true;
            ws.Cell(block.StartRow, nameCol).Style.Font.FontColor = XLColor.FromHtml("#0F172A");
            ws.Cell(block.StartRow, nameCol).Style.Alignment.WrapText = true;
            ws.Cell(block.StartRow, nameCol).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;

            if (targetCol > 0)
            {
                ws.Cell(block.StartRow, targetCol).Value = targetText;
                ws.Cell(block.StartRow, targetCol).Style.Alignment.WrapText = true;
                ws.Cell(block.StartRow, targetCol).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                ws.Cell(block.StartRow, targetCol).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            }
            if (descCol > 0)
            {
                ws.Cell(block.StartRow, descCol).Value = descText;
                ws.Cell(block.StartRow, descCol).Style.Alignment.WrapText = true;
                ws.Cell(block.StartRow, descCol).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            }
            if (ownerCol > 0)
            {
                ws.Cell(block.StartRow, ownerCol).Value = p.Owner;
                ws.Cell(block.StartRow, ownerCol).Style.Alignment.WrapText = true;
                ws.Cell(block.StartRow, ownerCol).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                ws.Cell(block.StartRow, ownerCol).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            }
            if (startMonthCol > 0)
            {
                ws.Cell(block.StartRow, startMonthCol).Value = ui.FormatMonth(p.StartMonth);
                ws.Cell(block.StartRow, startMonthCol).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                ws.Cell(block.StartRow, startMonthCol).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            }

            // Merge dọc các cột thông tin định danh trong nội bộ khối dự án
            if (block.EndRow > block.StartRow)
            {
                foreach (var c in projectMergedInfoCols)
                {
                    ws.Range(block.StartRow, c, block.EndRow, c).Merge();
                    ws.Cell(block.StartRow, c).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
                }
            }

            // Cột Bộ phận: căn giữa đẹp tuyệt đối VÀ giữ AutoFilter + SUBTOTAL chính xác 100%!
            // - Khi PrimaryMetricRow == StartRow: MERGE DỌC THẬT (vì ô đầu merge CHÍNH LÀ hàng Hiệu quả!).
            // - Khi PrimaryMetricRow ở hàng giữa / cuối: "Giả Merge" không viền ngang + chỉnh VerticalAlign về đúng tâm khối.
            var deptMerged = false;
            if (deptCol > 0)
            {
                var deptFill = XLColor.FromHtml(GetDepartmentColor(p.Department?.Label));
                var deptRange = ws.Range(block.StartRow, deptCol, block.EndRow, deptCol);
                deptRange.Style.Fill.BackgroundColor = deptFill;

                var blockRows = block.EndRow - block.StartRow + 1;
                if (blockRows > 1 && block.PrimaryMetricRow == block.StartRow)
                {
                    deptRange.Merge();
                    deptMerged = true;
                }

                var labelCell = ws.Cell(deptMerged ? block.StartRow : block.PrimaryMetricRow, deptCol);
                labelCell.Value = CatalogLabel(p.Department);
                labelCell.Style.Font.Bold = true;
                labelCell.Style.Font.FontColor = XLColor.FromHtml("#0F172A");
                labelCell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                labelCell.Style.Alignment.Vertical = !deptMerged && blockRows == 2 && block.PrimaryMetricRow == block.EndRow
                    ? XLAlignmentVerticalValues.Top
                    : XLAlignmentVerticalValues.Center;
                labelCell.Style.Alignment.WrapText = true;
            }

            // Cụm cột Chỉ tiêu dự án: bố cục 3 tầng Tiền tố (trên) – Giá trị/Công thức (giữa) – Hậu tố vàng (dưới)!
            foreach (var colLayout in block.ProjectColLayouts)
            {
                var c = colLayout.Col;
                if (colLayout.PrefixRow is int pr && !string.IsNullOrWhiteSpace(colLayout.Prefix))
                {
                    var pCell = ws.Cell(pr, c);
                    pCell.Value = colLayout.Prefix;
                    pCell.Style.Font.FontSize = 8.5;
                    pCell.Style.Font.FontColor = XLColor.FromHtml("#475569");
                    pCell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                    pCell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
                    pCell.Style.Alignment.WrapText = true;
                }

                if (colLayout.ValueEndRow > colLayout.ValueStartRow)
                    ws.Range(colLayout.ValueStartRow, c, colLayout.ValueEndRow, c).Merge();

                var vCell = ws.Cell(colLayout.ValueStartRow, c);
                vCell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;

                if (colLayout.Fields.Count == 1)
                {
                    var pf = colLayout.Fields[0];
                    var q = new CalculationQuery(p.Id, pf.Field.Id, year, 12, defaultColumnId);
                    var separateSuffix = colLayout.SuffixRow != null;
                    WriteComputedOrFormulaCell(
                        ws, mainSheetName, colLayout.ValueStartRow, c, q, pf.Field, colLayout.Suffix,
                        engine, compiler, RecordCachedValue, data,
                        suppressSuffixInFormat: separateSuffix,
                        centerAlign: separateSuffix,
                        ui: ui);
                }
                else if (colLayout.Fields.Count > 1)
                {
                    var lines = colLayout.Fields.Select(pf =>
                    {
                        var res = engine.Calculate(new(p.Id, pf.Field.Id, year, 12, defaultColumnId));
                        return $"{FieldLabel(pf.Field, pf.Label, inline: true)}: {FormatScalar(res, pf.Field, FieldSuffix(pf.Field, pf.Suffix), ui)}";
                    });
                    vCell.Value = string.Join("\n", lines);
                    vCell.Style.Alignment.WrapText = true;
                }

                if (colLayout.SuffixRow is int sr)
                {
                    var sCell = ws.Cell(sr, c);
                    if (!string.IsNullOrWhiteSpace(colLayout.Suffix))
                        sCell.Value = colLayout.Suffix;
                    sCell.Style.Font.FontSize = 8.5;
                    sCell.Style.Font.FontColor = XLColor.FromHtml("#1E293B");
                    sCell.Style.Fill.BackgroundColor = yellowStripColor;
                    sCell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                    sCell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
                    sCell.Style.Alignment.WrapText = true;
                }
            }

            // Vùng chỉ tiêu tháng (12 tháng + cột tổng hợp năm)
            foreach (var (r, item) in block.MonthlyRows)
            {
                if (item == null)
                {
                    // Hàng đệm trống: vẫn tô xám các tháng trước StartMonth để Gantt liền mạch
                    if (p.StartMonth > 1)
                    {
                        for (var m = 1; m < p.StartMonth; m++)
                            foreach (var mc in monthlyColumns)
                                ws.Cell(r, monthColMap[(m, mc.Id)]).Style.Fill.BackgroundColor = preStartGray;
                    }
                    continue;
                }

                var isPrimaryMetricRow = !string.IsNullOrEmpty(item.SummaryMetricId);
                var labelCell = ws.Cell(r, metricLabelCol);
                var mDispLabel = FieldLabel(item.Field, item.Label, inline: true);
                var mDispSuffix = FieldSuffix(item.Field, item.Suffix);
                labelCell.Value = string.IsNullOrWhiteSpace(mDispSuffix) ? mDispLabel : $"{mDispLabel} ({mDispSuffix})";
                labelCell.Style.Alignment.WrapText = true;
                labelCell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
                if (isPrimaryMetricRow)
                {
                    labelCell.Style.Font.Bold = true;
                    labelCell.Style.Font.FontColor = XLColor.FromHtml("#0F3D44");
                    labelCell.Style.Fill.BackgroundColor = XLColor.FromHtml("#F0FDFA");
                }

                // Trên vùng 12 tháng, chỉ giữ ký hiệu siêu ngắn ($ / %) trong NumberFormat để không bao giờ bị tràn ###
                var compactMonthSuffix = CompactMonthlySuffix(item.Suffix);

                for (var month = 1; month <= 12; month++)
                {
                    foreach (var mc in monthlyColumns)
                    {
                        var mCol = monthColMap[(month, mc.Id)];
                        var cell = ws.Cell(r, mCol);

                        if (item.AllowedColumnIds.Contains(mc.Id))
                        {
                            var q = new CalculationQuery(p.Id, item.Field.Id, year, month, mc.Id);
                            WriteComputedOrFormulaCell(
                                ws, mainSheetName, r, mCol, q, item.Field, compactMonthSuffix,
                                engine, compiler, RecordCachedValue, data, suppressSuffixInFormat: false, ui: ui);
                        }

                        // Tô xám dịu các tháng trước StartMonth khi ô trống (giống biểu đồ Gantt trên ảnh mẫu!)
                        if (month < p.StartMonth && cell.IsEmpty() && !cell.HasFormula)
                        {
                            cell.Style.Fill.BackgroundColor = preStartGray;
                        }
                        else if (isPrimaryMetricRow)
                        {
                            cell.Style.Fill.BackgroundColor = DataTintForColumn(mc);
                            cell.Style.Font.Bold = true;
                        }
                    }
                }

                foreach (var (sc, cols) in summaryColSubColumns)
                {
                    foreach (var mc in cols)
                    {
                        var sCol = summaryColMap[(sc.Id, mc.Id)];
                        var cell = ws.Cell(r, sCol);
                        if (isPrimaryMetricRow)
                        {
                            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#E6F4F1");
                            cell.Style.Font.Bold = true;
                        }
                        if ((!sc.SingleColumn && !item.AllowedColumnIds.Contains(mc.Id)) || string.IsNullOrEmpty(item.SummaryMetricId)) continue;
                        var def = SummaryFormula.ResolveColumnFormula(
                            config.SummaryFormulas, sc.Id, item.SummaryMetricId, mc.Id, p.Id);
                        if (def == null) continue;

                        var q = new CalculationQuery(p.Id, item.SummaryMetricId, year, 12, mc.Id, "summaryColumn", sc.Id);
                        var res = engine.Calculate(q);
                        var scOnError = def.Formula.ValueKind == JsonValueKind.Object && def.Formula.TryGetProperty("onError", out var scOe) && scOe.ValueKind == JsonValueKind.String ? scOe.GetString() : null;
                        var scBlankEmpty = def.Formula.ValueKind == JsonValueKind.Object && def.Formula.TryGetProperty("blankWhenInputsEmpty", out var scBe) && scBe.ValueKind == JsonValueKind.True;
                        var formula = (!scBlankEmpty || res.Value.Value != null) && def.Formula.ValueKind == JsonValueKind.Object && def.Formula.TryGetProperty("ast", out var ast)
                            ? compiler.TryCompile(q with { Month = sc.Months.DefaultIfEmpty(12).Max() }, ast, mainSheetName, onError: scOnError)
                            : null;
                        WriteFormulaOrFallback(cell, mainSheetName, r, sCol, formula, res, item.Field, compactMonthSuffix, RecordCachedValue, ui: ui);
                    }
                }
            }

            // Viền sạch theo từng khối dự án
            var blockRange = ws.Range(block.StartRow, 1, block.EndRow, lastCol);
            blockRange.Style.Border.InsideBorder = XLBorderStyleValues.Thin;
            blockRange.Style.Border.InsideBorderColor = XLColor.FromHtml("#E2E8F0");
            blockRange.Style.Border.TopBorder = XLBorderStyleValues.Thin;
            blockRange.Style.Border.TopBorderColor = XLColor.FromHtml("#94A3B8");
            blockRange.Style.Border.BottomBorder = XLBorderStyleValues.Medium;
            blockRange.Style.Border.BottomBorderColor = XLColor.FromHtml("#64748B");
            blockRange.Style.Border.LeftBorder = XLBorderStyleValues.Thin;
            blockRange.Style.Border.RightBorder = XLBorderStyleValues.Thin;
            blockRange.Style.Border.LeftBorderColor = XLColor.FromHtml("#CBD5E1");
            blockRange.Style.Border.RightBorderColor = XLColor.FromHtml("#CBD5E1");

            // Xóa viền ngang bên trong cột Bộ phận khi dùng "Giả Merge"
            if (deptCol > 0 && !deptMerged && block.EndRow > block.StartRow)
            {
                for (var r = block.StartRow; r < block.EndRow; r++)
                {
                    ws.Cell(r, deptCol).Style.Border.BottomBorder = XLBorderStyleValues.None;
                    ws.Cell(r + 1, deptCol).Style.Border.TopBorder = XLBorderStyleValues.None;
                }
            }
            // Làm dịu viền ngang nội bộ trong cụm Chỉ tiêu dự án (bỏ viền giữa Tiền tố–Giá trị, viền nhạt giữa Giá trị–Hậu tố vàng)
            if (orderedProjectCols.Count > 0 && block.EndRow > block.StartRow)
            {
                foreach (var colLayout in block.ProjectColLayouts)
                {
                    if (colLayout.PrefixRow is int pr && colLayout.ValueStartRow == pr + 1)
                    {
                        ws.Cell(pr, colLayout.Col).Style.Border.BottomBorder = XLBorderStyleValues.None;
                        ws.Cell(colLayout.ValueStartRow, colLayout.Col).Style.Border.TopBorder = XLBorderStyleValues.None;
                    }
                    if (colLayout.SuffixRow is int sr && sr > block.StartRow)
                    {
                        ws.Cell(sr - 1, colLayout.Col).Style.Border.BottomBorder = XLBorderStyleValues.Dotted;
                        ws.Cell(sr - 1, colLayout.Col).Style.Border.BottomBorderColor = XLColor.FromHtml("#CBD5E1");
                        ws.Cell(sr, colLayout.Col).Style.Border.TopBorder = XLBorderStyleValues.Dotted;
                        ws.Cell(sr, colLayout.Col).Style.Border.TopBorderColor = XLColor.FromHtml("#CBD5E1");
                    }
                }
            }
        }

        // 6B. Merge dọc xuyên nhiều dự án cho 3 cột phân cấp lớn (Khối / Định hướng / Hạng mục) + nền vàng kem dịu!
        ApplyHierarchyColumnMerges(ws, projectBlocks, categoryCol, p => (p.CategoryId ?? p.Category?.Label ?? "", CatalogLabel(p.Category)), bold: true);
        ApplyHierarchyColumnMerges(ws, projectBlocks, strategicCol, p => ($"{p.CategoryId}|{p.StrategicMeasureId ?? p.StrategicMeasure?.Label}", CatalogLabel(p.StrategicMeasure)), bold: true);
        ApplyHierarchyColumnMerges(ws, projectBlocks, itemCol, p => ($"{p.CategoryId}|{p.StrategicMeasureId}|{p.ImprovementItemId ?? p.ImprovementItem?.Label}", CatalogLabel(p.ImprovementItem)), bold: false);

        // 7. Ghi chân bảng tổng hợp (Công thức sống SUBTOTAL / Lũy kế / Chênh lệch)
        foreach (var fr in footerRows)
        {
            var r = fr.Row;
            ws.Row(r).Height = text.LanguageMode == "vi-ja" ? 28 : 23;
            var labelStartCol = Math.Max(1, metricLabelCol - 2);
            if (metricLabelCol - labelStartCol >= 1)
                ws.Range(r, labelStartCol, r, metricLabelCol - 1).Merge();
            ws.Cell(r, labelStartCol).Value = SummaryRowLabel(fr.SummaryRow, inline: true);
            ws.Cell(r, labelStartCol).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(r, labelStartCol).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;

            var mLabel = MetricLabel(fr.Metric, inline: true);
            var mSuf = MetricSuffix(fr.Metric);
            ws.Cell(r, metricLabelCol).Value = string.IsNullOrWhiteSpace(mSuf) ? mLabel : $"{mLabel} ({mSuf})";
            ws.Cell(r, metricLabelCol).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;

            var pseudoField = new FieldDefinition
            {
                SemanticType = fr.Metric.SemanticType,
                DisplayMode = fr.Metric.DisplayMode,
                DisplayPrecision = fr.Metric.DisplayPrecision,
                Prefix = fr.Metric.Prefix,
                Suffix = fr.Metric.Suffix
            };
            var compactFooterSuffix = CompactMonthlySuffix(fr.Metric.Suffix);
            var rowDefs = config.SummaryFormulas
                .Where(f => f.TargetKind == "row" && f.SummaryId == fr.SummaryRow.Id && f.MetricId == fr.Metric.Id)
                .ToList();

            if (fr.SummaryRow.ShowInMonthlyColumns)
            {
                for (var month = 1; month <= 12; month++)
                {
                    foreach (var mc in monthlyColumns)
                    {
                        var def = rowDefs.Find(d => d.ColumnId == mc.Id);
                        if (def == null) continue;
                        var mCol = monthColMap[(month, mc.Id)];
                        var q = new CalculationQuery(repProjectId, fr.Metric.Id, year, month, mc.Id, "summaryRow", fr.SummaryRow.Id);
                        var res = engine.Calculate(q);
                        var srOnError = def.Formula.ValueKind == JsonValueKind.Object && def.Formula.TryGetProperty("onError", out var srOe) && srOe.ValueKind == JsonValueKind.String ? srOe.GetString() : null;
                        var srBlankEmpty = def.Formula.ValueKind == JsonValueKind.Object && def.Formula.TryGetProperty("blankWhenInputsEmpty", out var srBe) && srBe.ValueKind == JsonValueKind.True;
                        var formula = (!srBlankEmpty || res.Value.Value != null) && def.Formula.ValueKind == JsonValueKind.Object && def.Formula.TryGetProperty("ast", out var ast)
                            ? compiler.TryCompile(q, ast, mainSheetName, onError: srOnError)
                            : null;
                        WriteFormulaOrFallback(ws.Cell(r, mCol), mainSheetName, r, mCol, formula, res, pseudoField, compactFooterSuffix, RecordCachedValue, highlightNegativeRed: IsVarianceRow(fr.SummaryRow));
                    }
                }
            }

            foreach (var (sc, cols) in summaryColSubColumns)
            {
                if (!fr.SummaryRow.SummaryColumnIds.Contains(sc.Id)) continue;
                foreach (var mc in cols)
                {
                    var def = rowDefs.Find(d => d.ColumnId == mc.Id);
                    if (def == null) continue;
                    var sCol = summaryColMap[(sc.Id, mc.Id)];
                    var q = new CalculationQuery(repProjectId, fr.Metric.Id, year, 12, mc.Id, "summaryIntersection", fr.SummaryRow.Id, sc.Id);
                    var res = engine.Calculate(q);
                    var siOnError = def.Formula.ValueKind == JsonValueKind.Object && def.Formula.TryGetProperty("onError", out var siOe) && siOe.ValueKind == JsonValueKind.String ? siOe.GetString() : null;
                    var siBlankEmpty = def.Formula.ValueKind == JsonValueKind.Object && def.Formula.TryGetProperty("blankWhenInputsEmpty", out var siBe) && siBe.ValueKind == JsonValueKind.True;
                    var formula = (!siBlankEmpty || res.Value.Value != null) && def.Formula.ValueKind == JsonValueKind.Object && def.Formula.TryGetProperty("ast", out var ast)
                        ? compiler.TryCompile(q, ast, mainSheetName, onError: siOnError)
                        : null;
                    WriteFormulaOrFallback(ws.Cell(r, sCol), mainSheetName, r, sCol, formula, res, pseudoField, compactFooterSuffix, RecordCachedValue, highlightNegativeRed: IsVarianceRow(fr.SummaryRow));
                }
            }

            var fRange = ws.Range(r, 1, r, lastCol);
            fRange.Style.Font.Bold = true;
            fRange.Style.Font.FontColor = XLColor.FromHtml("#0F3D44");
            fRange.Style.Fill.BackgroundColor = IsVarianceRow(fr.SummaryRow)
                ? XLColor.FromHtml("#FEF3C7")
                : XLColor.FromHtml("#D8EAEB");
            fRange.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
            fRange.Style.Border.InsideBorder = XLBorderStyleValues.Thin;
            fRange.Style.Border.OutsideBorderColor = XLColor.FromHtml("#94A3B8");
            fRange.Style.Border.InsideBorderColor = XLColor.FromHtml("#CBD5E1");
        }

        // 8. Khối KPI tổng năm góc trên phải (Rows 2–4 trên đỉnh cột Tổng năm)
        if (summaryColSubColumns.Count > 0 && footerRows.Count > 0)
        {
            var primarySc = summaryColSubColumns[0];
            var primaryFooter = footerRows.FirstOrDefault(f => f.SummaryRow.SummaryColumnIds.Contains(primarySc.Summary.Id))
                ?? footerRows[0];
            var kpiStartCol = summaryColMap[(primarySc.Summary.Id, primarySc.Columns[0].Id)];
            var kpiEndCol = summaryColMap[(primarySc.Summary.Id, primarySc.Columns[^1].Id)];

            if (kpiEndCol > kpiStartCol) ws.Range(2, kpiStartCol, 2, kpiEndCol).Merge();
            var kpiMetricLabel = MetricLabel(primaryFooter.Metric, inline: true);
            var kpiScLabel = SummaryColLabel(primarySc.Summary, inline: true);
            ws.Cell(2, kpiStartCol).Value = text.LanguageMode == "ja"
                ? $"{kpiMetricLabel} {kpiScLabel}"
                : $"{kpiMetricLabel.ToUpperInvariant()} — {kpiScLabel.ToUpperInvariant()}";
            ws.Cell(2, kpiStartCol).Style.Font.Bold = true;
            ws.Cell(2, kpiStartCol).Style.Font.FontSize = 9.5;
            ws.Cell(2, kpiStartCol).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(2, kpiStartCol).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            ws.Range(2, kpiStartCol, 2, kpiEndCol).Style.Fill.BackgroundColor = XLColor.FromHtml("#0F3D44");
            ws.Range(2, kpiStartCol, 2, kpiEndCol).Style.Font.FontColor = XLColor.White;

            var pseudo = new FieldDefinition
            {
                SemanticType = primaryFooter.Metric.SemanticType,
                DisplayMode = primaryFooter.Metric.DisplayMode,
                DisplayPrecision = primaryFooter.Metric.DisplayPrecision,
                Suffix = primaryFooter.Metric.Suffix
            };
            var kpiSuffix = CompactMonthlySuffix(primaryFooter.Metric.Suffix);
            var kpiUnitText = MetricSuffix(primaryFooter.Metric);
            foreach (var mc in primarySc.Columns)
            {
                var c = summaryColMap[(primarySc.Summary.Id, mc.Id)];
                var colTitle = ColLabel(mc, inline: true);
                ws.Cell(3, c).Value = string.IsNullOrWhiteSpace(kpiUnitText)
                    ? colTitle
                    : $"{colTitle} ({kpiUnitText})";
                ws.Cell(3, c).Style.Font.Bold = true;
                ws.Cell(3, c).Style.Font.FontSize = 9;
                ws.Cell(3, c).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                ws.Cell(3, c).Style.Fill.BackgroundColor = XLColor.FromHtml("#D8EAEB");

                var kpiCell = ws.Cell(4, c);
                var targetKey = ExcelCellRegistry.SummaryIntersectionKey(primaryFooter.SummaryRow.Id, primarySc.Summary.Id, primaryFooter.Metric.Id, mc.Id);
                if (registry.TryGet(targetKey, out var targetRef))
                {
                    kpiCell.FormulaA1 = targetRef.LocalAddress;
                    var res = engine.Calculate(new(repProjectId, primaryFooter.Metric.Id, year, 12, mc.Id, "summaryIntersection", primaryFooter.SummaryRow.Id, primarySc.Summary.Id));
                    ApplyNumberFormat(kpiCell, pseudo, kpiSuffix);
                    if (res.Value.Kind == "scalar") RecordCachedValue(mainSheetName, 4, c, res.Value.Value);
                }
                else
                {
                    var monthRefs = Enumerable.Range(1, 12)
                        .Select(m => registry.TryGet(ExcelCellRegistry.SummaryRowKey(primaryFooter.SummaryRow.Id, primaryFooter.Metric.Id, m, mc.Id), out var mr) ? mr.LocalAddress : null)
                        .Where(a => a != null)
                        .ToList();
                    if (monthRefs.Count > 0)
                    {
                        kpiCell.FormulaA1 = $"SUM({string.Join(",", monthRefs)})";
                        var sum = Enumerable.Range(1, 12)
                            .Select(m => engine.Calculate(new(repProjectId, primaryFooter.Metric.Id, year, m, mc.Id, "summaryRow", primaryFooter.SummaryRow.Id)).Value.Value)
                            .OfType<double>().Sum();
                        ApplyNumberFormat(kpiCell, pseudo, kpiSuffix);
                        RecordCachedValue(mainSheetName, 4, c, sum);
                    }
                }
                kpiCell.Style.Font.Bold = true;
                kpiCell.Style.Font.FontSize = 11;
                kpiCell.Style.Font.FontColor = XLColor.FromHtml("#0F3D44");
                kpiCell.Style.Fill.BackgroundColor = XLColor.FromHtml("#ECFDF5");
            }

            var kpiRange = ws.Range(2, kpiStartCol, 4, kpiEndCol);
            kpiRange.Style.Border.OutsideBorder = XLBorderStyleValues.Medium;
            kpiRange.Style.Border.InsideBorder = XLBorderStyleValues.Thin;
            kpiRange.Style.Border.OutsideBorderColor = XLColor.FromHtml("#0F3D44");
            kpiRange.Style.Border.InsideBorderColor = XLColor.FromHtml("#94A3B8");
        }

        // Hoàn thiện viền Header, Outline Group [-], AutoFilter, Freeze Panes & Page Setup in ấn
        headerRange.Style.Border.OutsideBorder = XLBorderStyleValues.Medium;
        headerRange.Style.Border.InsideBorder = XLBorderStyleValues.Thin;
        headerRange.Style.Border.OutsideBorderColor = XLColor.FromHtml("#64748B");
        headerRange.Style.Border.InsideBorderColor = XLColor.FromHtml("#94A3B8");

        if (orderedProjectCols.Count > 0 && projectColEnd >= projectColStart)
        {
            ws.Columns(projectColStart, projectColEnd).Group();
            ws.Outline.SummaryHLocation = XLOutlineSummaryHLocation.Right;
        }

        if (exportedProjects.Count > 0)
            ws.Range(headerRow2, 1, lastProjectRow, lastCol).SetAutoFilter();

        var freezeCol = Math.Min(nameCol, lastCol);
        ws.SheetView.Freeze(headerRow2, freezeCol);

        ws.PageSetup.PageOrientation = XLPageOrientation.Landscape;
        ws.PageSetup.PaperSize = XLPaperSize.A4Paper;
        ws.PageSetup.FitToPages(1, 0);
        ws.PageSetup.SetRowsToRepeatAtTop(headerRow1, headerRow2);

        // 9. Sheet 2: Biểu đồ & Đối chiếu + % Đạt kế hoạch + Native Combo Chart
        if (options.IncludeCharts && footerRows.Count > 0 && monthlyColumns.Count > 0)
        {
            BuildChartSheet(
                workbook, chartSheetName, mainSheetName, year,
                config, exportedProjects, monthlyColumns, footerRows, registry, engine, repProjectId,
                RecordCachedValue, charts, ui, text);
        }

        // 10. Sheet Danh mục tài liệu & các Sheet tài liệu phụ + Hyperlink từ Sheet 1
        if (hasDocColumn && openDocumentStream != null)
        {
            var docInfoByProject = ExcelSupportingDocumentsBuilder.Build(
                workbook, mainSheetName, projectFirstRowMap, config,
                exportedProjects, relevantDocuments, openDocumentStream,
                includeZipLinks: isZip, zipEntries, ui, text);

            foreach (var block in projectBlocks)
            {
                if (!docInfoByProject.TryGetValue(block.Project.Id, out var info)) continue;
                var cell = ws.Cell(block.StartRow, docCol);
                cell.Value = $"{info.Count}{ui.DocFileCountUnit}";
                cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
                cell.Style.Font.Bold = true;
                cell.Style.Font.FontColor = XLColor.FromHtml("#0B6E75");
                cell.Style.Font.Underline = XLFontUnderlineValues.Single;
                if (info.PrimarySheetName != null)
                    cell.SetHyperlink(new XLHyperlink($"{ExcelCellRegistry.QuoteSheetName(info.PrimarySheetName)}!A1"));
                else if (isZip && info.FirstZipPath != null)
                    cell.SetHyperlink(new XLHyperlink(info.FirstZipPath));
            }
        }

        byte[] rawXlsx;
        using (var ms = new MemoryStream())
        {
            workbook.SaveAs(ms);
            rawXlsx = ms.ToArray();
        }
        var finalXlsx = ExcelChartPostProcessor.Apply(rawXlsx, cachedValues, charts);
        var excelFileName = $"{ui.FileNameStem}.xlsx";

        if (isZip && openDocumentStream != null)
        {
            var zipBytes = ExcelSupportingDocumentsBuilder.PackageZip(excelFileName, finalXlsx, zipEntries, openDocumentStream);
            return new(zipBytes, ZipContentType, $"{ui.ZipFileNameStem}.zip");
        }

        return new(finalXlsx, ProjectDocumentStorage.ExcelType, excelFileName);
    }

    private static void ApplyHierarchyColumnMerges(
        IXLWorksheet ws,
        List<ProjectBlockLayout> blocks,
        int col,
        Func<Project, (string Key, string Label)> selector,
        bool bold)
    {
        if (col <= 0 || blocks.Count == 0) return;
        var creamFill = XLColor.FromHtml("#FEFCE8");
        var separatorColor = XLColor.FromHtml("#64748B");

        var idx = 0;
        while (idx < blocks.Count)
        {
            var (key, label) = selector(blocks[idx].Project);
            var hasLabel = !string.IsNullOrWhiteSpace(label);
            var startRow = blocks[idx].StartRow;
            var endRow = blocks[idx].EndRow;
            var next = idx + 1;
            // Chỉ gộp xuyên nhiều dự án khi có nhãn thực sự (không gộp các ô phân loại trống)
            while (hasLabel && next < blocks.Count && selector(blocks[next].Project).Key == key)
            {
                endRow = blocks[next].EndRow;
                next++;
            }

            if (endRow > startRow) ws.Range(startRow, col, endRow, col).Merge();
            var range = ws.Range(startRow, col, endRow, col);
            range.Style.Fill.BackgroundColor = creamFill;
            range.Style.Border.LeftBorder = XLBorderStyleValues.Thin;
            range.Style.Border.RightBorder = XLBorderStyleValues.Thin;
            range.Style.Border.LeftBorderColor = XLColor.FromHtml("#94A3B8");
            range.Style.Border.RightBorderColor = XLColor.FromHtml("#94A3B8");
            // Giữ viền ngang Medium ở cả đỉnh & đáy để nhóm sau không bao giờ đè mất đường phân cách nhóm trước!
            range.Style.Border.TopBorder = XLBorderStyleValues.Medium;
            range.Style.Border.TopBorderColor = separatorColor;
            range.Style.Border.BottomBorder = XLBorderStyleValues.Medium;
            range.Style.Border.BottomBorderColor = separatorColor;

            var cell = ws.Cell(startRow, col);
            cell.Value = label;
            cell.Style.Font.Bold = bold;
            cell.Style.Font.FontColor = XLColor.FromHtml("#1E293B");
            cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            cell.Style.Alignment.WrapText = true;

            // Bảo đảm chiều cao đủ cho nhãn phân loại nhiều dòng không bị cắt
            if (hasLabel)
            {
                var neededH = EstimateWrappedLines(label, ws.Column(col).Width, bold) * 15.5 + 10.0;
                var currentH = Enumerable.Range(startRow, endRow - startRow + 1).Sum(r => ws.Row(r).Height);
                if (currentH < neededH)
                {
                    var addPerRow = Math.Ceiling((neededH - currentH) / (endRow - startRow + 1));
                    for (var r = startRow; r <= endRow; r++) ws.Row(r).Height += addPerRow;
                }
            }

            idx = next;
        }
    }

    private static double ComputeHeaderColWidth(string label, double minWidth, double maxWidth)
    {
        var longestWord = label.Split([' ', '\n', '/'], StringSplitOptions.RemoveEmptyEntries)
            .Select(w => w.Length).DefaultIfEmpty(6).Max();
        var ideal = Math.Max(longestWord + 5.5, Math.Min(label.Length * 0.65 + 5.5, maxWidth));
        return Math.Clamp(ideal, minWidth, maxWidth);
    }

    private static int EstimateWrappedLines(string? text, double colWidth, bool bold)
    {
        if (string.IsNullOrWhiteSpace(text)) return 1;
        var charsPerLine = Math.Max(4.0, (colWidth - 2.2) * (bold ? 0.84 : 0.94));
        var total = 0;
        foreach (var rawLine in text.Split('\n'))
        {
            var trimmed = rawLine.Trim();
            total += trimmed.Length == 0 ? 1 : (int)Math.Ceiling(trimmed.Length / charsPerLine);
        }
        return Math.Max(1, total);
    }

    private static (int? PrefixRow, int ValueStartRow, int ValueEndRow, int? SuffixRow) ComputeProjectFieldTiers(
        int startRow, int endRow, int rowCount, bool hasYellowStrip, bool hasPrefix)
    {
        if (rowCount <= 1) return (null, startRow, endRow, null);

        if (hasYellowStrip)
        {
            var suffixRow = endRow;
            if (hasPrefix && rowCount >= 3)
                return (startRow, startRow + 1, endRow - 1, suffixRow);
            return (null, startRow, endRow - 1, suffixRow);
        }

        if (hasPrefix && rowCount >= 2)
            return (startRow, startRow + 1, endRow, null);

        return (null, startRow, endRow, null);
    }

    private static void BuildChartSheet(
        XLWorkbook workbook,
        string chartSheetName,
        string mainSheetName,
        int year,
        ConfigurationDocument config,
        List<Project> projects,
        List<MonthlyColumn> monthlyColumns,
        List<FooterRowLayout> footerRows,
        ExcelCellRegistry registry,
        FieldFormulaEngine engine,
        string repProjectId,
        Action<string, int, int, object?> recordCached,
        List<ExcelComboChartSpec> charts,
        ExcelUiLabels ui,
        KkvTextResolver text)
    {
        var primaryTotal = footerRows.FirstOrDefault(f => f.SummaryRow.ShowInMonthlyColumns) ?? footerRows[0];
        var metric = primaryTotal.Metric;
        var primaryCum = footerRows.FirstOrDefault(f =>
            f.Metric.Id == metric.Id && f.SummaryRow.Id != primaryTotal.SummaryRow.Id &&
            f.SummaryRow.ShowInMonthlyColumns &&
            !IsVarianceRow(f.SummaryRow));

        var planCol = monthlyColumns.FirstOrDefault(c => c.Role == "plan") ?? monthlyColumns[0];
        var actualCol = monthlyColumns.FirstOrDefault(c => c.Role == "actual")
            ?? (monthlyColumns.Count > 1 ? monthlyColumns[1] : monthlyColumns[0]);
        var hasTwoCols = planCol.Id != actualCol.Id;
        var planLabel = text.Resolve("MonthlyColumn", planCol.Id, "label", planCol.Label, bilingualInline: true);
        var actualLabel = text.Resolve("MonthlyColumn", actualCol.Id, "label", actualCol.Label, bilingualInline: true);
        var metricTitle = text.Resolve("SummaryMetric", metric.Id, "label", metric.Label, bilingualInline: true);
        var metricSuf = text.ResolveNullable("SummaryMetric", metric.Id, "suffix", metric.Suffix, bilingualInline: true);

        var cs = workbook.AddWorksheet(chartSheetName);
        cs.Style.Font.FontName = "Arial";
        cs.Style.Font.FontSize = 10;
        var quotedMain = ExcelCellRegistry.QuoteSheetName(mainSheetName);
        var quotedChart = ExcelCellRegistry.QuoteSheetName(chartSheetName);

        var pseudo = new FieldDefinition
        {
            SemanticType = metric.SemanticType,
            DisplayMode = metric.DisplayMode,
            DisplayPrecision = metric.DisplayPrecision,
            Suffix = metric.Suffix
        };
        var compactSuffix = CompactMonthlySuffix(metric.Suffix);

        cs.Range(1, 1, 1, 14).Merge();
        var unitSuffix = string.IsNullOrWhiteSpace(metricSuf) ? "" : $" ({metricSuf})";
        cs.Cell(1, 1).Value = $"{ui.ChartHeaderTitle} — {metricTitle}{unitSuffix}";
        cs.Cell(1, 1).Style.Font.Bold = true;
        cs.Cell(1, 1).Style.Font.FontSize = 13;
        cs.Cell(1, 1).Style.Font.FontColor = XLColor.FromHtml("#0F3D44");
        cs.Row(1).Height = 26;

        cs.Cell(2, 1).Value = ui.BackToSummary;
        cs.Cell(2, 1).SetHyperlink(new XLHyperlink($"{quotedMain}!A1"));
        cs.Cell(2, 1).Style.Font.FontColor = XLColor.FromHtml("#0B6E75");
        cs.Cell(2, 1).Style.Font.Underline = XLFontUnderlineValues.Single;

        // Bảng dọc nguồn biểu đồ (Rows 4..16, Cols A..E)
        cs.Cell(4, 1).Value = ui.ChartYearHeader;
        cs.Cell(4, 2).Value = $"{planLabel} {ui.MonthlySuffixParen}";
        if (hasTwoCols)
        {
            cs.Cell(4, 3).Value = $"{actualLabel} {ui.MonthlySuffixParen}";
            cs.Cell(4, 4).Value = $"{ui.CumulativePrefix}{planLabel}";
            cs.Cell(4, 5).Value = $"{ui.CumulativePrefix}{actualLabel}";
        }
        else
        {
            cs.Cell(4, 3).Value = $"{ui.CumulativePrefix}{planLabel}";
        }

        var vCols = hasTwoCols ? 5 : 3;
        var vHeader = cs.Range(4, 1, 4, vCols);
        vHeader.Style.Font.Bold = true;
        vHeader.Style.Fill.BackgroundColor = XLColor.FromHtml("#D8EAEB");
        vHeader.Style.Font.FontColor = XLColor.FromHtml("#153A40");
        vHeader.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        vHeader.Style.Alignment.WrapText = true;
        cs.Row(4).Height = 26;

        cs.Column(1).Width = 11;
        cs.Column(2).Width = 22;
        cs.Column(3).Width = 17;
        cs.Column(4).Width = 17;
        cs.Column(5).Width = 17;
        for (var c = 6; c <= 14; c++) cs.Column(c).Width = 13.5;

        double cumPlanVal = 0, cumActualVal = 0;
        var planMonthVals = new double[12];
        var actualMonthVals = new double[12];
        var planCumVals = new double[12];
        var actualCumVals = new double[12];

        for (var m = 1; m <= 12; m++)
        {
            var r = 4 + m; // Rows 5..16
            cs.Row(r).Height = 20;
            cs.Cell(r, 1).Value = ui.FormatMonth(m);
            cs.Cell(r, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            cs.Cell(r, 1).Style.Font.Bold = true;

            var pVal = EvalSummaryDouble(engine, repProjectId, metric.Id, year, m, planCol.Id, primaryTotal.SummaryRow.Id);
            planMonthVals[m - 1] = pVal;
            cumPlanVal += pVal;
            planCumVals[m - 1] = cumPlanVal;

            var pKey = ExcelCellRegistry.SummaryRowKey(primaryTotal.SummaryRow.Id, metric.Id, m, planCol.Id);
            if (registry.TryGet(pKey, out var pRef))
            {
                cs.Cell(r, 2).FormulaA1 = $"{quotedMain}!{pRef.LocalAddress}";
                recordCached(chartSheetName, r, 2, pVal);
            }
            else cs.Cell(r, 2).Value = pVal;
            ApplyNumberFormat(cs.Cell(r, 2), pseudo, compactSuffix);

            if (hasTwoCols)
            {
                var aVal = EvalSummaryDouble(engine, repProjectId, metric.Id, year, m, actualCol.Id, primaryTotal.SummaryRow.Id);
                actualMonthVals[m - 1] = aVal;
                cumActualVal += aVal;
                actualCumVals[m - 1] = cumActualVal;

                var aKey = ExcelCellRegistry.SummaryRowKey(primaryTotal.SummaryRow.Id, metric.Id, m, actualCol.Id);
                if (registry.TryGet(aKey, out var aRef))
                {
                    cs.Cell(r, 3).FormulaA1 = $"{quotedMain}!{aRef.LocalAddress}";
                    recordCached(chartSheetName, r, 3, aVal);
                }
                else cs.Cell(r, 3).Value = aVal;
                ApplyNumberFormat(cs.Cell(r, 3), pseudo, compactSuffix);

                var cumPlanKey = primaryCum != null ? ExcelCellRegistry.SummaryRowKey(primaryCum.SummaryRow.Id, metric.Id, m, planCol.Id) : "";
                if (primaryCum != null && registry.TryGet(cumPlanKey, out var cpRef))
                {
                    cs.Cell(r, 4).FormulaA1 = $"{quotedMain}!{cpRef.LocalAddress}";
                    cumPlanVal = EvalSummaryDouble(engine, repProjectId, metric.Id, year, m, planCol.Id, primaryCum.SummaryRow.Id);
                    planCumVals[m - 1] = cumPlanVal;
                }
                else
                {
                    cs.Cell(r, 4).FormulaA1 = m == 1 ? $"B{r}" : $"D{r - 1}+B{r}";
                }
                recordCached(chartSheetName, r, 4, cumPlanVal);
                ApplyNumberFormat(cs.Cell(r, 4), pseudo, compactSuffix);

                var cumActKey = primaryCum != null ? ExcelCellRegistry.SummaryRowKey(primaryCum.SummaryRow.Id, metric.Id, m, actualCol.Id) : "";
                if (primaryCum != null && registry.TryGet(cumActKey, out var caRef))
                {
                    cs.Cell(r, 5).FormulaA1 = $"{quotedMain}!{caRef.LocalAddress}";
                    cumActualVal = EvalSummaryDouble(engine, repProjectId, metric.Id, year, m, actualCol.Id, primaryCum.SummaryRow.Id);
                    actualCumVals[m - 1] = cumActualVal;
                }
                else
                {
                    cs.Cell(r, 5).FormulaA1 = m == 1 ? $"C{r}" : $"E{r - 1}+C{r}";
                }
                recordCached(chartSheetName, r, 5, cumActualVal);
                ApplyNumberFormat(cs.Cell(r, 5), pseudo, compactSuffix);
            }
            else
            {
                cs.Cell(r, 3).FormulaA1 = m == 1 ? $"B{r}" : $"C{r - 1}+B{r}";
                recordCached(chartSheetName, r, 3, cumPlanVal);
                ApplyNumberFormat(cs.Cell(r, 3), pseudo, compactSuffix);
            }
        }

        // Hàng Tổng năm cuối bảng dọc (Row 17)
        cs.Cell(17, 1).Value = ui.YearTotalLabel;
        cs.Cell(17, 2).FormulaA1 = "SUM(B5:B16)";
        recordCached(chartSheetName, 17, 2, planMonthVals.Sum());
        ApplyNumberFormat(cs.Cell(17, 2), pseudo, compactSuffix);
        if (hasTwoCols)
        {
            cs.Cell(17, 3).FormulaA1 = "SUM(C5:C16)";
            recordCached(chartSheetName, 17, 3, actualMonthVals.Sum());
            ApplyNumberFormat(cs.Cell(17, 3), pseudo, compactSuffix);
            cs.Cell(17, 4).FormulaA1 = "D16";
            recordCached(chartSheetName, 17, 4, cumPlanVal);
            ApplyNumberFormat(cs.Cell(17, 4), pseudo, compactSuffix);
            cs.Cell(17, 5).FormulaA1 = "E16";
            recordCached(chartSheetName, 17, 5, cumActualVal);
            ApplyNumberFormat(cs.Cell(17, 5), pseudo, compactSuffix);
        }
        else
        {
            cs.Cell(17, 3).FormulaA1 = "C16";
            recordCached(chartSheetName, 17, 3, cumPlanVal);
            ApplyNumberFormat(cs.Cell(17, 3), pseudo, compactSuffix);
        }
        var vTotal = cs.Range(17, 1, 17, vCols);
        vTotal.Style.Font.Bold = true;
        vTotal.Style.Fill.BackgroundColor = XLColor.FromHtml("#ECFDF5");

        var vTable = cs.Range(4, 1, 17, vCols);
        vTable.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
        vTable.Style.Border.InsideBorder = XLBorderStyleValues.Thin;
        vTable.Style.Border.OutsideBorderColor = XLColor.FromHtml("#94A3B8");
        vTable.Style.Border.InsideBorderColor = XLColor.FromHtml("#CBD5E1");

        // Bảng ngang đối chiếu Chênh lệch & % Đạt kế hoạch (Rows 20..29)
        cs.Range(20, 1, 20, 14).Merge();
        cs.Cell(20, 1).Value = $"{ui.VarianceTableTitle} ({metricTitle}{unitSuffix})";
        cs.Cell(20, 1).Style.Font.Bold = true;
        cs.Cell(20, 1).Style.Font.FontSize = 11;
        cs.Cell(20, 1).Style.Font.FontColor = XLColor.FromHtml("#0F3D44");

        cs.Cell(21, 1).Value = ui.CodeHeader;
        cs.Cell(21, 2).Value = ui.MetricHeader;
        for (var m = 1; m <= 12; m++) cs.Cell(21, 2 + m).Value = ui.FormatMonth(m);
        var hHeader = cs.Range(21, 1, 21, 14);
        hHeader.Style.Font.Bold = true;
        hHeader.Style.Fill.BackgroundColor = XLColor.FromHtml("#D8EAEB");
        hHeader.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        cs.Row(21).Height = 22;

        cs.Cell(22, 1).Value = "A"; cs.Cell(22, 2).Value = $"{planLabel} {ui.MonthlySuffixParen}";
        cs.Cell(23, 1).Value = "B"; cs.Cell(23, 2).Value = $"{ui.CumulativePrefix}{planLabel}";
        if (hasTwoCols)
        {
            cs.Cell(24, 1).Value = "C"; cs.Cell(24, 2).Value = $"{actualLabel} {ui.MonthlySuffixParen}";
            cs.Cell(25, 1).Value = "D"; cs.Cell(25, 2).Value = $"{ui.CumulativePrefix}{actualLabel}";
            cs.Cell(26, 1).Value = "C - A"; cs.Cell(26, 2).Value = ui.MonthlyDiffLabel;
            cs.Cell(27, 1).Value = "D - B"; cs.Cell(27, 2).Value = ui.CumulativeDiffLabel;
            cs.Cell(28, 1).Value = "C / A"; cs.Cell(28, 2).Value = ui.MonthlyAttainmentLabel;
            cs.Cell(29, 1).Value = "D / B"; cs.Cell(29, 2).Value = ui.CumulativeAttainmentLabel;
        }

        for (var m = 1; m <= 12; m++)
        {
            var c = 2 + m;
            var colLet = ExcelCellRegistry.ToColumnLetter(c);
            var prevLet = ExcelCellRegistry.ToColumnLetter(c - 1);
            var srcRow = 4 + m;

            cs.Cell(22, c).FormulaA1 = $"B{srcRow}";
            recordCached(chartSheetName, 22, c, planMonthVals[m - 1]);
            ApplyNumberFormat(cs.Cell(22, c), pseudo, compactSuffix);

            cs.Cell(23, c).FormulaA1 = m == 1 ? $"{colLet}22" : $"{prevLet}23+{colLet}22";
            recordCached(chartSheetName, 23, c, planCumVals[m - 1]);
            ApplyNumberFormat(cs.Cell(23, c), pseudo, compactSuffix);

            if (hasTwoCols)
            {
                cs.Cell(24, c).FormulaA1 = $"C{srcRow}";
                recordCached(chartSheetName, 24, c, actualMonthVals[m - 1]);
                ApplyNumberFormat(cs.Cell(24, c), pseudo, compactSuffix);

                cs.Cell(25, c).FormulaA1 = m == 1 ? $"{colLet}24" : $"{prevLet}25+{colLet}24";
                recordCached(chartSheetName, 25, c, actualCumVals[m - 1]);
                ApplyNumberFormat(cs.Cell(25, c), pseudo, compactSuffix);

                cs.Cell(26, c).FormulaA1 = $"{colLet}24-{colLet}22";
                recordCached(chartSheetName, 26, c, actualMonthVals[m - 1] - planMonthVals[m - 1]);
                ApplyNumberFormat(cs.Cell(26, c), pseudo, compactSuffix, highlightNegativeRed: true);

                cs.Cell(27, c).FormulaA1 = $"{colLet}25-{colLet}23";
                recordCached(chartSheetName, 27, c, actualCumVals[m - 1] - planCumVals[m - 1]);
                ApplyNumberFormat(cs.Cell(27, c), pseudo, compactSuffix, highlightNegativeRed: true);

                // % Đạt kế hoạch (tháng) & (lũy kế)
                var mRatio = Math.Abs(planMonthVals[m - 1]) > 1e-12 ? actualMonthVals[m - 1] / planMonthVals[m - 1] : 0d;
                cs.Cell(28, c).FormulaA1 = $"IFERROR({colLet}24/{colLet}22,0)";
                cs.Cell(28, c).Style.NumberFormat.Format = "0.0%";
                cs.Cell(28, c).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
                recordCached(chartSheetName, 28, c, mRatio);

                var cRatio = Math.Abs(planCumVals[m - 1]) > 1e-12 ? actualCumVals[m - 1] / planCumVals[m - 1] : 0d;
                cs.Cell(29, c).FormulaA1 = $"IFERROR({colLet}25/{colLet}23,0)";
                cs.Cell(29, c).Style.NumberFormat.Format = "0.0%";
                cs.Cell(29, c).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
                recordCached(chartSheetName, 29, c, cRatio);
            }
        }

        var hLastRow = hasTwoCols ? 29 : 23;
        for (var r = 22; r <= hLastRow; r++)
        {
            cs.Row(r).Height = 21;
            cs.Cell(r, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            cs.Cell(r, 1).Style.Font.Bold = true;
            cs.Cell(r, 2).Style.Font.Bold = true;
        }
        if (hasTwoCols)
        {
            cs.Range(26, 1, 27, 14).Style.Fill.BackgroundColor = XLColor.FromHtml("#FEF9C3");
            cs.Range(26, 1, 27, 14).Style.Font.Bold = true;
            cs.Range(28, 1, 29, 14).Style.Fill.BackgroundColor = XLColor.FromHtml("#E0F2FE");
            cs.Range(28, 1, 29, 14).Style.Font.Bold = true;
        }
        var hTable = cs.Range(21, 1, hLastRow, 14);
        hTable.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
        hTable.Style.Border.InsideBorder = XLBorderStyleValues.Thin;
        hTable.Style.Border.OutsideBorderColor = XLColor.FromHtml("#94A3B8");
        hTable.Style.Border.InsideBorderColor = XLColor.FromHtml("#CBD5E1");

        cs.PageSetup.PageOrientation = XLPageOrientation.Landscape;
        cs.PageSetup.PaperSize = XLPaperSize.A4Paper;
        cs.PageSetup.FitToPages(1, 0);

        // Native Excel Combo Chart
        var barSeries = new List<ExcelChartSeriesSpec>
        {
            new($"{quotedChart}!$B$4", $"{quotedChart}!$B$5:$B$16", "#2563EB")
        };
        var lineSeries = new List<ExcelChartSeriesSpec>();
        if (hasTwoCols)
        {
            barSeries.Add(new($"{quotedChart}!$C$4", $"{quotedChart}!$C$5:$C$16", "#F97316"));
            lineSeries.Add(new($"{quotedChart}!$D$4", $"{quotedChart}!$D$5:$D$16", "#0D9488"));
            lineSeries.Add(new($"{quotedChart}!$E$4", $"{quotedChart}!$E$5:$E$16", "#DC2626"));
        }
        else
        {
            lineSeries.Add(new($"{quotedChart}!$C$4", $"{quotedChart}!$C$5:$C$16", "#0D9488"));
        }

        var chartLang = text.LanguageMode == "ja" ? "ja-JP" : "vi-VN";
        charts.Add(new ExcelComboChartSpec(
            chartSheetName,
            $"{ui.ChartGraphicTitle} — {metricTitle}{unitSuffix}",
            $"{quotedChart}!$A$5:$A$16",
            barSeries,
            lineSeries,
            FromCol: 6, FromRow: 3, ToCol: 14, ToRow: 18,
            UseSecondaryAxis: true,
            EditingLanguage: chartLang));

        // 2. Xuất thêm toàn bộ các biểu đồ đã cấu hình trong màn Biểu đồ (/charts)
        AppendConfiguredCharts(
            cs, chartSheetName, quotedMain, quotedChart, year,
            config, projects, registry, engine, repProjectId,
            recordCached, charts, ui, text, startRow: hLastRow + 3);
    }

    private static void AppendConfiguredCharts(
        IXLWorksheet cs,
        string chartSheetName,
        string quotedMain,
        string quotedChart,
        int year,
        ConfigurationDocument config,
        List<Project> projects,
        ExcelCellRegistry registry,
        FieldFormulaEngine engine,
        string repProjectId,
        Action<string, int, int, object?> recordCached,
        List<ExcelComboChartSpec> charts,
        ExcelUiLabels ui,
        KkvTextResolver text,
        int startRow)
    {
        var configured = (config.ChartDefinitions ?? [])
            .Where(c => !string.Equals(c.DashboardScope, "project", StringComparison.OrdinalIgnoreCase) && c.Series.Count > 0)
            .OrderBy(c => c.SortOrder)
            .ToList();
        if (configured.Count == 0) return;

        var defaultPalette = new[] { "#135D66", "#EA580C", "#2563EB", "#0D9488", "#9333EA", "#CA8A04" };
        var cursorRow = startRow;

        foreach (var def in configured)
        {
            var isProjectAxis = string.Equals(def.CategoryAxis, "project", StringComparison.OrdinalIgnoreCase);
            var rawCategories = isProjectAxis
                ? projects.Select(p => (Key: p.Id, Label: p.Name, Month: 0, Project: (Project?)p)).ToList()
                : Enumerable.Range(1, 12).Select(m => (Key: $"m:{m}", Label: ui.FormatMonth(m), Month: m, Project: (Project?)null)).ToList();

            if (rawCategories.Count == 0) continue;

            // Tính sẵn giá trị & địa chỉ công thức sống cho từng chuỗi
            var seriesData = new List<(ChartSeries Series, string DisplayLabel, List<(double Value, string? FormulaA1)> Points)>();
            foreach (var s in def.Series)
            {
                var displayLabel = text.Resolve("ChartSeries", $"{def.Id}:{s.Id}", "label", s.Label, bilingualInline: true);
                var points = new List<(double Value, string? FormulaA1)>();
                foreach (var cat in rawCategories)
                {
                    var (val, formulaA1) = EvaluateChartPoint(
                        def, s, cat.Month, cat.Project, repProjectId, year,
                        quotedMain, registry, engine);
                    points.Add((val, formulaA1));
                }
                seriesData.Add((s, displayLabel, points));
            }

            // Sắp xếp và giới hạn TopN nếu là trục dự án hoặc biểu đồ tròn/vành khuyên
            var isPieOrDonut =
                string.Equals(def.Presentation, "pie", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(def.Presentation, "donut", StringComparison.OrdinalIgnoreCase);
            var order = Enumerable.Range(0, rawCategories.Count).ToList();
            if (seriesData.Count > 0)
            {
                var firstPoints = seriesData[0].Points;
                if (isPieOrDonut)
                {
                    var positiveOrder = order.Where(i => firstPoints[i].Value > 0).ToList();
                    if (positiveOrder.Count > 0) order = positiveOrder;
                    order = order.OrderByDescending(i => firstPoints[i].Value).ToList();
                    var pieLimit = def.TopN is > 0 ? def.TopN.Value : 8;
                    if (order.Count > pieLimit) order = order.Take(pieLimit).ToList();
                }
                else if (isProjectAxis)
                {
                    if (string.Equals(def.CategorySort, "valueDesc", StringComparison.OrdinalIgnoreCase))
                        order = order.OrderByDescending(i => firstPoints[i].Value).ToList();
                    else if (string.Equals(def.CategorySort, "valueAsc", StringComparison.OrdinalIgnoreCase))
                        order = order.OrderBy(i => firstPoints[i].Value).ToList();
                    if (def.TopN is > 0 && order.Count > def.TopN.Value)
                        order = order.Take(def.TopN.Value).ToList();
                }
            }

            var chartTitle = text.Resolve("ChartDefinition", def.Id, "label", def.Name, bilingualInline: true);
            var titleRow = cursorRow;
            var headerRow = titleRow + 1;
            var firstDataRow = headerRow + 1;
            var lastDataRow = firstDataRow + order.Count - 1;
            var tableCols = 1 + seriesData.Count;

            cs.Range(titleRow, 1, titleRow, Math.Max(14, tableCols)).Merge();
            cs.Cell(titleRow, 1).Value = chartTitle;
            cs.Cell(titleRow, 1).Style.Font.Bold = true;
            cs.Cell(titleRow, 1).Style.Font.FontSize = 11.5;
            cs.Cell(titleRow, 1).Style.Font.FontColor = XLColor.FromHtml("#0F3D44");
            cs.Row(titleRow).Height = 23;

            cs.Cell(headerRow, 1).Value = isProjectAxis
                ? text.Resolve("ProjectInformationField", "name", "label", "Tên dự án", bilingualInline: true)
                : ui.ChartYearHeader;
            for (var si = 0; si < seriesData.Count; si++)
            {
                cs.Cell(headerRow, 2 + si).Value = seriesData[si].DisplayLabel;
            }
            var hRange = cs.Range(headerRow, 1, headerRow, tableCols);
            hRange.Style.Font.Bold = true;
            hRange.Style.Fill.BackgroundColor = XLColor.FromHtml("#D8EAEB");
            hRange.Style.Font.FontColor = XLColor.FromHtml("#153A40");
            hRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            hRange.Style.Alignment.WrapText = true;
            cs.Row(headerRow).Height = 24;

            for (var rowIdx = 0; rowIdx < order.Count; rowIdx++)
            {
                var catIdx = order[rowIdx];
                var r = firstDataRow + rowIdx;
                cs.Row(r).Height = 20;
                cs.Cell(r, 1).Value = rawCategories[catIdx].Label;
                cs.Cell(r, 1).Style.Alignment.Horizontal = isProjectAxis
                    ? XLAlignmentHorizontalValues.Left
                    : XLAlignmentHorizontalValues.Center;

                for (var si = 0; si < seriesData.Count; si++)
                {
                    var c = 2 + si;
                    var (val, formulaA1) = seriesData[si].Points[catIdx];
                    if (!string.IsNullOrEmpty(formulaA1))
                    {
                        cs.Cell(r, c).FormulaA1 = formulaA1;
                        recordCached(chartSheetName, r, c, val);
                    }
                    else
                    {
                        cs.Cell(r, c).Value = val;
                    }
                    cs.Cell(r, c).Style.NumberFormat.Format = "#,##0.##";
                    cs.Cell(r, c).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
                }
            }

            var dataRange = cs.Range(headerRow, 1, lastDataRow, tableCols);
            dataRange.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
            dataRange.Style.Border.InsideBorder = XLBorderStyleValues.Thin;
            dataRange.Style.Border.OutsideBorderColor = XLColor.FromHtml("#94A3B8");
            dataRange.Style.Border.InsideBorderColor = XLColor.FromHtml("#CBD5E1");

            // Chuẩn bị đặc tả Native OpenXML Chart tương ứng
            var isPie = string.Equals(def.Presentation, "pie", StringComparison.OrdinalIgnoreCase);
            var isDonut = string.Equals(def.Presentation, "donut", StringComparison.OrdinalIgnoreCase);
            var isHorizontal = !isPie && !isDonut && (
                string.Equals(def.Orientation, "horizontal", StringComparison.OrdinalIgnoreCase) ||
                (string.Equals(def.Orientation, "auto", StringComparison.OrdinalIgnoreCase) && isProjectAxis && order.Count >= 12));
            var chartKind = isPie ? "pie" : isDonut ? "doughnut" : isHorizontal ? "horizontalBar" : "combo";
            var stacked = string.Equals(def.ColumnMode, "stacked", StringComparison.OrdinalIgnoreCase);

            var customBars = new List<ExcelChartSeriesSpec>();
            var customLines = new List<ExcelChartSeriesSpec>();
            for (var si = 0; si < seriesData.Count; si++)
            {
                var colLet = ExcelCellRegistry.ToColumnLetter(2 + si);
                var titleRef = $"{quotedChart}!${colLet}${headerRow}";
                var valuesRef = $"{quotedChart}!${colLet}${firstDataRow}:${colLet}${lastDataRow}";
                var color = string.IsNullOrWhiteSpace(seriesData[si].Series.Color)
                    ? defaultPalette[si % defaultPalette.Length]
                    : seriesData[si].Series.Color;
                var specItem = new ExcelChartSeriesSpec(titleRef, valuesRef, color);
                if (chartKind == "combo" &&
                    (string.Equals(seriesData[si].Series.Renderer, "line", StringComparison.OrdinalIgnoreCase) ||
                     string.Equals(seriesData[si].Series.Renderer, "area", StringComparison.OrdinalIgnoreCase)))
                {
                    customLines.Add(specItem);
                }
                else
                {
                    customBars.Add(specItem);
                }
            }

            var chartFromCol = Math.Max(6, tableCols + 1);
            var chartToCol = chartFromCol + 8;
            var chartFromRow = headerRow - 1;
            var chartToRow = Math.Max(chartFromRow + 14, lastDataRow + 1);

            var useSecondaryAxis =
                chartKind == "combo" &&
                customBars.Count > 0 &&
                customLines.Count > 0 &&
                def.Series.Any(s => string.Equals(s.ValueAxis, "right", StringComparison.OrdinalIgnoreCase));
            var chartLang = text.LanguageMode == "ja" ? "ja-JP" : "vi-VN";

            charts.Add(new ExcelComboChartSpec(
                chartSheetName,
                chartTitle,
                $"{quotedChart}!$A${firstDataRow}:$A${lastDataRow}",
                customBars,
                customLines,
                FromCol: chartFromCol,
                FromRow: chartFromRow,
                ToCol: chartToCol,
                ToRow: chartToRow,
                ChartKind: chartKind,
                Stacked: stacked,
                UseSecondaryAxis: useSecondaryAxis,
                EditingLanguage: chartLang));

            cursorRow = Math.Max(lastDataRow, chartToRow) + 3;
        }
    }

    private static (double Value, string? FormulaA1) EvaluateChartPoint(
        ChartDefinition def,
        ChartSeries series,
        int month,
        Project? project,
        string repProjectId,
        int year,
        string quotedMain,
        ExcelCellRegistry registry,
        FieldFormulaEngine engine)
    {
        if (string.Equals(series.SourceKind, "summaryRow", StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrEmpty(series.SummaryRowId)
            && !string.IsNullOrEmpty(series.MetricId)
            && month is >= 1 and <= 12)
        {
            var val = EvalSummaryDouble(engine, repProjectId, series.MetricId, year, month, series.ColumnId, series.SummaryRowId);
            var key = ExcelCellRegistry.SummaryRowKey(series.SummaryRowId, series.MetricId, month, series.ColumnId);
            var formula = registry.TryGet(key, out var cellRef) ? $"{quotedMain}!{cellRef.LocalAddress}" : null;
            return (val, formula);
        }

        if (project != null)
        {
            if (string.Equals(series.SourceKind, "summaryColumn", StringComparison.OrdinalIgnoreCase)
                && !string.IsNullOrEmpty(series.SummaryColumnId)
                && !string.IsNullOrEmpty(series.MetricId))
            {
                var res = engine.Calculate(new(project.Id, series.MetricId, year, 1, series.ColumnId, "summaryColumn", series.SummaryColumnId));
                var val = res.Value.Kind == "scalar" && res.Value.Value is double d && double.IsFinite(d) ? d : 0d;
                var key = ExcelCellRegistry.SummaryColumnKey(project.Id, series.SummaryColumnId, series.MetricId, series.ColumnId);
                var formula = registry.TryGet(key, out var cellRef) ? $"{quotedMain}!{cellRef.LocalAddress}" : null;
                return (val, formula);
            }

            if (string.Equals(series.SourceKind, "monthlyField", StringComparison.OrdinalIgnoreCase)
                && !string.IsNullOrEmpty(series.FieldId)
                && series.Month is >= 1 and <= 12)
            {
                var res = engine.Calculate(new(project.Id, series.FieldId, year, series.Month.Value, series.ColumnId));
                var val = res.Value.Kind == "scalar" && res.Value.Value is double d && double.IsFinite(d) ? d : 0d;
                var key = ExcelCellRegistry.MonthlyFieldKey(project.Id, series.FieldId, series.Month.Value, series.ColumnId);
                var formula = registry.TryGet(key, out var cellRef) ? $"{quotedMain}!{cellRef.LocalAddress}" : null;
                return (val, formula);
            }

            if (string.Equals(series.SourceKind, "projectField", StringComparison.OrdinalIgnoreCase)
                && !string.IsNullOrEmpty(series.FieldId))
            {
                var res = engine.Calculate(new(project.Id, series.FieldId, year, 12, series.ColumnId));
                var val = res.Value.Kind == "scalar" && res.Value.Value is double d && double.IsFinite(d) ? d : 0d;
                var key = ExcelCellRegistry.ProjectFieldKey(project.Id, series.FieldId);
                var formula = registry.TryGet(key, out var cellRef) ? $"{ExcelCellRegistry.QuoteSheetName(cellRef.SheetName)}!{cellRef.LocalAddress}" : null;
                return (val, formula);
            }
        }

        return (0d, null);
    }

    private static double EvalSummaryDouble(
        FieldFormulaEngine engine, string repProjectId, string metricId, int year, int month, string colId, string summaryRowId)
    {
        var res = engine.Calculate(new(repProjectId, metricId, year, month, colId, "summaryRow", summaryRowId));
        return res.Value.Kind == "scalar" && res.Value.Value is double d && double.IsFinite(d) ? d : 0d;
    }

    private static void WriteComputedOrFormulaCell(
        IXLWorksheet ws,
        string sheetName,
        int row,
        int col,
        CalculationQuery query,
        FieldDefinition field,
        string? suffix,
        FieldFormulaEngine engine,
        ExcelFormulaCompiler compiler,
        Action<string, int, int, object?> recordCached,
        ProjectDataDocument data,
        bool suppressSuffixInFormat,
        bool centerAlign = false,
        ExcelUiLabels? ui = null)
    {
        var cell = ws.Cell(row, col);
        var effectiveFormula = engine.EffectiveFormula(query);
        var formatSuffix = suppressSuffixInFormat ? null : suffix;
        if (effectiveFormula is { ValueKind: JsonValueKind.Object } fObj && fObj.TryGetProperty("ast", out var ast))
        {
            var res = engine.Calculate(query);
            var fOnError = fObj.TryGetProperty("onError", out var fOe) && fOe.ValueKind == JsonValueKind.String ? fOe.GetString() : null;
            var suppressBlankFormula =
                ((fObj.TryGetProperty("onlyFromStartMonth", out var osProp) && osProp.ValueKind == JsonValueKind.True) ||
                 (fObj.TryGetProperty("blankWhenInputsEmpty", out var beProp) && beProp.ValueKind == JsonValueKind.True)) &&
                res.Value.Kind == "scalar" && res.Value.Value == null;
            var compiled = suppressBlankFormula ? null : compiler.TryCompile(query, ast, sheetName, field.ErrorPolicy, onError: fOnError);
            WriteFormulaOrFallback(cell, sheetName, row, col, compiled, res, field, formatSuffix, recordCached, centerAlign: centerAlign, ui: ui);
            return;
        }

        JsonElement? stored = field.InputMode == "fixed" ? field.FixedValue : field.Scope switch
        {
            "project" => data.FieldValues.Find(x => x.ProjectId == query.ProjectId && x.FieldId == query.FieldId)?.Value,
            "calendar" => data.CalendarValues.Find(x => x.FieldId == query.FieldId && x.Year == query.Year && x.Month == query.Month)?.Value,
            _ => data.MonthlyValues.Find(x => x.ProjectId == query.ProjectId && x.FieldId == query.FieldId && x.Year == query.Year && x.Month == query.Month && x.ColumnId == query.ColumnId)?.Value,
        };
        var raw = AstEvaluator.Raw(stored);
        var effectiveSuffix = suppressSuffixInFormat ? null : (ExtractNumericRightNote(stored) ?? suffix);
        WriteLiteralScalar(cell, raw, field, effectiveSuffix, centerAlign: centerAlign, ui: ui);
    }

    private static void WriteFormulaOrFallback(
        IXLCell cell,
        string sheetName,
        int row,
        int col,
        string? compiledFormula,
        CalculationResult result,
        FieldDefinition field,
        string? suffix,
        Action<string, int, int, object?> recordCached,
        bool highlightNegativeRed = false,
        bool centerAlign = false,
        ExcelUiLabels? ui = null)
    {
        if (!string.IsNullOrWhiteSpace(compiledFormula))
        {
            cell.FormulaA1 = compiledFormula;
            var cachedDouble = result.State != "Error" && result.Value.Kind == "scalar" && result.Value.Value is double dv && double.IsFinite(dv)
                ? (double?)dv : null;
            ApplyNumberFormat(cell, field, suffix, highlightNegativeRed, isFormula: true, knownValue: cachedDouble, centerAlign: centerAlign);
            if (result.State != "Error" && result.Value.Kind == "scalar" && result.Value.Value != null)
                recordCached(sheetName, row, col, result.Value.Value);
            return;
        }

        WriteScalarResult(cell, result, field, suffix, highlightNegativeRed, centerAlign, ui);
    }

    private static void WriteScalarResult(IXLCell cell, CalculationResult result, FieldDefinition field, string? suffix, bool highlightNegativeRed = false, bool centerAlign = false, ExcelUiLabels? ui = null)
    {
        if (result.State == "Error")
        {
            cell.Value = "#ERR";
            cell.Style.Font.FontColor = XLColor.Red;
            return;
        }
        if (result.Value.Kind != "scalar" || result.Value.Value == null) return;
        WriteLiteralScalar(cell, result.Value.Value, field, suffix, highlightNegativeRed, centerAlign, ui);
    }

    private static void WriteLiteralScalar(IXLCell cell, object? raw, FieldDefinition field, string? suffix, bool highlightNegativeRed = false, bool centerAlign = false, ExcelUiLabels? ui = null)
    {
        if (raw == null) return;
        if (raw is double d && double.IsFinite(d))
        {
            cell.Value = d;
            ApplyNumberFormat(cell, field, suffix, highlightNegativeRed, isFormula: false, knownValue: d, centerAlign: centerAlign);
            return;
        }
        if (raw is bool b)
        {
            cell.Value = b ? (ui?.BoolTrue ?? "Có") : (ui?.BoolFalse ?? "Không");
            cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            return;
        }
        if (field.DisplayMode == "richText" && raw is JsonElement el)
        {
            cell.Value = RichTextToPlainText(el.GetRawText());
            cell.Style.Alignment.WrapText = true;
            return;
        }
        cell.Value = raw.ToString() ?? "";
        if (centerAlign) cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
    }

    private static string? CompactMonthlySuffix(string? suffix)
    {
        var clean = suffix?.Trim();
        if (string.IsNullOrWhiteSpace(clean)) return null;
        if (clean == "%") return "%";
        if (clean.Equals("USD", StringComparison.OrdinalIgnoreCase) || clean == "$") return "$";
        return null; // Đơn vị dài (pcs, kWh/ngày, giờ...) đã hiện ở cột Chỉ tiêu tháng để tránh tràn ###
    }

    private static void ApplyNumberFormat(
        IXLCell cell,
        FieldDefinition field,
        string? suffix,
        bool highlightNegativeRed = false,
        bool isFormula = true,
        double? knownValue = null,
        bool centerAlign = false)
    {
        // KHÔNG dùng "#,##0.##" vì Excel luôn in dấu chấm thập phân dư thừa ở cuối số nguyên (VD: "45.", "50,000.")!
        var maxPrecision = Math.Clamp(field.DisplayPrecision ?? 2, 0, 6);
        int decimals;
        if (!isFormula && knownValue is double v)
        {
            decimals = 0;
            for (var d = 0; d <= maxPrecision; d++)
            {
                if (Math.Abs(Math.Round(v, d) - v) < 1e-9) { decimals = d; break; }
                decimals = d;
            }
        }
        else
        {
            // Ô công thức dùng số chữ số thập phân cố định (mặc định tối đa 2 chữ số cho bảng gọn, hoặc theo cấu hình)
            decimals = field.DisplayPrecision.HasValue ? maxPrecision : 1;
        }

        var baseFmt = decimals == 0 ? "#,##0" : "#,##0." + new string('0', decimals);
        var cleanSuffix = suffix?.Replace("\"", "").Trim();
        string pos;
        if (string.IsNullOrWhiteSpace(cleanSuffix))
            pos = baseFmt;
        else if (cleanSuffix == "$")
            pos = "\"$\"" + baseFmt;
        else if (cleanSuffix == "%")
            pos = baseFmt + "\"%\"";
        else
            pos = $"{baseFmt} \"{cleanSuffix}\"";

        cell.Style.NumberFormat.Format = highlightNegativeRed
            ? $"{pos};[Red]-{pos};\"-\""
            : pos;
        cell.Style.Alignment.Horizontal = centerAlign
            ? XLAlignmentHorizontalValues.Center
            : XLAlignmentHorizontalValues.Right;
    }

    private static string? ExtractNumericLeftNote(JsonElement? stored)
    {
        if (stored is not { ValueKind: JsonValueKind.Object } obj) return null;
        if (obj.TryGetProperty("leftNote", out var ln) && ln.ValueKind == JsonValueKind.String)
        {
            var s = ln.GetString()?.Trim();
            if (!string.IsNullOrWhiteSpace(s)) return s;
        }
        return null;
    }

    private static string? ExtractNumericRightNote(JsonElement? stored)
    {
        if (stored is not { ValueKind: JsonValueKind.Object } obj) return null;
        if (obj.TryGetProperty("rightNote", out var rn) && rn.ValueKind == JsonValueKind.String)
        {
            var s = rn.GetString()?.Trim();
            if (!string.IsNullOrWhiteSpace(s)) return s;
        }
        return null;
    }

    private static bool IsVarianceRow(SummaryRow row) =>
        row.Code.Contains("diff", StringComparison.OrdinalIgnoreCase) ||
        row.Code.Contains("var", StringComparison.OrdinalIgnoreCase) ||
        row.Label.Contains("chênh lệch", StringComparison.OrdinalIgnoreCase);

    private static XLColor HeaderTintForColumn(MonthlyColumn mc) => mc.Role switch
    {
        "plan" => XLColor.FromHtml("#DCEAFE"),
        "actual" => XLColor.FromHtml("#FCE7F3"),
        _ => XLColor.FromHtml("#E2EFF0")
    };

    private static XLColor DataTintForColumn(MonthlyColumn mc) => mc.Role switch
    {
        "plan" => XLColor.FromHtml("#E0F2FE"),
        "actual" => XLColor.FromHtml("#FDF2F8"),
        _ => XLColor.FromHtml("#F8FAFC")
    };

    private static List<Project> SortProjectsByHierarchy(List<Project> projects, ConfigurationDocument config)
    {
        var orderMap = config.ProjectCatalogItems.ToDictionary(i => i.Id, i => i.SortOrder);
        int Order(string? id) => id != null && orderMap.TryGetValue(id, out var o) ? o : int.MaxValue;
        return projects
            .OrderBy(p => Order(p.CategoryId)).ThenBy(p => p.Category?.Label ?? "", StringComparer.CurrentCultureIgnoreCase)
            .ThenBy(p => Order(p.StrategicMeasureId)).ThenBy(p => p.StrategicMeasure?.Label ?? "", StringComparer.CurrentCultureIgnoreCase)
            .ThenBy(p => Order(p.ImprovementItemId)).ThenBy(p => p.ImprovementItem?.Label ?? "", StringComparer.CurrentCultureIgnoreCase)
            .ThenBy(p => Order(p.DepartmentId)).ThenBy(p => p.Department?.Label ?? "", StringComparer.CurrentCultureIgnoreCase)
            .ThenBy(p => p.Name, StringComparer.CurrentCultureIgnoreCase)
            .ThenBy(p => p.Id)
            .ToList();
    }

    private sealed record HeaderColumnNode(string? GroupId, string? GroupLabel, double SortOrder, List<SummaryProjectColumn> Children);
    private sealed record EffectiveMonthlyItem(FieldDefinition Field, string Label, string? Suffix, int RowIndex, double SortOrder, HashSet<string> AllowedColumnIds, string? SummaryMetricId);
    private sealed record EffectiveProjectItem(FieldDefinition Field, string Label, string? Suffix, double SortOrder);
    private sealed record PreparedProjectCol(int Col, List<EffectiveProjectItem> Fields, string? Prefix, string? Suffix);
    private sealed record PreparedProject(Project Project, List<EffectiveMonthlyItem> MonthlyItems, List<PreparedProjectCol> ProjectCols, bool HasPrefix, bool HasSuffix);
    private sealed record ProjectColCellLayout(
        int Col, List<EffectiveProjectItem> Fields, string? Prefix, string? Suffix,
        int? PrefixRow, int ValueStartRow, int ValueEndRow, int? SuffixRow);
    private sealed record ProjectBlockLayout(
        Project Project, int StartRow, int EndRow, int PrimaryMetricRow, bool HasYellowStrip,
        List<ProjectColCellLayout> ProjectColLayouts,
        List<(int Row, EffectiveMonthlyItem? Item)> MonthlyRows);
    private sealed record FooterRowLayout(int Row, SummaryRow SummaryRow, SummaryMetric Metric);

    private static List<HeaderColumnNode> BuildSummaryProjectColumns(ConfigurationDocument config)
    {
        var enabled = config.SummaryProjectColumns.Where(c => c.Enabled).OrderBy(c => c.SortOrder).ToList();
        var nodes = new List<HeaderColumnNode>();
        var grouped = enabled.Where(c => c.ColumnType == "child" && !string.IsNullOrEmpty(c.ParentId))
            .GroupBy(c => c.ParentId!).ToDictionary(g => g.Key, g => g.OrderBy(c => c.SortOrder).ToList());
        foreach (var col in enabled.Where(c => c.ColumnType != "child" || string.IsNullOrEmpty(c.ParentId)))
            nodes.Add(new(null, null, col.SortOrder, [col]));
        foreach (var group in config.ColumnGroups.OrderBy(g => g.SortOrder))
            if (grouped.TryGetValue(group.Id, out var children) && children.Count > 0)
                nodes.Add(new(group.Id, group.Label, group.SortOrder, children));
        return nodes.OrderBy(n => n.SortOrder).ToList();
    }

    private static List<EffectiveProjectItem> ProjectFieldsForSummaryColumn(ConfigurationDocument config, Project project, string summaryColId)
    {
        var template = config.ProjectFieldTemplates.Find(t => t.Id == project.TemplateId);
        var result = new List<EffectiveProjectItem>();
        foreach (var field in config.FieldDefinitions.Where(f => f.DeletedAt == null && f.Scope == "project"))
        {
            var isPrivate = field.OwnerType == "project" && field.OwnerId == project.Id;
            if (!isPrivate && field.OwnerType != "library") continue;
            var tItem = template?.ProjectFields.Find(x => x.FieldId == field.Id);
            var cfg = config.ProjectFieldConfigs.Find(x => x.ProjectId == project.Id && x.FieldId == field.Id);
            if (!isPrivate && tItem == null && cfg == null) continue;
            var visible = cfg?.Visible ?? (isPrivate ? true : (tItem?.Visible ?? true));
            if (!visible) continue;
            var mappedCol = cfg?.HasSummaryOverride == true ? cfg.SummaryProjectColumnId : tItem?.SummaryProjectColumnId;
            if (mappedCol != summaryColId) continue;
            var label = FirstNonBlank(cfg?.DisplayLabel, tItem?.DisplayLabel, field.Label) ?? field.Label;
            var suffix = FirstNonBlank(cfg?.DisplaySuffix, tItem?.DisplaySuffix, field.Suffix);
            result.Add(new(field, label, suffix, cfg?.SortOrder ?? tItem?.SortOrder ?? field.SortOrder));
        }
        return result.OrderBy(x => x.SortOrder).ToList();
    }

    private static List<EffectiveMonthlyItem> EffectiveMonthlyFields(ConfigurationDocument config, Project project)
    {
        var template = config.ProjectFieldTemplates.Find(t => t.Id == project.TemplateId);
        var allColumnIds = config.MonthlyColumns.Select(c => c.Id).ToList();
        var layout = config.ProjectMonthlyLayouts.Find(x => x.ProjectId == project.Id) ?? template?.MonthlyLayout;
        var rowOrder = layout?.Rows.OrderBy(r => r.SortOrder).Select((r, idx) => (r.Id, Index: idx + 1)).ToDictionary(x => x.Id, x => x.Index) ?? [];
        var placementByField = layout?.Placements.ToDictionary(p => p.FieldId) ?? [];

        var list = new List<EffectiveMonthlyItem>();
        foreach (var field in config.FieldDefinitions.Where(f => f.DeletedAt == null && f.Scope == "monthly"))
        {
            var isPrivate = field.OwnerType == "project" && field.OwnerId == project.Id;
            if (!isPrivate && field.OwnerType != "library") continue;
            var tItem = template?.Fields.Find(x => x.FieldId == field.Id);
            var cfg = config.ProjectMonthlyFieldConfigs.Find(x => x.ProjectId == project.Id && x.FieldId == field.Id);
            if (!isPrivate && tItem == null && cfg == null) continue;
            var visible = cfg?.Visible ?? (isPrivate ? true : (tItem?.Visible ?? true));
            if (!visible) continue;
            var allowed = (cfg?.AllowedColumnIds ?? tItem?.AllowedColumnIds ?? allColumnIds).ToHashSet();
            if (allowed.Count == 0) continue;
            var metricId = cfg?.HasSummaryOverride == true ? cfg.SummaryMetricId : tItem?.SummaryMetricId;
            var label = FirstNonBlank(cfg?.DisplayLabel, tItem?.DisplayLabel, field.Label) ?? field.Label;
            var suffix = FirstNonBlank(cfg?.DisplaySuffix, tItem?.DisplaySuffix, field.Suffix);
            var placement = placementByField.GetValueOrDefault(field.Id);
            var rowIndex = placement != null && rowOrder.TryGetValue(placement.RowId, out var rIdx) ? rIdx : field.RowIndex;
            var sortOrder = placement?.SortOrder ?? field.SortOrder;
            list.Add(new(field, label, suffix, rowIndex, sortOrder, allowed, metricId));
        }
        return list.OrderBy(x => x.RowIndex).ThenBy(x => x.SortOrder).ToList();
    }

    private static string ResolveEffectiveLabel(ConfigurationDocument config, Project project, FieldDefinition field)
    {
        var template = config.ProjectFieldTemplates.Find(t => t.Id == project.TemplateId);
        if (field.Scope == "project")
        {
            var tItem = template?.ProjectFields.Find(x => x.FieldId == field.Id);
            var cfg = config.ProjectFieldConfigs.Find(x => x.ProjectId == project.Id && x.FieldId == field.Id);
            return FirstNonBlank(cfg?.DisplayLabel, tItem?.DisplayLabel, field.Label) ?? field.Label;
        }
        var mTemplate = template?.Fields.Find(x => x.FieldId == field.Id);
        var mCfg = config.ProjectMonthlyFieldConfigs.Find(x => x.ProjectId == project.Id && x.FieldId == field.Id);
        return FirstNonBlank(mCfg?.DisplayLabel, mTemplate?.DisplayLabel, field.Label) ?? field.Label;
    }

    private static string? ResolveEffectiveSuffix(ConfigurationDocument config, Project project, FieldDefinition field)
    {
        var template = config.ProjectFieldTemplates.Find(t => t.Id == project.TemplateId);
        if (field.Scope == "project")
        {
            var tItem = template?.ProjectFields.Find(x => x.FieldId == field.Id);
            var cfg = config.ProjectFieldConfigs.Find(x => x.ProjectId == project.Id && x.FieldId == field.Id);
            return FirstNonBlank(cfg?.DisplaySuffix, tItem?.DisplaySuffix, field.Suffix);
        }
        var mTemplate = template?.Fields.Find(x => x.FieldId == field.Id);
        var mCfg = config.ProjectMonthlyFieldConfigs.Find(x => x.ProjectId == project.Id && x.FieldId == field.Id);
        return FirstNonBlank(mCfg?.DisplaySuffix, mTemplate?.DisplaySuffix, field.Suffix);
    }

    private static string FormatScalar(CalculationResult result, FieldDefinition field, string? suffix, ExcelUiLabels? ui = null)
    {
        if (result.State == "Error") return "#ERR";
        if (result.Value.Kind != "scalar" || result.Value.Value == null) return "—";
        var raw = result.Value.Value;
        if (raw is double d && double.IsFinite(d))
        {
            var precision = Math.Clamp(field.DisplayPrecision ?? 2, 0, 6);
            var text = d.ToString($"N{precision}", CultureInfo.GetCultureInfo("vi-VN")).TrimEnd('0').TrimEnd('.', ',');
            return string.IsNullOrWhiteSpace(suffix) ? text : suffix == "%" ? $"{text}%" : $"{text} {suffix}";
        }
        if (raw is bool b) return b ? (ui?.BoolTrue ?? "Có") : (ui?.BoolFalse ?? "Không");
        return raw.ToString() ?? "—";
    }

    private static string? FirstNonBlank(params string?[] values) => values.FirstOrDefault(v => !string.IsNullOrWhiteSpace(v))?.Trim();

    private static string RichTextToPlainText(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return "";
        try
        {
            using var doc = JsonDocument.Parse(json);
            var sb = new StringBuilder();
            void Walk(JsonElement el)
            {
                if (el.ValueKind != JsonValueKind.Object) return;
                if (el.TryGetProperty("text", out var text) && text.ValueKind == JsonValueKind.String) sb.Append(text.GetString());
                if (el.TryGetProperty("content", out var content) && content.ValueKind == JsonValueKind.Array)
                    foreach (var child in content.EnumerateArray()) { Walk(child); if (child.TryGetProperty("type", out var t) && t.GetString() is "paragraph" or "listItem") sb.Append(' '); }
            }
            Walk(doc.RootElement);
            return sb.ToString().Trim();
        }
        catch { return ""; }
    }
}
