using System.Drawing;
using System.Globalization;
using ClosedXML.Excel;

namespace backend.Data;

public sealed record WorkbookPreviewDimension(int Index, int Size);
public sealed record WorkbookPreviewCell(
    string Address, string Value, string? Formula, int RowSpan, int ColumnSpan, WorkbookPreviewStyle Style);
public sealed record WorkbookPreviewStyle(
    string? Fill, string? Color, string Font, double FontSize, bool Bold, bool Italic, bool Underline, bool Strikethrough,
    string Align, string VerticalAlign, bool Wrap, int Indent,
    WorkbookPreviewBorder? Top, WorkbookPreviewBorder? Right, WorkbookPreviewBorder? Bottom, WorkbookPreviewBorder? Left);
public sealed record WorkbookPreviewBorder(string Color, string Style, int Width);
public sealed record WorkbookPreview(
    string[] Sheets, string Sheet, int Row, int Column, int LastRow, int LastColumn,
    int EndRow, int EndColumn, int RowPageSize, int ColumnPageSize, bool ShowGridLines,
    WorkbookPreviewDimension[] RowDimensions, WorkbookPreviewDimension[] ColumnDimensions, WorkbookPreviewCell[][] Rows);

public static partial class ProjectDocumentPreviews
{
    public const int WorkbookRowsPerPage = 60;
    public const int WorkbookColumnsPerPage = 24;
    private static readonly CultureInfo WorkbookCulture = CultureInfo.GetCultureInfo("vi-VN");

