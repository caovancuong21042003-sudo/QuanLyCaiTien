using System.Globalization;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using A = DocumentFormat.OpenXml.Drawing;
using C = DocumentFormat.OpenXml.Drawing.Charts;
using S = DocumentFormat.OpenXml.Spreadsheet;
using Xdr = DocumentFormat.OpenXml.Drawing.Spreadsheet;

namespace backend.Data;

internal sealed record ExcelChartSeriesSpec(string TitleFormula, string ValuesFormula, string HexColor);

internal sealed record ExcelComboChartSpec(
    string SheetName,
    string ChartTitle,
    string CategoryFormula,
    List<ExcelChartSeriesSpec> BarSeries,
    List<ExcelChartSeriesSpec> LineSeries,
    int FromCol,
    int FromRow,
    int ToCol,
    int ToRow,
    string ChartKind = "combo",
    bool Stacked = false,
    bool UseSecondaryAxis = true,
    string EditingLanguage = "vi-VN");

/// <summary>
/// Hậu xử lý OpenXML trên tệp .xlsx do ClosedXML sinh ra:
/// 1) Bật fullCalcOnLoad để Excel luôn tự tính lại công thức sống khi mở.
/// 2) Ghi sẵn giá trị cache (&lt;v&gt;) tính từ máy chủ để Google Sheets / trình xem trước hiện đúng số ngay lập tức.
/// 3) Chèn biểu đồ Native Excel (Combo Chart Cột + Đường 2 trục) vào sheet Biểu đồ.
/// </summary>
internal static class ExcelChartPostProcessor
{
    public static byte[] Apply(
        byte[] xlsxBytes,
        IReadOnlyDictionary<string, Dictionary<string, object?>> cachedValuesBySheet,
        IReadOnlyList<ExcelComboChartSpec> charts)
    {
        using var stream = new MemoryStream();
        stream.Write(xlsxBytes, 0, xlsxBytes.Length);
        stream.Position = 0;

        using (var doc = SpreadsheetDocument.Open(stream, true))
        {
            var wbPart = doc.WorkbookPart;
            if (wbPart?.Workbook == null) return xlsxBytes;

            // 1. Bật FullCalculationOnLoad = true
            var calcProps = wbPart.Workbook.CalculationProperties;
            if (calcProps == null)
            {
                calcProps = new S.CalculationProperties { CalculationId = 191029U };
                wbPart.Workbook.Append(calcProps);
            }
            calcProps.FullCalculationOnLoad = true;

            var sheets = wbPart.Workbook.Sheets?.Elements<S.Sheet>().ToList() ?? [];

            // 2. Ghi cached value cho các ô công thức
            foreach (var (sheetName, cellMap) in cachedValuesBySheet)
            {
                if (cellMap.Count == 0) continue;
                var sheet = sheets.FirstOrDefault(s => string.Equals(s.Name?.Value, sheetName, StringComparison.Ordinal));
                if (sheet?.Id?.Value == null) continue;
                if (wbPart.GetPartById(sheet.Id.Value) is not WorksheetPart wsPart) continue;
                var sheetData = wsPart.Worksheet.GetFirstChild<S.SheetData>();
                if (sheetData == null) continue;

                foreach (var cell in sheetData.Descendants<S.Cell>())
                {
                    var reference = cell.CellReference?.Value;
                    if (reference == null || cell.CellFormula == null) continue;
                    if (!cellMap.TryGetValue(reference, out var val) || val == null) continue;

                    cell.CellValue?.Remove();
                    if (val is double d && double.IsFinite(d))
                    {
                        if (d == 0) d = 0;
                        cell.DataType = null;
                        cell.InsertAfter(new S.CellValue(d.ToString("G17", CultureInfo.InvariantCulture)), cell.CellFormula);
                    }
                    else if (val is bool b)
                    {
                        cell.DataType = S.CellValues.Boolean;
                        cell.InsertAfter(new S.CellValue(b ? "1" : "0"), cell.CellFormula);
                    }
                    else if (val is string text)
                    {
                        cell.DataType = S.CellValues.String;
                        cell.InsertAfter(new S.CellValue(text), cell.CellFormula);
                    }
                }
                wsPart.Worksheet.Save();
            }

            // 3. Chèn Native Excel Combo Chart
            foreach (var spec in charts)
            {
                if (spec.BarSeries.Count == 0 && spec.LineSeries.Count == 0) continue;
                var sheet = sheets.FirstOrDefault(s => string.Equals(s.Name?.Value, spec.SheetName, StringComparison.Ordinal));
                if (sheet?.Id?.Value == null) continue;
                if (wbPart.GetPartById(sheet.Id.Value) is not WorksheetPart wsPart) continue;
                InjectComboChart(wsPart, spec);
                wsPart.Worksheet.Save();
            }

            wbPart.Workbook.Save();
        }

        return stream.ToArray();
    }

