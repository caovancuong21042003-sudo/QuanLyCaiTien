using backend.Models;

namespace backend.Data;

public static class ChartValidation
{
    private static void Require(bool valid, string message)
    {
        if (!valid) throw new ConfigurationValidationException(message);
    }
    private static bool Key(string? value) => !string.IsNullOrWhiteSpace(value) && value.Length <= 100;
    private static bool OneOf(string? value, params string?[] options) => options.Contains(value);
    public static void Validate(ConfigurationDocument document)
    {
        var charts = document.ChartDefinitions;
        Require(charts.Count <= 1000 && charts.Select(x => x.Id).Distinct().Count() == charts.Count, "ID biểu đồ bị trùng hoặc vượt giới hạn.");
        var columns = document.MonthlyColumns.Select(x => x.Id).ToHashSet();
        var metrics = document.MonthlySummaryMetrics.ToDictionary(x => x.Id);
        var fields = document.FieldDefinitions.ToDictionary(x => x.Id);
        var rows = document.SummaryRows.Select(x => x.Id).ToHashSet();
        var summaries = document.SummaryColumns.Select(x => x.Id).ToHashSet();
        foreach (var chart in charts)
        {
            Require(Key(chart.Id) && !string.IsNullOrWhiteSpace(chart.Name) && chart.Name.Length <= 300 && (chart.Description?.Length ?? 0) <= 4000 && double.IsFinite(chart.SortOrder), "Tên hoặc thứ tự biểu đồ không hợp lệ.");
            Require(OneOf(chart.DashboardScope, null, "summary", "project") && OneOf(chart.CategoryAxis, "month", "project") && OneOf(chart.Presentation, null, "cartesian", "pie", "donut") && OneOf(chart.FilterScope, "followPageFilters", "allProjects") && OneOf(chart.Size, "half", "full") && OneOf(chart.Height, "small", "medium", "large"), "Kiểu biểu đồ không hợp lệ.");
            Require(OneOf(chart.Orientation, null, "vertical", "horizontal", "auto") && OneOf(chart.CategorySort, null, "source", "valueDesc", "valueAsc") && OneOf(chart.ColumnMode, null, "grouped", "stacked") && (chart.TopN == null || chart.TopN is > 0 and <= 10000), "Cách hiển thị biểu đồ không hợp lệ.");
            Require(chart.Series.Count is > 0 and <= 100 && chart.Series.Select(x => x.Id).Distinct().Count() == chart.Series.Count, "Chuỗi biểu đồ trống, trùng ID hoặc vượt giới hạn.");
            foreach (var series in chart.Series)
            {
                Require(Key(series.Id) && !string.IsNullOrWhiteSpace(series.Label) && series.Label.Length <= 300 && !string.IsNullOrWhiteSpace(series.Color) && series.Color.Length <= 40 && OneOf(series.Renderer, "column", "line", "area", "scatter") && OneOf(series.ValueAxis, "left", "right"), "Chuỗi biểu đồ không hợp lệ.");
                Require(columns.Contains(series.ColumnId) && (series.Month == null || series.Month is >= 1 and <= 12), "Chuỗi biểu đồ tham chiếu tháng/cột không tồn tại.");
                Require(series.FieldId == null || fields.ContainsKey(series.FieldId), "Biểu đồ tham chiếu trường không tồn tại.");
                Require(series.MetricId == null || metrics.ContainsKey(series.MetricId), "Biểu đồ tham chiếu chỉ tiêu không tồn tại.");
                Require(series.SummaryRowId == null || rows.Contains(series.SummaryRowId), "Biểu đồ tham chiếu dòng tổng hợp không tồn tại.");
                Require(series.SummaryColumnId == null || summaries.Contains(series.SummaryColumnId), "Biểu đồ tham chiếu cột tổng hợp không tồn tại.");
                if (series.SourceKind == "monthlyField")
                    Require(chart.DashboardScope == "project" && series.FieldId != null && fields.TryGetValue(series.FieldId, out var field) && field.Scope == "monthly" && field.SemanticType == "Number", "Nguồn field của biểu đồ phải là chỉ tiêu tháng dạng số trong màn dự án.");
                else
                {
                    Require(series.MetricId != null && metrics.TryGetValue(series.MetricId, out var metric) && metric.SemanticType == "Number", "Biểu đồ phải dùng chỉ tiêu tổng hợp dạng số.");
                    Require(series.SourceKind switch {
                        "summaryMetric" => true,
                        "summaryRow" => series.SummaryRowId != null,
                        "summaryColumn" => series.SummaryColumnId != null && chart.CategoryAxis == "project",
                        _ => false }, "Nguồn dữ liệu biểu đồ không hợp lệ.");
                }
            }
        }
    }
}