    public static WorkbookPreview ReadWorkbook(Stream stream, string? requestedSheet, int row, int column)
    {
        using var workbook = new XLWorkbook(stream);
        var sheets = workbook.Worksheets.Where(item => item.Visibility == XLWorksheetVisibility.Visible).ToArray();
        var sheet = requestedSheet == null ? sheets.FirstOrDefault() : sheets.FirstOrDefault(item => item.Name == requestedSheet);
        if (sheet == null) throw new ConfigurationValidationException("Không tìm thấy sheet đang hiển thị trong tệp Excel.");

        // Tính cả phạm vi ô gộp vì dữ liệu chỉ nằm ở ô đầu của vùng.
        var merges = sheet.MergedRanges.Select(range => range.RangeAddress).ToArray();
        var lastRow = Math.Max(sheet.LastRowUsed(XLCellsUsedOptions.Contents)?.RowNumber() ?? 1,
            merges.Select(range => range.LastAddress.RowNumber).DefaultIfEmpty(1).Max());
        var lastColumn = Math.Max(sheet.LastColumnUsed(XLCellsUsedOptions.Contents)?.ColumnNumber() ?? 1,
            merges.Select(range => range.LastAddress.ColumnNumber).DefaultIfEmpty(1).Max());
        row = Math.Clamp(row, 1, lastRow);
        column = Math.Clamp(column, 1, lastColumn);
        var endRow = Math.Min(lastRow, row + WorkbookRowsPerPage - 1);
        var endColumn = Math.Min(lastColumn, column + WorkbookColumnsPerPage - 1);
        var visibleRows = Enumerable.Range(row, endRow - row + 1).Select(sheet.Row).Where(item => !item.IsHidden)
            .Select(item => new WorkbookPreviewDimension(item.RowNumber(), Math.Max(1, (int)Math.Round(item.Height * 96 / 72))))
            .ToArray();
        var visibleColumns = Enumerable.Range(column, endColumn - column + 1).Select(sheet.Column).Where(item => !item.IsHidden)
            .Select(item => new WorkbookPreviewDimension(item.ColumnNumber(), Math.Max(1, (int)Math.Floor(item.Width * 7 + 5))))
            .ToArray();
        var spans = new Dictionary<(int Row, int Column), PreviewSpan>();
        var covered = new HashSet<(int Row, int Column)>();
        foreach (var merge in merges)
        {
            if (merge.LastAddress.RowNumber < row || merge.FirstAddress.RowNumber > endRow ||
                merge.LastAddress.ColumnNumber < column || merge.FirstAddress.ColumnNumber > endColumn) continue;
            var rows = visibleRows.Where(item => item.Index >= merge.FirstAddress.RowNumber && item.Index <= merge.LastAddress.RowNumber).ToArray();
            var columns = visibleColumns.Where(item => item.Index >= merge.FirstAddress.ColumnNumber && item.Index <= merge.LastAddress.ColumnNumber).ToArray();
            if (rows.Length == 0 || columns.Length == 0) continue;
            var first = (rows[0].Index, columns[0].Index);
            spans[first] = new(merge, rows.Length, columns.Length);
            foreach (var mergedRow in rows)
                foreach (var mergedColumn in columns)
                    if ((mergedRow.Index, mergedColumn.Index) != first) covered.Add((mergedRow.Index, mergedColumn.Index));
        }

        // Định dạng giá trị cache bằng kiểu số gốc, tránh tính lại công thức của workbook.
        using var formatter = new XLWorkbook();
        var formatCell = formatter.AddWorksheet("Format").Cell("A1");
        var previewRows = visibleRows.Select(rowHeader =>
            visibleColumns.Where(columnHeader => !covered.Contains((rowHeader.Index, columnHeader.Index)))
                .Select(columnHeader =>
                {
                    var span = spans.GetValueOrDefault((rowHeader.Index, columnHeader.Index));
                    var cell = span == null ? sheet.Cell(rowHeader.Index, columnHeader.Index)
                        : sheet.Cell(span.Range.FirstAddress.RowNumber, span.Range.FirstAddress.ColumnNumber);
                    var endCell = span == null ? cell
                        : sheet.Cell(span.Range.LastAddress.RowNumber, span.Range.LastAddress.ColumnNumber);
                    var value = cell.HasFormula ? cell.CachedValue : cell.Value;
                    if (cell.HasFormula)
                    {
                        formatCell.Value = value;
                        formatCell.Style.NumberFormat = cell.Style.NumberFormat;
                    }
                    return new WorkbookPreviewCell(
                        cell.Address.ColumnLetter + cell.Address.RowNumber,
                        (cell.HasFormula ? formatCell : cell).GetFormattedString(WorkbookCulture),
                        cell.HasFormula ? "=" + cell.FormulaA1.TrimStart('=') : null,
                        span?.Rows ?? 1, span?.Columns ?? 1,
                        ReadStyle(cell.Style, endCell.Style.Border, value.Type, workbook.Theme));
                }).ToArray()).ToArray();
        return new(sheets.Select(item => item.Name).ToArray(), sheet.Name, row, column, lastRow, lastColumn,
            endRow, endColumn, WorkbookRowsPerPage, WorkbookColumnsPerPage,
            sheet.ShowGridLines, visibleRows, visibleColumns, previewRows);
    }

    private sealed record PreviewSpan(IXLRangeAddress Range, int Rows, int Columns);