    private static void InjectComboChart(WorksheetPart wsPart, ExcelComboChartSpec spec)
    {
        var drawingsPart = wsPart.DrawingsPart ?? wsPart.AddNewPart<DrawingsPart>();
        if (drawingsPart.WorksheetDrawing == null)
            drawingsPart.WorksheetDrawing = new Xdr.WorksheetDrawing();

        var existingDrawingRef = wsPart.Worksheet.GetFirstChild<S.Drawing>();
        if (existingDrawingRef == null)
        {
            var drawingRef = new S.Drawing { Id = wsPart.GetIdOfPart(drawingsPart) };
            var insertBefore = wsPart.Worksheet.ChildElements.FirstOrDefault(el =>
                el is S.LegacyDrawing or S.LegacyDrawingHeaderFooter or S.Picture or S.OleObjects or S.Controls or S.WebPublishItems or S.TableParts or S.WorksheetExtensionList);
            if (insertBefore != null)
                wsPart.Worksheet.InsertBefore(drawingRef, insertBefore);
            else
                wsPart.Worksheet.Append(drawingRef);
        }

        var chartPart = drawingsPart.AddNewPart<ChartPart>();
        chartPart.ChartSpace = BuildComboChartSpace(spec);
        chartPart.ChartSpace.Save();

        var chartRelId = drawingsPart.GetIdOfPart(chartPart);
        var nextId = (uint)(drawingsPart.WorksheetDrawing.Elements<Xdr.TwoCellAnchor>().Count() + 10);

        var anchor = new Xdr.TwoCellAnchor(
            new Xdr.FromMarker(
                new Xdr.ColumnId(spec.FromCol.ToString(CultureInfo.InvariantCulture)),
                new Xdr.ColumnOffset("0"),
                new Xdr.RowId(spec.FromRow.ToString(CultureInfo.InvariantCulture)),
                new Xdr.RowOffset("0")),
            new Xdr.ToMarker(
                new Xdr.ColumnId(spec.ToCol.ToString(CultureInfo.InvariantCulture)),
                new Xdr.ColumnOffset("0"),
                new Xdr.RowId(spec.ToRow.ToString(CultureInfo.InvariantCulture)),
                new Xdr.RowOffset("0")),
            new Xdr.GraphicFrame(
                new Xdr.NonVisualGraphicFrameProperties(
                    new Xdr.NonVisualDrawingProperties { Id = nextId, Name = $"Chart {nextId}" },
                    new Xdr.NonVisualGraphicFrameDrawingProperties()),
                new Xdr.Transform(
                    new A.Offset { X = 0L, Y = 0L },
                    new A.Extents { Cx = 0L, Cy = 0L }),
                new A.Graphic(
                    new A.GraphicData(
                        new C.ChartReference { Id = chartRelId })
                    { Uri = "http://schemas.openxmlformats.org/drawingml/2006/chart" }))
            { Macro = "" },
            new Xdr.ClientData());

        drawingsPart.WorksheetDrawing.Append(anchor);
        drawingsPart.WorksheetDrawing.Save();
    }

