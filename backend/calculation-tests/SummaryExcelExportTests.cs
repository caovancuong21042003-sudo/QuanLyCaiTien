using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using backend.Calculations;
using backend.Data;
using backend.Models;
using ClosedXML.Excel;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Validation;
using C = DocumentFormat.OpenXml.Drawing.Charts;
using S = DocumentFormat.OpenXml.Spreadsheet;
using Word = DocumentFormat.OpenXml.Wordprocessing;

internal static class SummaryExcelExportTests
{
    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);

    // Ảnh PNG 1x1 hợp lệ (đỏ) để kiểm thử nhúng ảnh trực tiếp vào sheet tài liệu phụ
    private static readonly byte[] SamplePngBytes = Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mP8z8AAAAMBAQAY3Y2wAAAAAElFTkSuQmCC");

    public static int Run()
    {
        var passed = 0;
        var (config, data, projects) = BuildRichScenario();
        config.ChartDefinitions.AddRange([
            new ChartDefinition
            {
                Id = "chart-monthly-custom",
                Name = "So sánh Kế hoạch & Thực tế tùy chỉnh",
                CategoryAxis = "month",
                Presentation = "cartesian",
                SortOrder = 1,
                Series =
                [
                    new ChartSeries { Id = "s1", Label = "Kế hoạch", SourceKind = "summaryRow", SummaryRowId = "total", MetricId = "effectMetric", ColumnId = "plan", Renderer = "column", Color = "#135D66" },
                    new ChartSeries { Id = "s2", Label = "Thực tế", SourceKind = "summaryRow", SummaryRowId = "total", MetricId = "effectMetric", ColumnId = "actual", Renderer = "line", Color = "#EA580C" },
                ]
            },
            new ChartDefinition
            {
                Id = "chart-project-bar",
                Name = "Xếp hạng hiệu quả theo dự án",
                CategoryAxis = "project",
                Presentation = "cartesian",
                Orientation = "horizontal",
                CategorySort = "valueDesc",
                SortOrder = 2,
                Series =
                [
                    new ChartSeries { Id = "s3", Label = "Tổng năm Thực tế", SourceKind = "summaryColumn", SummaryColumnId = "totalYear", MetricId = "effectMetric", ColumnId = "actual", Renderer = "column", Color = "#2563EB" },
                ]
            },
            new ChartDefinition
            {
                Id = "chart-project-donut",
                Name = "Tỷ trọng hiệu quả theo dự án",
                CategoryAxis = "project",
                Presentation = "donut",
                SortOrder = 3,
                Series =
                [
                    new ChartSeries { Id = "s4", Label = "Tổng năm Thực tế", SourceKind = "summaryColumn", SummaryColumnId = "totalYear", MetricId = "effectMetric", ColumnId = "actual", Renderer = "column", Color = "#0D9488" },
                ]
            }
        ]);
        var (docs, docBytes) = BuildSampleDocuments(projects);
        Stream? OpenDoc(Guid id) => docBytes.TryGetValue(id, out var b) ? new MemoryStream(b, writable: false) : null;

        // 1. Kiểm thử xuất chế độ .xlsx (có công thức sống, sheet Biểu đồ, sheet Tham số, tài liệu phụ)
        var xlsxResult = SummaryTableExcelExporter.ExportDetailed(
            2026, config, data, projects, null, docs, OpenDoc,
            new SummaryExportOptions(Mode: "xlsx", IncludeDocuments: true, IncludeCharts: true, HideParametersSheet: false));

        Check(xlsxResult.ContentType == ProjectDocumentStorage.ExcelType, "xlsx content type");
        Check(xlsxResult.FileName == "KKV-Bang-Tong-Hop-2026.xlsx", "xlsx file name");
        passed += 2;

        // Xác thực OpenXML bằng SpreadsheetDocument + OpenXmlValidator
        using (var ms = new MemoryStream(xlsxResult.Bytes))
        using (var sDoc = SpreadsheetDocument.Open(ms, false))
        {
            var wbPart = sDoc.WorkbookPart!;
            Check(wbPart.Workbook.CalculationProperties?.FullCalculationOnLoad?.Value == true,
                "FullCalculationOnLoad enabled");
            passed++;

            var chartSheetInfo = wbPart.Workbook.Sheets!.Elements<S.Sheet>()
                .FirstOrDefault(s => s.Name?.Value == "Biểu đồ");
            Check(chartSheetInfo?.Id?.Value != null, "Biểu đồ sheet exists in OpenXML");
            var chartWsPart = (WorksheetPart)wbPart.GetPartById(chartSheetInfo!.Id!.Value!);
            var chartParts = chartWsPart.DrawingsPart?.ChartParts.ToList() ?? [];
            Check(chartParts.Count == 4, $"Expected 4 native Excel charts (1 standard + 3 configured), got {chartParts.Count}");
            Check(chartParts[0].ChartSpace!.Descendants<C.BarChart>().Any(), "Standard combo chart has BarChart");
            Check(chartParts[0].ChartSpace!.Descendants<C.LineChart>().Any(), "Standard combo chart has LineChart");
            Check(chartParts.Any(p => p.ChartSpace!.Descendants<C.DoughnutChart>().Any()), "Configured donut chart injected as DoughnutChart");
            Check(chartParts.Any(p => p.ChartSpace!.Descendants<C.BarDirection>().Any(d => d.Val?.Value == C.BarDirectionValues.Bar)),
                "Configured horizontal bar chart injected with BarDirection=Bar");
            passed += 6;

            var validator = new OpenXmlValidator(FileFormatVersions.Office2019);
            var errors = validator.Validate(sDoc).ToList();
            if (errors.Count > 0)
            {
                var summary = string.Join("; ", errors.Take(5).Select(e => $"{e.Path?.XPath}: {e.Description}"));
                throw new Exception($"OpenXML validation failed ({errors.Count} errors): {summary}");
            }
            passed++;
        }

        // Kiểm tra chi tiết công thức sống, giá trị cache, AutoFilter, sheet phụ qua ClosedXML
        var engine = new FieldFormulaEngine(config, data, projects, null);
        using (var ms = new MemoryStream(xlsxResult.Bytes))
        using (var wb = new XLWorkbook(ms))
        {
            var mainWs = wb.Worksheet("Tổng hợp KKV 2026");
            Check(mainWs.AutoFilter.IsEnabled, "AutoFilter enabled on main sheet");
            Check(wb.Worksheets.Contains("Biểu đồ"), "Biểu đồ worksheet exists");
            Check(wb.Worksheets.Contains("Tham số tính toán"), "Tham số tính toán auto-generated for unmapped field");
            Check(wb.Worksheet("Tham số tính toán").Visibility == XLWorksheetVisibility.Visible, "Parameters sheet visible by default");
            Check(wb.Worksheets.Contains("Danh mục tài liệu"), "Danh mục tài liệu worksheet exists");
            passed += 5;

            // Tìm hàng Hiệu quả của Dự án 1 & Dự án 2 và hàng chân bảng
            int FindRowByColContains(IXLWorksheet sheet, int col, string text, int startRow = 1)
            {
                var last = sheet.LastRowUsed()?.RowNumber() ?? 1;
                for (var r = startRow; r <= last; r++)
                    if (sheet.Cell(r, col).GetString().Contains(text, StringComparison.OrdinalIgnoreCase))
                        return r;
                return -1;
            }

            // Tìm cột "Khối", "Tên dự án", "Bộ phận", "Hiện trạng", "Chỉ tiêu tháng" & "T1"
            var catCol = 0;
            var nameCol = 0;
            var curRateCol = 0;
            var metricLabelCol = 0;
            var t1PlanCol = 0;
            var t1ActualCol = 0;
            var t2ActualCol = 0;
            var totalYearPlanCol = 0;
            var totalYearActualCol = 0;
            var deptCol = 0;
            var lastCol = mainWs.LastColumnUsed()!.ColumnNumber();
            for (var c = 1; c <= lastCol; c++)
            {
                var h1 = mainWs.Cell(5, c).GetString();
                var h2 = mainWs.Cell(6, c).GetString();
                if (h1 == "Khối / nhóm") catCol = c;
                if (h1 == "Tên dự án") nameCol = c;
                if (h1 == "Hiện trạng") curRateCol = c;
                if (h1 == "Chỉ tiêu tháng") metricLabelCol = c;
                if (h1 == "Bộ phận thực hiện") deptCol = c;
                if (h1 == "T1" && h2 == "Kế hoạch") t1PlanCol = c;
                if (t1PlanCol > 0 && c == t1PlanCol + 1 && h2 == "Thực tế") t1ActualCol = c;
                if (h1 == "T2" && h2 == "Kế hoạch") t2ActualCol = c + 1;
                if (h1 == "Tổng năm" && h2 == "Kế hoạch") totalYearPlanCol = c;
                if (totalYearPlanCol > 0 && c == totalYearPlanCol + 1 && h2 == "Thực tế") totalYearActualCol = c;
            }

            Check(catCol > 0 && nameCol > 0 && curRateCol > 0 && metricLabelCol > 0 && t1PlanCol > 0 && t1ActualCol > 0 && totalYearPlanCol > 0, "Main headers resolved");
            passed++;

            // 1) Merge dọc xuyên dự án cho Khối / nhóm (gộp cả p1 và p2 thuộc cùng Khối sản xuất)
            Check(mainWs.Cell(7, catCol).IsMerged(), "Category column merged across contiguous projects");
            Check(mainWs.Cell(7, catCol).MergedRange()!.RowCount() >= 5, "Category merge spans both projects");
            // 2) Merge dọc trong khối cho Tên dự án (3 hàng của p1)
            Check(mainWs.Cell(7, nameCol).IsMerged() && mainWs.Cell(7, nameCol).MergedRange()!.RowCount() == 3,
                "Project name merged vertically across p1's 3 rows");
            // 3) "Giả merge" cột Bộ phận: KHÔNG merge, chỉ đặt chữ ở đúng hàng Hiệu quả (row 8), bỏ viền ngang trong khối
            var p1EffectRow = FindRowByColContains(mainWs, metricLabelCol, "Hiệu quả", 7);
            Check(p1EffectRow == 8, "P1 Hiệu quả sits on row 8");
            Check(!mainWs.Cell(p1EffectRow, deptCol).IsMerged(), "Department uses borderless visual merge (not merged) for AutoFilter");
            Check(mainWs.Cell(p1EffectRow, deptCol).GetString() == "Sản xuất"
                && mainWs.Cell(7, deptCol).GetString() == ""
                && mainWs.Cell(9, deptCol).GetString() == "",
                "Department label placed exclusively on primary metric row");
            Check(mainWs.Cell(7, deptCol).Style.Border.BottomBorder == XLBorderStyleValues.None,
                "Department interior horizontal border removed for seamless visual block");
            // 4) Bố cục 3 tầng Tiền tố (row 7) – Giá trị số thuần căn giữa không chấm thập phân thừa (row 8) – Hậu tố nền vàng (row 9)
            Check(mainWs.Cell(7, curRateCol).GetString() == "Trước cải tiến", "Prefix placed on top row of 3-tier project block");
            Check(Math.Abs(mainWs.Cell(8, curRateCol).GetDouble() - 2.4) < 1e-6, "Numeric value placed cleanly on middle row");
            Check(mainWs.Cell(8, curRateCol).Style.Alignment.Horizontal == XLAlignmentHorizontalValues.Center,
                "Project numeric value centered above yellow suffix");
            Check(!mainWs.Cell(8, curRateCol).Style.NumberFormat.Format.Contains(".#", StringComparison.Ordinal),
                "NumberFormat avoids Excel trailing-dot '#,##0.##' bug");
            Check(mainWs.Cell(9, curRateCol).GetString() == "% lỗi", "Suffix placed on yellow bottom row");
            Check(mainWs.Cell(9, curRateCol).Style.Fill.BackgroundColor.Color.ToArgb() == XLColor.FromHtml("#FEF08A").Color.ToArgb(),
                "Suffix bottom strip highlighted in soft yellow #FEF08A");
            // 5) Nút thu gọn Outline Group [-], chiều cao header đủ rộng, PageSetup in ấn ngang
            Check(mainWs.Column(curRateCol).OutlineLevel == 1, "Project columns grouped with Outline [-]");
            Check(mainWs.Row(5).Height + mainWs.Row(6).Height >= 50, "Header rows tall enough to avoid AutoFilter overlap");
            Check(mainWs.PageSetup.PageOrientation == XLPageOrientation.Landscape, "Landscape print setup configured");
            passed += 14;

            // Kiểm tra hàng Hiệu quả của Dự án 1 có công thức sống trỏ đúng hàng giữa của 3 tầng + giá trị cache chính xác
            var p1PlanCell = mainWs.Cell(p1EffectRow, t1PlanCol);
            var p1ActualCell = mainWs.Cell(p1EffectRow, t1ActualCol);
            var p1T2ActualCell = mainWs.Cell(p1EffectRow, t2ActualCol);
            var p1TotalPlanCell = mainWs.Cell(p1EffectRow, totalYearPlanCol);
            Check(p1PlanCell.HasFormula, "P1 T1 Plan has live Excel formula");
            Check(p1ActualCell.HasFormula, "P1 T1 Actual has live Excel formula");
            Check(p1T2ActualCell.HasFormula && p1T2ActualCell.FormulaA1.Contains("ROUNDUP", StringComparison.OrdinalIgnoreCase),
                "P1 T2 Actual override compiled with ROUNDUP");
            Check(p1TotalPlanCell.HasFormula && p1TotalPlanCell.FormulaA1.Contains("SUM", StringComparison.OrdinalIgnoreCase),
                "P1 Total Year Plan has live SUM formula");

            var expectedP1T1Act = (double)engine.Calculate(new("p1", "effect", 2026, 1, "actual")).Value.Value!;
            var expectedP1T2Act = (double)engine.Calculate(new("p1", "effect", 2026, 2, "actual")).Value.Value!;
            Check(Math.Abs(p1ActualCell.CachedValue.GetNumber() - expectedP1T1Act) < 1e-6, "P1 T1 Actual cached value matches server");
            Check(Math.Abs(p1T2ActualCell.CachedValue.GetNumber() - expectedP1T2Act) < 1e-6, "P1 T2 Actual override cached value matches server");
            passed += 6;

            // Kiểm tra Dự án 2 (Tiết kiệm điện) tham chiếu cả hàng Ngày làm việc (Row 4) lẫn sheet Tham số tính toán (Đơn giá điện ẩn)
            var p2EffectRow = FindRowByColContains(mainWs, metricLabelCol, "Hiệu quả tiết kiệm điện", p1EffectRow + 1);
            Check(mainWs.Cell(p2EffectRow, deptCol).GetString() == "Bảo trì", "P2 Department label aligned on P2 Hiệu quả row");
            var p2T1ActCell = mainWs.Cell(p2EffectRow, t1ActualCol);
            Check(p2T1ActCell.HasFormula, "P2 T1 Actual has live Excel formula");
            Check(p2T1ActCell.FormulaA1.Contains("$4", StringComparison.Ordinal), "P2 formula references Calendar row 4");
            Check(p2T1ActCell.FormulaA1.Contains("'Tham số tính toán'!", StringComparison.Ordinal),
                "P2 formula references unmapped project field on Tham số tính toán sheet");
            var expectedP2T1Act = (double)engine.Calculate(new("p2", "elecEffect", 2026, 1, "actual")).Value.Value!;
            Check(Math.Abs(p2T1ActCell.CachedValue.GetNumber() - expectedP2T1Act) < 1e-6, "P2 T1 Actual cached value matches server");
            // Kiểm tra dự án 2 không có cột chỉ tiêu dự án ánh xạ -> KHÔNG tô dải vàng trống vô nghĩa!
            Check(mainWs.Cell(p2EffectRow, curRateCol).Style.Fill.BackgroundColor.Color.ToArgb() != XLColor.FromHtml("#FEF08A").Color.ToArgb(),
                "Project with no mapped project columns does not get empty yellow suffix strip");
            // Kiểm tra dự án 3 (1 hàng + tên dài + StartMonth = 4) tự tăng chiều cao chống cắt chữ & tô xám T1..T3!
            var p3EffectRow = FindRowByColContains(mainWs, metricLabelCol, "Hiệu quả khác", 7);
            Check(p3EffectRow > 0, "P3 row found");
            Check(mainWs.Row(p3EffectRow).Height >= 35, "1-row project with long wrapped name gets dynamic tall row height");
            Check(mainWs.Cell(p3EffectRow, t1PlanCol).Style.Fill.BackgroundColor.Color.ToArgb() == XLColor.FromHtml("#CBD5E1").Color.ToArgb(),
                "Empty months before StartMonth shaded gray #CBD5E1");
            passed += 9;

            // Kiểm tra chân bảng: Tổng cộng dùng SUBTOTAL(9,...), Lũy kế & Chênh lệch dùng công thức sống, KPI hàng 4 link xuống chân bảng
            var totalFooterRow = FindRowByColContains(mainWs, metricLabelCol - 2, "Tổng cộng", Math.Max(p2EffectRow, p3EffectRow) + 1);
            var cumFooterRow = FindRowByColContains(mainWs, metricLabelCol - 2, "Lũy kế", totalFooterRow + 1);
            var diffFooterRow = FindRowByColContains(mainWs, metricLabelCol - 2, "Chênh lệch lũy kế", cumFooterRow + 1);
            Check(totalFooterRow > 0 && cumFooterRow > totalFooterRow && diffFooterRow > cumFooterRow, "Separate footer rows created");
            Check(mainWs.Cell(totalFooterRow, t1ActualCol).HasFormula
                && mainWs.Cell(totalFooterRow, t1ActualCol).FormulaA1.Contains("SUBTOTAL(9,", StringComparison.OrdinalIgnoreCase),
                "Footer Tổng cộng uses AutoFilter-aware SUBTOTAL(9,...)");
            Check(mainWs.Cell(cumFooterRow, t2ActualCol).HasFormula, "Footer Lũy kế T2 uses live formula");
            Check(mainWs.Cell(diffFooterRow, t2ActualCol).HasFormula
                && mainWs.Cell(diffFooterRow, t2ActualCol).FormulaA1.Contains('-'),
                "Footer Chênh lệch lũy kế uses live subtraction");
            Check(mainWs.Cell(4, totalYearActualCol).HasFormula, "Top-right KPI cell on Row 4 uses live formula");
            var expectedTotalT1Act = (double)engine.Calculate(new("p1", "effectMetric", 2026, 1, "actual", "summaryRow", "total")).Value.Value!;
            Check(Math.Abs(mainWs.Cell(totalFooterRow, t1ActualCol).CachedValue.GetNumber() - expectedTotalT1Act) < 1e-6,
                "Footer Tổng cộng T1 Actual cached value matches server");
            passed += 6;

            // Kiểm tra Sheet Biểu đồ liên kết công thức sống tới Sheet 1 + % Đạt kế hoạch
            var chartWs = wb.Worksheet("Biểu đồ");
            Check(chartWs.Cell("B5").HasFormula && chartWs.Cell("B5").FormulaA1.Contains("'Tổng hợp KKV 2026'!", StringComparison.Ordinal),
                "Biểu đồ T1 Plan links live to main sheet");
            Check(chartWs.Cell("C26").HasFormula && chartWs.Cell("C26").FormulaA1.Contains('-'),
                "Biểu đồ horizontal variance row uses live formula");
            Check(chartWs.Cell("C28").HasFormula && chartWs.Cell("C28").FormulaA1.Contains("IFERROR(C24/C22,0)", StringComparison.Ordinal),
                "Biểu đồ monthly attainment % row uses live IFERROR division");
            Check(chartWs.Cell("C29").HasFormula && chartWs.Cell("C29").FormulaA1.Contains("IFERROR(C25/C23,0)", StringComparison.Ordinal),
                "Biểu đồ cumulative attainment % row uses live IFERROR division");
            passed += 4;

            // Kiểm tra Tài liệu phụ: Danh mục tài liệu + Sheet ảnh/Word + Copy sheet Excel an toàn
            var idxWs = wb.Worksheet("Danh mục tài liệu");
            Check(idxWs.Cell("D5").GetString() == "anh-minh-chung.png", "Index lists PNG image");
            Check(idxWs.Cell("G5").GetString().Contains("T3", StringComparison.Ordinal), "Index shows exact cell link target");
            var tlSheet = wb.Worksheets.FirstOrDefault(s => s.Name.StartsWith("TL1 ", StringComparison.Ordinal));
            Check(tlSheet != null && tlSheet.Pictures.Count >= 1, "Supporting sheet embeds PNG picture");
            var copiedSheet = wb.Worksheets.FirstOrDefault(s => s.Name.Contains("BangTinhPhu", StringComparison.Ordinal));
            Check(copiedSheet != null, "Excel attachment sheet copied into workbook");
            Check(copiedSheet!.Cell("B1").HasFormula && copiedSheet.Cell("B1").FormulaA1.Contains("A1*2", StringComparison.Ordinal),
                "Internal formula inside attached Excel preserved");
            Check(!copiedSheet.Cell("C1").HasFormula && Math.Abs(copiedSheet.Cell("C1").GetDouble() - 42d) < 1e-6,
                "External-workbook broken link inside attached Excel safely replaced with cached value 42");
            passed += 6;
        }

        // 2. Kiểm thử xuất chế độ gói đầy đủ .zip + ẩn Tham số tính toán
        var zipResult = SummaryTableExcelExporter.ExportDetailed(
            2026, config, data, projects, null, docs, OpenDoc,
            new SummaryExportOptions(Mode: "zip", IncludeDocuments: true, IncludeCharts: true, HideParametersSheet: true));
        Check(zipResult.ContentType == SummaryTableExcelExporter.ZipContentType, "zip content type");
        Check(zipResult.FileName == "KKV-Bao-Cao-Day-Du-2026.zip", "zip file name");

        using (var zStream = new MemoryStream(zipResult.Bytes))
        using (var archive = new ZipArchive(zStream, ZipArchiveMode.Read))
        {
            var entryNames = archive.Entries.Select(e => e.FullName).ToList();
            Check(entryNames.Contains("KKV-Bang-Tong-Hop-2026.xlsx"), "ZIP contains main xlsx workbook");
            Check(entryNames.Any(n => n.StartsWith("Tai-lieu/", StringComparison.Ordinal) && n.EndsWith("bao-cao.pdf", StringComparison.Ordinal)),
                "ZIP contains original PDF in Tai-lieu/");
            Check(entryNames.Any(n => n.EndsWith("anh-minh-chung.png", StringComparison.Ordinal)), "ZIP contains original PNG");
            Check(entryNames.Any(n => n.EndsWith("mo-ta.docx", StringComparison.Ordinal)), "ZIP contains original DOCX");
            Check(entryNames.Any(n => n.EndsWith("chi-tiet.xlsx", StringComparison.Ordinal)), "ZIP contains original XLSX");

            // Mở file .xlsx bên trong ZIP để xác minh Hidden Tham số + relative hyperlink + OpenXML schema sạch
            var wbEntry = archive.GetEntry("KKV-Bang-Tong-Hop-2026.xlsx")!;
            using var innerMem = new MemoryStream();
            using (var es = wbEntry.Open()) es.CopyTo(innerMem);
            innerMem.Position = 0;
            using (var wb = new XLWorkbook(innerMem))
            {
                Check(wb.Worksheet("Tham số tính toán").Visibility == XLWorksheetVisibility.Hidden,
                    "HideParametersSheet option hides Tham số tính toán");
                var idxWs = wb.Worksheet("Danh mục tài liệu");
                Check(idxWs.Cell("I4").GetString().Contains("ZIP", StringComparison.Ordinal),
                    "ZIP mode adds original file hyperlink column");
                Check(idxWs.Cell("I5").HasHyperlink && idxWs.Cell("I5").GetHyperlink().IsExternal,
                    "ZIP index row has external relative hyperlink to Tai-lieu/ file");
            }
            innerMem.Position = 0;
            using (var sDoc = SpreadsheetDocument.Open(innerMem, false))
            {
                var errors = new OpenXmlValidator(FileFormatVersions.Office2019).Validate(sDoc).ToList();
                if (errors.Count > 0)
                    throw new Exception($"ZIP-inner OpenXML validation failed: {errors[0].Description}");
            }
            passed += 10;
        }

        // 3. Kiểm thử xuất có lọc (chỉ 1 dự án)
        var filteredResult = SummaryTableExcelExporter.ExportDetailed(
            2026, config, data, projects, ["p1"], docs, OpenDoc,
            new SummaryExportOptions(Mode: "xlsx", IncludeDocuments: true, IncludeCharts: true));
        using (var ms = new MemoryStream(filteredResult.Bytes))
        using (var wb = new XLWorkbook(ms))
        {
            var mainWs = wb.Worksheet("Tổng hợp KKV 2026");
            Check(mainWs.Cell(2, 1).GetString().Contains("1 / 3 dự án", StringComparison.Ordinal),
                "Filtered scope note shown on Row 2");
            passed++;
        }

        // 4. Kiểm thử xuất Excel tiếng Nhật (ja) kèm bản dịch tùy chỉnh DB + từ điển chuẩn KKV + giữ nguyên dữ liệu người dùng nhập
        var customTranslations = new List<LocalizedText>
        {
            new() { EntityType = "ProjectCatalogItem", EntityId = "it-air", Property = "label", Language = "ja", Value = "エアー圧縮機省エネ" },
            new() { EntityType = "FieldDefinition", EntityId = "elecPrice", Property = "label", Language = "ja", Value = "電力単価" }
        };
        var jaResult = SummaryTableExcelExporter.ExportDetailed(
            2026, config, data, projects, null, docs, OpenDoc,
            new SummaryExportOptions(Mode: "xlsx", IncludeDocuments: true, IncludeCharts: true, Language: "ja"),
            customTranslations);
        Check(jaResult.FileName == "KKV-Kaizen-Summary-2026-JP.xlsx", $"JA filename: {jaResult.FileName}");
        using (var ms = new MemoryStream(jaResult.Bytes))
        {
            using (var sDoc = SpreadsheetDocument.Open(ms, false))
            {
                var errors = new OpenXmlValidator(FileFormatVersions.Office2019).Validate(sDoc).ToList();
                if (errors.Count > 0)
                    throw new Exception($"JA OpenXML validation failed ({errors.Count}): {errors[0].Description}");
            }
            ms.Position = 0;
            using var wb = new XLWorkbook(ms);
            Check(wb.Worksheets.Contains("2026年KKV改善計画及び実績"), "JA main sheet name");
            Check(wb.Worksheets.Contains("グラフ"), "JA chart sheet name");
            Check(wb.Worksheets.Contains("添付資料一覧"), "JA supporting doc index sheet name");
            Check(wb.Worksheets.Contains("計算パラメータ"), "JA parameters sheet name");

            var mainWs = wb.Worksheet("2026年KKV改善計画及び実績");
            Check(mainWs.Cell(1, 1).GetString().Contains("2026年 KKV 製造部 通期改善計画及び実績", StringComparison.Ordinal),
                "JA Row 1 title");
            var headerRow5 = Enumerable.Range(1, 30).Select(c => mainWs.Cell(5, c).GetString()).ToList();
            var headerRow6 = Enumerable.Range(1, 30).Select(c => mainWs.Cell(6, c).GetString()).ToList();
            Check(headerRow5.Contains("区分") && headerRow5.Contains("部署"), "JA info headers 区分 / 部署");
            Check(headerRow5.Contains("1月度"), "JA month header 1月度");
            Check(headerRow6.Contains("計画") && headerRow6.Contains("実績"), "JA plan/actual headers 計画 / 実績");
            Check(Enumerable.Range(1, 30).Any(c => mainWs.Cell(4, c).GetString() == "稼働日"), "JA calendar row 稼働日");

            var allMainText = mainWs.CellsUsed().Select(c => c.GetString()).ToList();
            Check(allMainText.Contains("生産部門"), "JA built-in catalog Khối sản xuất -> 生産部門");
            Check(allMainText.Contains("製造") && allMainText.Contains("保全"), "JA built-in departments 製造 / 保全");
            Check(allMainText.Contains("エアー圧縮機省エネ"), "JA custom DB translation applied for improvement item");
            Check(allMainText.Contains("合計") && allMainText.Contains("累計"), "JA summary rows 合計 / 累計");
            // Dữ liệu người dùng nhập phải được giữ nguyên bản, không bị dịch!
            Check(allMainText.Contains("Giảm lỗi · Vỏ A-YY8"), "User-entered Project.Name preserved verbatim in JA export");
            Check(allMainText.Contains("Lắp tấm chịu áp"), "User-entered Project.Description preserved verbatim in JA export");
            Check(allMainText.Contains("An"), "User-entered Project.Owner preserved verbatim in JA export");

            var formulaCount = mainWs.CellsUsed(c => c.HasFormula).Count();
            Check(formulaCount > 30, $"JA workbook keeps live Excel formulas ({formulaCount})");

            var paramsWs = wb.Worksheet("計算パラメータ");
            var paramTexts = paramsWs.CellsUsed().Select(c => c.GetString()).ToList();
            Check(paramTexts.Contains("電力単価"), "JA custom DB translation applied on 計算パラメータ sheet");

            var chartWs = wb.Worksheet("グラフ");
            Check(chartWs.Cell("A5").GetString() == "1月度", "JA chart sheet uses 1月度");
            Check(chartWs.Cell("B5").HasFormula, "JA chart sheet keeps live link formulas");

            // Kiểm tra tài liệu phụ tiếng Nhật dùng nhãn tiếng Nhật đồng bộ
            var jaDocIndex = wb.Worksheet("添付資料一覧");
            var jaDocIndexText = jaDocIndex.CellsUsed().Select(c => c.GetString()).ToList();
            Check(jaDocIndexText.Contains("画像"), "JA doc index uses 画像 for image format");
            var jaTlSheet = wb.Worksheets.FirstOrDefault(s => s.Name.StartsWith("資料1 ", StringComparison.Ordinal));
            Check(jaTlSheet != null, "JA supporting doc sheet uses 資料1 prefix");
            var jaTlTexts = jaTlSheet!.CellsUsed().Select(c => c.GetString()).ToList();
            Check(jaTlTexts.Any(t => t.Contains("添付資料・エビデンス", StringComparison.Ordinal)),
                "JA supporting doc sheet banner localized");
            Check(jaTlTexts.Any(t => t.Contains("集計表のプロジェクトへ戻る", StringComparison.Ordinal)),
                "JA supporting doc backlink localized");
            passed += 20;
        }

        // 5. Kiểm thử xuất Song ngữ Việt – Nhật (vi-ja) dạng ZIP
        var biResult = SummaryTableExcelExporter.ExportDetailed(
            2026, config, data, projects, null, docs, OpenDoc,
            new SummaryExportOptions(Mode: "zip", IncludeDocuments: true, IncludeCharts: true, Language: "vi-ja"),
            customTranslations);
        Check(biResult.FileName == "KKV-Bao-Cao-Day-Du-2026-VI-JP.zip", $"VI-JA zip filename: {biResult.FileName}");
        using (var ms = new MemoryStream(biResult.Bytes))
        using (var archive = new ZipArchive(ms, ZipArchiveMode.Read))
        {
            var wbEntry = archive.GetEntry("KKV-Bang-Tong-Hop-2026-VI-JP.xlsx");
            Check(wbEntry != null, "VI-JA zip contains bilingual xlsx");
            using var innerMem = new MemoryStream();
            using (var es = wbEntry!.Open()) es.CopyTo(innerMem);
            innerMem.Position = 0;
            using (var sDoc = SpreadsheetDocument.Open(innerMem, false))
            {
                var errors = new OpenXmlValidator(FileFormatVersions.Office2019).Validate(sDoc).ToList();
                if (errors.Count > 0)
                    throw new Exception($"VI-JA OpenXML validation failed ({errors.Count}): {errors[0].Description}");
            }
            innerMem.Position = 0;
            using var wb = new XLWorkbook(innerMem);
            var mainWs = wb.Worksheet("KKV 2026 (VI-JP)");
            Check(wb.Worksheets.Contains("Biểu đồ - グラフ"), "VI-JA chart sheet name");
            Check(wb.Worksheets.Contains("Tài liệu - 添付資料"), "VI-JA doc sheet name");
            Check(wb.Worksheets.Contains("Tham số - 計算パラメータ"), "VI-JA param sheet name");
            var header5 = Enumerable.Range(1, 30).Select(c => mainWs.Cell(5, c).GetString()).ToList();
            var header6 = Enumerable.Range(1, 30).Select(c => mainWs.Cell(6, c).GetString()).ToList();
            Check(header5.Any(h => h.Contains("Khối / nhóm", StringComparison.Ordinal) && h.Contains("区分", StringComparison.Ordinal)),
                "VI-JA header shows both Vietnamese and Japanese");
            Check(header5.Contains("T1 / 1月度"), "VI-JA month header shows T1 / 1月度");
            Check(header6.Any(h => h.Contains("Kế hoạch", StringComparison.Ordinal) && h.Contains("計画", StringComparison.Ordinal)),
                "VI-JA sub-header shows Kế hoạch / 計画");
            var allTexts = mainWs.CellsUsed().Select(c => c.GetString()).ToList();
            Check(allTexts.Any(t => t.Contains("Tổng cộng", StringComparison.Ordinal) && t.Contains("合計", StringComparison.Ordinal)),
                "VI-JA footer shows Tổng cộng / 合計");
            Check(allTexts.Contains("Giảm lỗi · Vỏ A-YY8"), "User-entered Project.Name unchanged in VI-JA export");
            passed += 8;
        }

        return passed;
    }

    public static int RunFixture(ConfigurationDocument config, ProjectDataDocument data, List<Project> projects)
    {
        var result = SummaryTableExcelExporter.ExportDetailed(
            2026, config, data, projects, null, [], null,
            new SummaryExportOptions(Mode: "xlsx", IncludeDocuments: false, IncludeCharts: true));
        using var ms = new MemoryStream(result.Bytes);
        using (var sDoc = SpreadsheetDocument.Open(ms, false))
        {
            var errors = new OpenXmlValidator(FileFormatVersions.Office2019).Validate(sDoc).ToList();
            if (errors.Count > 0)
                throw new Exception($"Fixture OpenXML validation failed ({errors.Count}): {errors[0].Description}");
        }
        ms.Position = 0;
        using var wb = new XLWorkbook(ms);
        var main = wb.Worksheet("Tổng hợp KKV 2026");
        var formulaCount = main.CellsUsed(c => c.HasFormula).Count();
        Check(formulaCount > 20, $"Fixture export produced live Excel formulas ({formulaCount})");
        return 2;
    }

    private static (ConfigurationDocument, ProjectDataDocument, List<Project>) BuildRichScenario()
    {
        var cat = new ProjectCatalogItem { Id = "cat-prod", Kind = "category", Code = "PROD", Label = "Khối sản xuất", SortOrder = 10 };
        var sm1 = new ProjectCatalogItem { Id = "sm-prod", Kind = "strategicMeasure", Code = "SM1", Label = "Nâng cao năng suất", ParentId = cat.Id, SortOrder = 10 };
        var sm2 = new ProjectCatalogItem { Id = "sm-ene", Kind = "strategicMeasure", Code = "SM2", Label = "Tiết kiệm năng lượng", ParentId = cat.Id, SortOrder = 20 };
        var item1 = new ProjectCatalogItem { Id = "it-ng", Kind = "improvementItem", Code = "IT1", Label = "Giảm lỗi", ParentId = sm1.Id, SortOrder = 10 };
        var item2 = new ProjectCatalogItem { Id = "it-air", Kind = "improvementItem", Code = "IT2", Label = "Giảm khí nén", ParentId = sm2.Id, SortOrder = 20 };
        var dept1 = new ProjectCatalogItem { Id = "dept-pd", Kind = "department", Code = "PD", Label = "Sản xuất", SortOrder = 10 };
        var dept2 = new ProjectCatalogItem { Id = "dept-mt", Kind = "department", Code = "MT", Label = "Bảo trì", SortOrder = 20 };

        var projects = new List<Project>
        {
            new()
            {
                Id = "p1", Year = 2026, Name = "Giảm lỗi · Vỏ A-YY8", Owner = "An", TargetName = "Vỏ A-YY8", TargetCode = "VN082311",
                CategoryId = cat.Id, Category = cat, StrategicMeasureId = sm1.Id, StrategicMeasure = sm1,
                ImprovementItemId = item1.Id, ImprovementItem = item1, DepartmentId = dept1.Id, Department = dept1, StartMonth = 1,
                DescriptionJson = """{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Lắp tấm chịu áp"}]}]}"""
            },
            new()
            {
                Id = "p2", Year = 2026, Name = "Tiết kiệm điện · Máy nén khí", Owner = "Bình", TargetName = "Hệ thống khí nén",
                CategoryId = cat.Id, Category = cat, StrategicMeasureId = sm2.Id, StrategicMeasure = sm2,
                ImprovementItemId = item2.Id, ImprovementItem = item2, DepartmentId = dept2.Id, Department = dept2, StartMonth = 1,
                DescriptionJson = """{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Sửa điểm rò khí"}]}]}"""
            },
            new()
            {
                Id = "p3", Year = 2026, Name = "Giảm thời gian kiểm tra CHUTE-GATE LYFFY NAMI từ T4", Owner = "Cường", TargetName = "Dây chuyền mới\nMã dây chuyền 02",
                CategoryId = cat.Id, Category = cat, StrategicMeasureId = sm2.Id, StrategicMeasure = sm2,
                ImprovementItemId = item2.Id, ImprovementItem = item2, DepartmentId = dept2.Id, Department = dept2, StartMonth = 4,
                DescriptionJson = """{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Bắt đầu tháng 4"}]}]}"""
            }
        };

        JsonElement J(object o) => JsonSerializer.SerializeToElement(o, WebJson);

        var config = new ConfigurationDocument
        {
            ProjectCatalogItems = [cat, sm1, sm2, item1, item2, dept1, dept2],
            ProjectInformationFields = ProjectInformationRules.DefaultFields(),
            MonthlyColumns =
            [
                new() { Id = "plan", Role = "plan", Code = "PLAN", Label = "Kế hoạch", SortOrder = 10 },
                new() { Id = "actual", Role = "actual", Code = "ACTUAL", Label = "Thực tế", SortOrder = 20 }
            ],
            SummaryProjectColumns =
            [
                new() { Id = "col-cur", Code = "CUR", Label = "Hiện trạng", Enabled = true, SortOrder = 10 },
                new() { Id = "col-qty", Code = "QTY", Label = "Sản lượng tháng", Enabled = true, SortOrder = 20 },
                new() { Id = "col-price", Code = "PRICE", Label = "Đơn giá", Enabled = true, SortOrder = 30 },
                new() { Id = "col-targetUsd", Code = "TUSD", Label = "Giảm USD/tháng", Enabled = true, SortOrder = 40 }
            ],
            MonthlySummaryMetrics =
            [
                new() { Id = "effectMetric", Code = "EFFECT", Label = "Hiệu quả", Suffix = "USD", DisplayPrecision = 2, Enabled = true, SortOrder = 10 }
            ],
            SummaryColumns =
            [
                new() { Id = "yearTotal", Code = "YEAR_TOTAL", Label = "Tổng năm", Months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], ColumnIds = ["plan", "actual"], Enabled = true, SortOrder = 10 }
            ],
            SummaryRows =
            [
                new() { Id = "total", Code = "total", Label = "Tổng cộng", ShowInMonthlyColumns = true, SummaryColumnIds = ["yearTotal"], Enabled = true, SortOrder = 10 },
                new() { Id = "cumulative", Code = "cumulative", Label = "Lũy kế", ShowInMonthlyColumns = true, SummaryColumnIds = [], Enabled = true, SortOrder = 20 },
                new() { Id = "diffCumulative", Code = "diffCumulative", Label = "Chênh lệch lũy kế", ShowInMonthlyColumns = true, SummaryColumnIds = [], Enabled = true, SortOrder = 30 }
            ],
            SummaryFormulas =
            [
                // Cột Tổng năm
                new()
                {
                    Id = "sf-col-plan", TargetKind = "column", SummaryId = "yearTotal", MetricId = "effectMetric", ColumnId = "plan",
                    Formula = J(new { ast = new { kind = "function", name = "SUM", args = new object[] { new { kind = "metricReference", metricId = "effectMetric", columnId = "plan", period = new { kind = "range", from = 1, to = 12 } } } } })
                },
                new()
                {
                    Id = "sf-col-act", TargetKind = "column", SummaryId = "yearTotal", MetricId = "effectMetric", ColumnId = "actual",
                    Formula = J(new { ast = new { kind = "function", name = "SUM", args = new object[] { new { kind = "metricReference", metricId = "effectMetric", columnId = "actual", period = new { kind = "range", from = 1, to = 12 } } } } })
                },
                // Hàng Tổng cộng
                new()
                {
                    Id = "sf-row-tot-plan", TargetKind = "row", SummaryId = "total", MetricId = "effectMetric", ColumnId = "plan",
                    Formula = J(new { ast = new { kind = "function", name = "SUM", args = new object[] { new { kind = "metricReference", metricId = "effectMetric", columnId = "plan", projectScope = "filtered" } } } })
                },
                new()
                {
                    Id = "sf-row-tot-act", TargetKind = "row", SummaryId = "total", MetricId = "effectMetric", ColumnId = "actual",
                    Formula = J(new { ast = new { kind = "function", name = "SUM", args = new object[] { new { kind = "metricReference", metricId = "effectMetric", columnId = "actual", projectScope = "filtered" } } } })
                },
                // Hàng Lũy kế
                new()
                {
                    Id = "sf-row-cum-plan", TargetKind = "row", SummaryId = "cumulative", MetricId = "effectMetric", ColumnId = "plan",
                    Formula = J(new { ast = new { kind = "function", name = "SUM", args = new object[] { new { kind = "summaryReference", summaryKind = "row", summaryId = "total", metricId = "effectMetric", columnId = "plan", period = new { kind = "ytd" } } } } })
                },
                new()
                {
                    Id = "sf-row-cum-act", TargetKind = "row", SummaryId = "cumulative", MetricId = "effectMetric", ColumnId = "actual",
                    Formula = J(new { ast = new { kind = "function", name = "SUM", args = new object[] { new { kind = "summaryReference", summaryKind = "row", summaryId = "total", metricId = "effectMetric", columnId = "actual", period = new { kind = "ytd" } } } } })
                },
                // Hàng Chênh lệch lũy kế
                new()
                {
                    Id = "sf-row-diff-act", TargetKind = "row", SummaryId = "diffCumulative", MetricId = "effectMetric", ColumnId = "actual",
                    Formula = J(new { ast = new { kind = "binary", @operator = "-", left = new { kind = "summaryReference", summaryKind = "row", summaryId = "cumulative", metricId = "effectMetric", columnId = "actual" }, right = new { kind = "summaryReference", summaryKind = "row", summaryId = "cumulative", metricId = "effectMetric", columnId = "plan" } } })
                }
            ],
            FieldDefinitions =
            [
                new() { Id = "workingDays", Code = "workingDays", Label = "Số ngày làm việc", Scope = "calendar", OwnerType = "system", Suffix = "ngày", DisplayPrecision = 0, SortOrder = 10 },
                new() { Id = "currentRate", Code = "currentRate", Label = "Tỷ lệ hiện trạng", Scope = "project", OwnerType = "library", Suffix = "%", DisplayPrecision = 2, SortOrder = 10 },
                new() { Id = "monthlyQty", Code = "monthlyQty", Label = "Sản lượng tháng", Scope = "project", OwnerType = "library", Suffix = "pcs", DisplayPrecision = 0, SortOrder = 20 },
                new() { Id = "unitPrice", Code = "unitPrice", Label = "Đơn giá", Scope = "project", OwnerType = "library", Suffix = "USD", DisplayPrecision = 2, SortOrder = 30 },
                new()
                {
                    Id = "targetUsd", Code = "targetUsd", Label = "Mục tiêu giảm tháng", Scope = "project", OwnerType = "library", Suffix = "USD", DisplayPrecision = 2, SortOrder = 40,
                    Formula = J(new { ast = new { kind = "binary", @operator = "*", left = new { kind = "fieldReference", fieldId = "unitPrice" }, right = new { kind = "binary", @operator = "*", left = new { kind = "fieldReference", fieldId = "monthlyQty" }, right = new { kind = "binary", @operator = "/", left = new { kind = "fieldReference", fieldId = "currentRate" }, right = new { kind = "literal", value = 100 } } } } })
                },
                // Trường dự án KHÔNG ánh xạ lên Bảng tổng hợp (phải tự xuất vào sheet Tham số tính toán!)
                new() { Id = "elecPrice", Code = "elecPrice", Label = "Đơn giá điện", Scope = "project", OwnerType = "project", OwnerId = "p2", Suffix = "USD/kWh", DisplayPrecision = 3, SortOrder = 50 },
                // Trường tháng của Dự án 1
                new() { Id = "actualQty", Code = "actualQty", Label = "Sản lượng thực tế", Scope = "monthly", OwnerType = "library", Suffix = "pcs", DisplayPrecision = 0, RowIndex = 1, SortOrder = 10 },
                new()
                {
                    Id = "effect", Code = "effect", Label = "Hiệu quả", Scope = "monthly", OwnerType = "library", Suffix = "USD", DisplayPrecision = 2, RowIndex = 2, SortOrder = 20,
                    ColumnFormulas = J(new object[]
                    {
                        new { columnId = "plan", ast = new { kind = "binary", @operator = "*", left = new { kind = "fieldReference", fieldId = "unitPrice" }, right = new { kind = "binary", @operator = "*", left = new { kind = "fieldReference", fieldId = "monthlyQty" }, right = new { kind = "binary", @operator = "/", left = new { kind = "binary", @operator = "-", left = new { kind = "fieldReference", fieldId = "currentRate" }, right = new { kind = "fieldReference", fieldId = "ngRate", columnId = "plan" } }, right = new { kind = "literal", value = 100 } } } } },
                        new { columnId = "actual", ast = new { kind = "binary", @operator = "*", left = new { kind = "fieldReference", fieldId = "actualQty", columnId = "actual" }, right = new { kind = "binary", @operator = "*", left = new { kind = "fieldReference", fieldId = "unitPrice" }, right = new { kind = "binary", @operator = "/", left = new { kind = "binary", @operator = "-", left = new { kind = "fieldReference", fieldId = "currentRate" }, right = new { kind = "fieldReference", fieldId = "ngRate", columnId = "actual" } }, right = new { kind = "literal", value = 100 } } } } }
                    })
                },
                new() { Id = "ngRate", Code = "ngRate", Label = "Tỷ lệ NG", Scope = "monthly", OwnerType = "library", Suffix = "%", DisplayPrecision = 2, RowIndex = 3, SortOrder = 30 },
                // Trường tháng của Dự án 2 (dùng Ngày làm việc + Đơn giá điện chưa ánh xạ!)
                new() { Id = "kwhPerDay", Code = "kwhPerDay", Label = "Điện tiết kiệm/ngày", Scope = "monthly", OwnerType = "project", OwnerId = "p2", Suffix = "kWh/ngày", DisplayPrecision = 1, RowIndex = 1, SortOrder = 10 },
                new()
                {
                    Id = "elecEffect", Code = "elecEffect", Label = "Hiệu quả tiết kiệm điện", Scope = "monthly", OwnerType = "project", OwnerId = "p2", Suffix = "USD", DisplayPrecision = 2, RowIndex = 2, SortOrder = 20,
                    Formula = J(new
                    {
                        ast = new
                        {
                            kind = "binary", @operator = "*",
                            left = new { kind = "binary", @operator = "*", left = new { kind = "fieldReference", fieldId = "kwhPerDay" }, right = new { kind = "fieldReference", fieldId = "workingDays" } },
                            right = new { kind = "fieldReference", fieldId = "elecPrice" }
                        }
                    })
                },
                new() { Id = "p3Effect", Code = "p3Effect", Label = "Hiệu quả khác", Scope = "monthly", OwnerType = "project", OwnerId = "p3", Suffix = "USD", DisplayPrecision = 1, RowIndex = 1, SortOrder = 10 }
            ],
            ProjectFieldConfigs =
            [
                new() { ProjectId = "p1", FieldId = "currentRate", Visible = true, SummaryProjectColumnId = "col-cur", HasSummaryOverride = true },
                new() { ProjectId = "p1", FieldId = "monthlyQty", Visible = true, SummaryProjectColumnId = "col-qty", HasSummaryOverride = true },
                new() { ProjectId = "p1", FieldId = "unitPrice", Visible = true, SummaryProjectColumnId = "col-price", HasSummaryOverride = true },
                new() { ProjectId = "p1", FieldId = "targetUsd", Visible = true, SummaryProjectColumnId = "col-targetUsd", HasSummaryOverride = true },
                // elecPrice của p2 cố tình KHÔNG gán SummaryProjectColumnId -> kiểm chứng sheet Tham số tính toán!
                new() { ProjectId = "p2", FieldId = "elecPrice", Visible = true, SummaryProjectColumnId = null, HasSummaryOverride = true }
            ],
            ProjectMonthlyFieldConfigs =
            [
                new() { ProjectId = "p1", FieldId = "actualQty", Visible = true, AllowedColumnIds = ["actual"] },
                new() { ProjectId = "p1", FieldId = "effect", Visible = true, AllowedColumnIds = ["plan", "actual"], SummaryMetricId = "effectMetric", HasSummaryOverride = true },
                new() { ProjectId = "p1", FieldId = "ngRate", Visible = true, AllowedColumnIds = ["plan", "actual"] },
                new() { ProjectId = "p2", FieldId = "kwhPerDay", Visible = true, AllowedColumnIds = ["plan", "actual"] },
                new() { ProjectId = "p2", FieldId = "elecEffect", Visible = true, AllowedColumnIds = ["plan", "actual"], SummaryMetricId = "effectMetric", HasSummaryOverride = true },
                new() { ProjectId = "p3", FieldId = "p3Effect", Visible = true, AllowedColumnIds = ["plan", "actual"], SummaryMetricId = "effectMetric", HasSummaryOverride = true }
            ]
        };

        var data = new ProjectDataDocument
        {
            CalendarValues = Enumerable.Range(1, 12).Select(m => new CalendarValue
            {
                FieldId = "workingDays", Year = 2026, Month = m, Value = J(m == 2 ? 17 : 24)
            }).ToList(),
            FieldValues =
            [
                new() { ProjectId = "p1", FieldId = "currentRate", Value = J(new { numericValue = 2.4, leftNote = "Trước cải tiến", rightNote = "% lỗi" }) },
                new() { ProjectId = "p1", FieldId = "monthlyQty", Value = J(6000) },
                new() { ProjectId = "p1", FieldId = "unitPrice", Value = J(1.94) },
                new() { ProjectId = "p2", FieldId = "elecPrice", Value = J(new { numericValue = 0.08, rightNote = "USD/kWh" }) }
            ],
            MonthlyValues =
            [
                new() { ProjectId = "p1", FieldId = "actualQty", Year = 2026, Month = 1, ColumnId = "actual", Value = J(7500) },
                new() { ProjectId = "p1", FieldId = "actualQty", Year = 2026, Month = 2, ColumnId = "actual", Value = J(1300) },
                new() { ProjectId = "p1", FieldId = "ngRate", Year = 2026, Month = 1, ColumnId = "plan", Value = J(1.5) },
                new() { ProjectId = "p1", FieldId = "ngRate", Year = 2026, Month = 1, ColumnId = "actual", Value = J(1.0) },
                new() { ProjectId = "p1", FieldId = "ngRate", Year = 2026, Month = 2, ColumnId = "plan", Value = J(1.0) },
                new() { ProjectId = "p2", FieldId = "kwhPerDay", Year = 2026, Month = 1, ColumnId = "plan", Value = J(500) },
                new() { ProjectId = "p2", FieldId = "kwhPerDay", Year = 2026, Month = 1, ColumnId = "actual", Value = J(620) },
                new() { ProjectId = "p2", FieldId = "kwhPerDay", Year = 2026, Month = 2, ColumnId = "plan", Value = J(500) },
                new() { ProjectId = "p2", FieldId = "kwhPerDay", Year = 2026, Month = 2, ColumnId = "actual", Value = J(550) }
            ],
            // Ghi đè công thức riêng chỉ tháng 2 cho Dự án 1 (dùng ROUNDUP)
            FormulaOverrides =
            [
                new()
                {
                    Id = "ov-p1-t2", ProjectId = "p1", FieldId = "effect", ColumnId = "actual", Year = 2026, Months = [2],
                    Formula = J(new
                    {
                        ast = new
                        {
                            kind = "binary", @operator = "*",
                            left = new
                            {
                                kind = "function", name = "ROUNDUP",
                                args = new object[]
                                {
                                    new { kind = "binary", @operator = "/", left = new { kind = "fieldReference", fieldId = "actualQty", columnId = "actual" }, right = new { kind = "literal", value = 640 } },
                                    new { kind = "literal", value = 0 }
                                }
                            },
                            right = new { kind = "fieldReference", fieldId = "unitPrice" }
                        }
                    })
                }
            ]
        };

        return (config, data, projects);
    }

    private static (List<ProjectDocument>, Dictionary<Guid, byte[]>) BuildSampleDocuments(List<Project> projects)
    {
        var bytes = new Dictionary<Guid, byte[]>();

        // 1. PNG image
        var imgId = Guid.NewGuid();
        bytes[imgId] = SamplePngBytes;

        // 2. Word docx
        var docxId = Guid.NewGuid();
        using (var wMem = new MemoryStream())
        {
            using (var wp = WordprocessingDocument.Create(wMem, WordprocessingDocumentType.Document))
            {
                var main = wp.AddMainDocumentPart();
                main.Document = new Word.Document(new Word.Body(
                    new Word.Paragraph(new Word.Run(new Word.Text("Báo cáo cải tiến chi tiết"))),
                    new Word.Table(new Word.TableRow(
                        new Word.TableCell(new Word.Paragraph(new Word.Run(new Word.Text("Trước")))),
                        new Word.TableCell(new Word.Paragraph(new Word.Run(new Word.Text("Sau"))))))));
            }
            bytes[docxId] = wMem.ToArray();
        }

        // 3. Excel xlsx (gồm 1 công thức nội bộ hợp lệ A1*2 và 1 công thức link ngoài [5]Master!A1 có cached value 42)
        var xlsxId = Guid.NewGuid();
        using (var xMem = new MemoryStream())
        {
            using (var wb = new XLWorkbook())
            {
                var sh = wb.AddWorksheet("BangTinhPhu");
                sh.Cell("A1").Value = 15;
                sh.Cell("B1").FormulaA1 = "A1*2";
                sh.Cell("C1").Value = 42;
                wb.SaveAs(xMem, new SaveOptions { EvaluateFormulasBeforeSaving = true });
            }
            // Tiêm công thức trỏ file ngoài [5]Master!A1 vào C1 nhưng giữ nguyên cached value 42
            xMem.Position = 0;
            using (var sd = SpreadsheetDocument.Open(xMem, true))
            {
                var wsPart = sd.WorkbookPart!.WorksheetParts.First();
                var c1 = wsPart.Worksheet.Descendants<S.Cell>().First(c => c.CellReference == "C1");
                c1.InsertBefore(new S.CellFormula("[5]Master!A1"), c1.CellValue);
                wsPart.Worksheet.Save();
            }
            bytes[xlsxId] = xMem.ToArray();
        }

        // 4. PDF file
        var pdfId = Guid.NewGuid();
        bytes[pdfId] = Encoding.ASCII.GetBytes("%PDF-1.4\n% Sample KKV proof PDF\n%%EOF\n");

        var docs = new List<ProjectDocument>
        {
            new()
            {
                Id = imgId, ProjectId = "p1", FileName = "anh-minh-chung.png", ContentType = "image/png",
                Size = bytes[imgId].Length, CreatedAt = DateTimeOffset.UtcNow,
                Links = [new() { Id = Guid.NewGuid(), DocumentId = imgId, FieldId = "effect", Month = 3, ColumnId = "actual" }]
            },
            new()
            {
                Id = docxId, ProjectId = "p1", FileName = "mo-ta.docx", ContentType = ProjectDocumentStorage.WordType,
                Size = bytes[docxId].Length, CreatedAt = DateTimeOffset.UtcNow.AddSeconds(1),
                Links = [new() { Id = Guid.NewGuid(), DocumentId = docxId, FieldId = "unitPrice" }]
            },
            new()
            {
                Id = xlsxId, ProjectId = "p1", FileName = "chi-tiet.xlsx", ContentType = ProjectDocumentStorage.ExcelType,
                Size = bytes[xlsxId].Length, CreatedAt = DateTimeOffset.UtcNow.AddSeconds(2)
            },
            new()
            {
                Id = pdfId, ProjectId = "p2", FileName = "bao-cao.pdf", ContentType = "application/pdf",
                Size = bytes[pdfId].Length, CreatedAt = DateTimeOffset.UtcNow.AddSeconds(3)
            }
        };

        return (docs, bytes);
    }

    private static void Check(bool condition, string label)
    {
        if (!condition) throw new Exception("SummaryExcelExportTests FAILED: " + label);
    }
}