    private static WorkbookPreviewStyle ReadStyle(IXLStyle style, IXLBorder endBorder, XLDataType type, IXLTheme theme)
    {
        var font = style.Font;
        var alignment = style.Alignment;
        var align = alignment.Horizontal switch
        {
            XLAlignmentHorizontalValues.Right => "right",
            XLAlignmentHorizontalValues.Center or XLAlignmentHorizontalValues.CenterContinuous => "center",
            XLAlignmentHorizontalValues.Justify or XLAlignmentHorizontalValues.Distributed => "justify",
            XLAlignmentHorizontalValues.General => type switch
            {
                XLDataType.Number or XLDataType.DateTime or XLDataType.TimeSpan => "right",
                XLDataType.Boolean or XLDataType.Error => "center",
                _ => "left"
            },
            _ => "left"
        };
        var verticalAlign = alignment.Vertical switch
        {
            XLAlignmentVerticalValues.Top => "start",
            XLAlignmentVerticalValues.Center or XLAlignmentVerticalValues.Justify or XLAlignmentVerticalValues.Distributed => "center",
            _ => "end"
        };
        return new(
            style.Fill.PatternType == XLFillPatternValues.None ? null : PreviewColor(style.Fill.BackgroundColor, theme),
            PreviewColor(font.FontColor, theme), font.FontName, font.FontSize,
            font.Bold, font.Italic, font.Underline != XLFontUnderlineValues.None, font.Strikethrough,
            align, verticalAlign, alignment.WrapText, Math.Max(0, alignment.Indent),
            PreviewBorder(style.Border.TopBorder, style.Border.TopBorderColor, theme),
            PreviewBorder(endBorder.RightBorder, endBorder.RightBorderColor, theme),
            PreviewBorder(endBorder.BottomBorder, endBorder.BottomBorderColor, theme),
            PreviewBorder(style.Border.LeftBorder, style.Border.LeftBorderColor, theme));
    }

    private static WorkbookPreviewBorder? PreviewBorder(XLBorderStyleValues style, XLColor color, IXLTheme theme)
    {
        if (style == XLBorderStyleValues.None) return null;
        var lineStyle = style switch
        {
            XLBorderStyleValues.Dotted or XLBorderStyleValues.Hair => "dotted",
            XLBorderStyleValues.Dashed or XLBorderStyleValues.DashDot or XLBorderStyleValues.DashDotDot or
                XLBorderStyleValues.MediumDashed or XLBorderStyleValues.MediumDashDot or XLBorderStyleValues.MediumDashDotDot or
                XLBorderStyleValues.SlantDashDot => "dashed",
            XLBorderStyleValues.Double => "double",
            _ => "solid"
        };
        var width = lineStyle == "double" ? 3
            : style.ToString().StartsWith("Medium", StringComparison.Ordinal) || style == XLBorderStyleValues.Thick ? 2 : 1;
        return new(PreviewColor(color, theme) ?? "#222222", lineStyle, width);
    }

    private static string? PreviewColor(XLColor color, IXLTheme theme)
    {
        if (!color.HasValue) return null;
        var tint = color.ColorType == XLColorType.Theme ? color.ThemeTint : 0;
        var resolved = color.ColorType switch
        {
            XLColorType.Theme => theme.ResolveThemeColor(color.ThemeColor),
            XLColorType.Indexed => XLColor.IndexedColors.GetValueOrDefault(color.Indexed),
            _ => color
        };
        if (resolved == null || resolved.ColorType != XLColorType.Color || !resolved.HasValue) return null;
        var rgb = resolved.Color;
        if (rgb.A == 0) return null;
        if (tint == 0) return $"#{rgb.R:X2}{rgb.G:X2}{rgb.B:X2}";
        var lightness = rgb.GetBrightness();
        var adjusted = tint < 0 ? lightness * (1 + tint) : lightness * (1 - tint) + tint;
        var chroma = (1 - Math.Abs(2 * adjusted - 1)) * rgb.GetSaturation();
        var hue = rgb.GetHue() / 60;
        var secondary = chroma * (1 - Math.Abs(hue % 2 - 1));
        var (r, g, b) = hue switch
        {
            < 1 => (chroma, secondary, 0d),
            < 2 => (secondary, chroma, 0d),
            < 3 => (0d, chroma, secondary),
            < 4 => (0d, secondary, chroma),
            < 5 => (secondary, 0d, chroma),
            _ => (chroma, 0d, secondary)
        };
        var offset = adjusted - chroma / 2;
        int Channel(double component) => (int)Math.Round(Math.Clamp(component + offset, 0, 1) * 255);
        return $"#{Channel(r):X2}{Channel(g):X2}{Channel(b):X2}";
    }
}