    private static C.ChartSpace BuildComboChartSpace(ExcelComboChartSpec spec)
    {
        if (spec.ChartKind is "pie" or "doughnut")
            return BuildPieOrDoughnutChartSpace(spec);

        const uint primaryCatAxisId = 48650112U;
        const uint secondaryCatAxisId = 48650113U;
        const uint primaryValAxisId = 48672768U;
        const uint secondaryValAxisId = 48672769U;
        var isHorizontal = spec.ChartKind == "horizontalBar";
        var hasBars = spec.BarSeries.Count > 0;
        var hasLines = !isHorizontal && spec.LineSeries.Count > 0;
        var useSecondaryAxis = spec.UseSecondaryAxis && hasBars && hasLines;
        var chartLang = string.IsNullOrWhiteSpace(spec.EditingLanguage) ? "vi-VN" : spec.EditingLanguage;
        var lineCatAxisId = useSecondaryAxis ? secondaryCatAxisId : primaryCatAxisId;
        var lineValAxisId = useSecondaryAxis ? secondaryValAxisId : primaryValAxisId;

        var plotArea = new C.PlotArea(new C.Layout());
        uint seriesIndex = 0;

        if (hasBars)
        {
            var barChart = new C.BarChart(
                new C.BarDirection
                {
                    Val = isHorizontal ? C.BarDirectionValues.Bar : C.BarDirectionValues.Column
                },
                new C.BarGrouping
                {
                    Val = spec.Stacked ? C.BarGroupingValues.Stacked : C.BarGroupingValues.Clustered
                },
                new C.VaryColors { Val = false });

            foreach (var s in spec.BarSeries)
            {
                barChart.Append(new C.BarChartSeries(
                    new C.Index { Val = seriesIndex },
                    new C.Order { Val = seriesIndex },
                    new C.SeriesText(new C.StringReference(new C.Formula(s.TitleFormula))),
                    new C.ChartShapeProperties(new A.SolidFill(new A.RgbColorModelHex { Val = NormalizeHex(s.HexColor) })),
                    new C.InvertIfNegative { Val = false },
                    new C.CategoryAxisData(new C.StringReference(new C.Formula(spec.CategoryFormula))),
                    new C.Values(new C.NumberReference(new C.Formula(s.ValuesFormula)))));
                seriesIndex++;
            }

            barChart.Append(new C.GapWidth { Val = 110 });
            barChart.Append(new C.Overlap { Val = spec.Stacked ? (sbyte)100 : (sbyte)-10 });
            barChart.Append(new C.AxisId { Val = primaryCatAxisId });
            barChart.Append(new C.AxisId { Val = primaryValAxisId });
            plotArea.Append(barChart);
        }

        if (hasLines)
        {
            var lineChart = new C.LineChart(
                new C.Grouping { Val = C.GroupingValues.Standard },
                new C.VaryColors { Val = false });

            foreach (var s in spec.LineSeries)
            {
                var hex = NormalizeHex(s.HexColor);
                lineChart.Append(new C.LineChartSeries(
                    new C.Index { Val = seriesIndex },
                    new C.Order { Val = seriesIndex },
                    new C.SeriesText(new C.StringReference(new C.Formula(s.TitleFormula))),
                    new C.ChartShapeProperties(
                        new A.Outline(new A.SolidFill(new A.RgbColorModelHex { Val = hex })) { Width = 28575 }),
                    new C.Marker(
                        new C.Symbol { Val = C.MarkerStyleValues.Circle },
                        new C.Size { Val = 5 },
                        new C.ChartShapeProperties(
                            new A.SolidFill(new A.RgbColorModelHex { Val = hex }),
                            new A.Outline(new A.SolidFill(new A.RgbColorModelHex { Val = "FFFFFF" })) { Width = 9525 })),
                    new C.CategoryAxisData(new C.StringReference(new C.Formula(spec.CategoryFormula))),
                    new C.Values(new C.NumberReference(new C.Formula(s.ValuesFormula))),
                    new C.Smooth { Val = false }));
                seriesIndex++;
            }

            lineChart.Append(new C.ShowMarker { Val = true });
            lineChart.Append(new C.AxisId { Val = lineCatAxisId });
            lineChart.Append(new C.AxisId { Val = lineValAxisId });
            plotArea.Append(lineChart);
        }

        // Trục danh mục chính (dưới với cột đứng, trái với cột ngang)
        plotArea.Append(new C.CategoryAxis(
            new C.AxisId { Val = primaryCatAxisId },
            new C.Scaling(new C.Orientation
            {
                Val = isHorizontal ? C.OrientationValues.MaxMin : C.OrientationValues.MinMax
            }),
            new C.Delete { Val = false },
            new C.AxisPosition { Val = isHorizontal ? C.AxisPositionValues.Left : C.AxisPositionValues.Bottom },
            new C.MajorTickMark { Val = C.TickMarkValues.None },
            new C.MinorTickMark { Val = C.TickMarkValues.None },
            new C.TickLabelPosition { Val = C.TickLabelPositionValues.NextTo },
            new C.ChartShapeProperties(
                new A.Outline(new A.SolidFill(new A.RgbColorModelHex { Val = "CBD5E1" })) { Width = 9525 }),
            new C.CrossingAxis { Val = primaryValAxisId },
            new C.Crosses { Val = C.CrossesValues.AutoZero },
            new C.AutoLabeled { Val = true },
            new C.LabelAlignment { Val = C.LabelAlignmentValues.Center },
            new C.LabelOffset { Val = 100 }));

        // Trục giá trị chính (trái với cột đứng, dưới với cột ngang)
        plotArea.Append(new C.ValueAxis(
            new C.AxisId { Val = primaryValAxisId },
            new C.Scaling(new C.Orientation { Val = C.OrientationValues.MinMax }),
            new C.Delete { Val = false },
            new C.AxisPosition { Val = isHorizontal ? C.AxisPositionValues.Bottom : C.AxisPositionValues.Left },
            new C.MajorGridlines(
                new C.ChartShapeProperties(
                    new A.Outline(new A.SolidFill(new A.RgbColorModelHex { Val = "E2E8F0" })) { Width = 9525 })),
            new C.NumberingFormat { FormatCode = "#,##0", SourceLinked = false },
            new C.MajorTickMark { Val = C.TickMarkValues.None },
            new C.MinorTickMark { Val = C.TickMarkValues.None },
            new C.TickLabelPosition { Val = C.TickLabelPositionValues.NextTo },
            new C.ChartShapeProperties(new A.Outline(new A.NoFill())),
            new C.CrossingAxis { Val = primaryCatAxisId },
            new C.Crosses { Val = C.CrossesValues.AutoZero },
            new C.CrossBetween { Val = C.CrossBetweenValues.Between }));

        // Cặp trục phụ (bên phải - giá trị lũy kế) theo đúng chuẩn Combo Chart của Excel
        if (useSecondaryAxis)
        {
            plotArea.Append(new C.CategoryAxis(
                new C.AxisId { Val = secondaryCatAxisId },
                new C.Scaling(new C.Orientation { Val = C.OrientationValues.MinMax }),
                new C.Delete { Val = true },
                new C.AxisPosition { Val = C.AxisPositionValues.Top },
                new C.MajorTickMark { Val = C.TickMarkValues.None },
                new C.MinorTickMark { Val = C.TickMarkValues.None },
                new C.TickLabelPosition { Val = C.TickLabelPositionValues.NextTo },
                new C.CrossingAxis { Val = secondaryValAxisId },
                new C.Crosses { Val = C.CrossesValues.Maximum },
                new C.AutoLabeled { Val = true },
                new C.LabelAlignment { Val = C.LabelAlignmentValues.Center },
                new C.LabelOffset { Val = 100 }));

            plotArea.Append(new C.ValueAxis(
                new C.AxisId { Val = secondaryValAxisId },
                new C.Scaling(new C.Orientation { Val = C.OrientationValues.MinMax }),
                new C.Delete { Val = false },
                new C.AxisPosition { Val = C.AxisPositionValues.Right },
                new C.NumberingFormat { FormatCode = "#,##0", SourceLinked = false },
                new C.MajorTickMark { Val = C.TickMarkValues.None },
                new C.MinorTickMark { Val = C.TickMarkValues.None },
                new C.TickLabelPosition { Val = C.TickLabelPositionValues.NextTo },
                new C.ChartShapeProperties(new A.Outline(new A.NoFill())),
                new C.CrossingAxis { Val = secondaryCatAxisId },
                new C.Crosses { Val = C.CrossesValues.Maximum },
                new C.CrossBetween { Val = C.CrossBetweenValues.Between }));
        }

        var chart = new C.Chart(
            new C.Title(
                new C.ChartText(
                    new C.RichText(
                        new A.BodyProperties(),
                        new A.ListStyle(),
                        new A.Paragraph(
                            new A.ParagraphProperties(new A.DefaultRunProperties()),
                            new A.Run(
                                new A.RunProperties { Language = chartLang, FontSize = 1350, Bold = true },
                                new A.Text(spec.ChartTitle))))),
                new C.Overlay { Val = false }),
            new C.AutoTitleDeleted { Val = false },
            plotArea,
            new C.Legend(
                new C.LegendPosition { Val = C.LegendPositionValues.Top },
                new C.Overlay { Val = false }),
            new C.PlotVisibleOnly { Val = true },
            new C.DisplayBlanksAs { Val = C.DisplayBlanksAsValues.Gap });

        return new C.ChartSpace(
            new C.EditingLanguage { Val = chartLang },
            new C.RoundedCorners { Val = false },
            chart);
    }

    private static C.ChartSpace BuildPieOrDoughnutChartSpace(ExcelComboChartSpec spec)
    {
        var chartLang = string.IsNullOrWhiteSpace(spec.EditingLanguage) ? "vi-VN" : spec.EditingLanguage;
        var primarySeries = spec.BarSeries.FirstOrDefault() ?? spec.LineSeries.FirstOrDefault()!;
        var pieSeries = new C.PieChartSeries(
            new C.Index { Val = 0U },
            new C.Order { Val = 0U },
            new C.SeriesText(new C.StringReference(new C.Formula(primarySeries.TitleFormula))),
            new C.CategoryAxisData(new C.StringReference(new C.Formula(spec.CategoryFormula))),
            new C.Values(new C.NumberReference(new C.Formula(primarySeries.ValuesFormula))));

        var dataLabels = new C.DataLabels(
            new C.ShowLegendKey { Val = false },
            new C.ShowValue { Val = false },
            new C.ShowCategoryName { Val = false },
            new C.ShowSeriesName { Val = false },
            new C.ShowPercent { Val = true },
            new C.ShowBubbleSize { Val = false });

        OpenXmlElement chartElement = spec.ChartKind == "doughnut"
            ? new C.DoughnutChart(
                new C.VaryColors { Val = true },
                pieSeries,
                dataLabels,
                new C.FirstSliceAngle { Val = 0 },
                new C.HoleSize { Val = 55 })
            : new C.PieChart(
                new C.VaryColors { Val = true },
                pieSeries,
                dataLabels,
                new C.FirstSliceAngle { Val = 0 });

        var plotArea = new C.PlotArea(new C.Layout(), chartElement);
        var chart = new C.Chart(
            new C.Title(
                new C.ChartText(
                    new C.RichText(
                        new A.BodyProperties(),
                        new A.ListStyle(),
                        new A.Paragraph(
                            new A.ParagraphProperties(new A.DefaultRunProperties()),
                            new A.Run(
                                new A.RunProperties { Language = chartLang, FontSize = 1350, Bold = true },
                                new A.Text(spec.ChartTitle))))),
                new C.Overlay { Val = false }),
            new C.AutoTitleDeleted { Val = false },
            plotArea,
            new C.Legend(
                new C.LegendPosition { Val = C.LegendPositionValues.Right },
                new C.Overlay { Val = false }),
            new C.PlotVisibleOnly { Val = true });

        return new C.ChartSpace(
            new C.EditingLanguage { Val = chartLang },
            new C.RoundedCorners { Val = false },
            chart);
    }

    private static string NormalizeHex(string? hex)
    {
        var cleaned = (hex ?? "").Trim().TrimStart('#');
        return cleaned.Length == 6 ? cleaned.ToUpperInvariant() : "135D66";
    }
}
