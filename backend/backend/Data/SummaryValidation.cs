using System.Text.Json;
using backend.Models;

namespace backend.Data;

public static class SummaryValidation
{
    private static void Require(bool condition, string message)
    {
        if (!condition) throw new ConfigurationValidationException(message);
    }
    private static bool Key(string? id) => !string.IsNullOrWhiteSpace(id) && id.Length <= 100 && !id.Contains('|');
    private static bool Unique(IEnumerable<string> ids) { var list = ids.ToList(); return list.Count == list.Distinct().Count(); }
    public static void Validate(ConfigurationDocument d)
    {
        void Definitions(IEnumerable<(string Id, string Code, string Label, double Order)> values)
        {
            var list = values.ToList();
            Require(Unique(list.Select(x => x.Id)) && list.All(x => Key(x.Id) && Key(x.Code) && !string.IsNullOrWhiteSpace(x.Label) && x.Label.Length <= 1000 && double.IsFinite(x.Order)), "ID, mã, tên hoặc thứ tự tổng hợp không hợp lệ.");
        }
        Definitions(d.ColumnGroups.Select(x => (x.Id, x.Code, x.Label, x.SortOrder)));
        Definitions(d.SummaryProjectColumns.Select(x => (x.Id, x.Code, x.Label, x.SortOrder)));
        Definitions(d.MonthlySummaryMetrics.Select(x => (x.Id, x.Code, x.Label, x.SortOrder)));
        Definitions(d.SummaryColumns.Select(x => (x.Id, x.Code, x.Label, x.SortOrder)));
        Definitions(d.SummaryRows.Select(x => (x.Id, x.Code, x.Label, x.SortOrder)));
        var groups = d.ColumnGroups.Select(x => x.Id).ToHashSet();
        var projectColumns = d.SummaryProjectColumns.Select(x => x.Id).ToHashSet();
        var columns = d.MonthlyColumns.Select(x => x.Id).ToHashSet();
        var metrics = d.MonthlySummaryMetrics.Select(x => x.Id).ToHashSet();
        var summaries = d.SummaryColumns.Select(x => x.Id).ToHashSet();
        var rows = d.SummaryRows.Select(x => x.Id).ToHashSet();
        var calendarFieldIds = d.FieldDefinitions
            .Where(x => x.DeletedAt == null && x.Scope == "calendar")
            .Select(x => x.Id)
            .ToHashSet();
        Require(d.SummaryProjectColumns.All(x => x.ColumnType is "standalone" or "child" && (x.ParentId == null || groups.Contains(x.ParentId)) && (x.Width == null || double.IsFinite(x.Width.Value) && x.Width > 0)), "Nhóm hoặc độ rộng cột tổng hợp không hợp lệ.");
        Require(d.MonthlySummaryMetrics.All(x => new[] { "Number", "Text", "Boolean", "Date" }.Contains(x.SemanticType) && new[] { "number", "text", "richText", "date", "badge", "progress" }.Contains(x.DisplayMode) && (x.DisplayPrecision == null || x.DisplayPrecision is >= 0 and <= 20)), "Kiểu chỉ tiêu tổng hợp không hợp lệ.");
        Require(d.SummaryColumns.All(x => x.Role is null or "annual" && (!x.SingleColumn || x.ColumnIds.Count == 1) && x.Months.Count > 0 && x.Months.Distinct().Count() == x.Months.Count && x.Months.All(m => m is >= 1 and <= 12) && Unique(x.ColumnIds) && x.ColumnIds.All(columns.Contains)), "Phạm vi tháng hoặc cột tổng hợp không hợp lệ.");
        Require(d.SummaryColumns.Count(x => x.Role == "annual") <= 1, "Vai trò tổng năm bị trùng.");
        Require(d.SummaryRows.All(x => Unique(x.SummaryColumnIds) && x.SummaryColumnIds.All(summaries.Contains)), "Dòng tổng hợp tham chiếu cột không tồn tại.");
        Require(d.ProjectFieldConfigs.All(x => x.SummaryProjectColumnId == null || projectColumns.Contains(x.SummaryProjectColumnId)) && d.ProjectFieldTemplates.All(t => t.ProjectFields.All(x => x.SummaryProjectColumnId == null || projectColumns.Contains(x.SummaryProjectColumnId))), "Ánh xạ cột chỉ tiêu dự án không tồn tại.");
        Require(d.ProjectMonthlyFieldConfigs.All(x => x.SummaryMetricId == null || metrics.Contains(x.SummaryMetricId)) && d.ProjectFieldTemplates.All(t => t.Fields.All(x => x.SummaryMetricId == null || metrics.Contains(x.SummaryMetricId))), "Ánh xạ chỉ tiêu tháng không tồn tại.");
        Require(Unique(d.SummaryFormulas.Select(x => x.Id)) && Unique(d.SummaryFormulas.Select(x => $"{x.TargetKind}|{x.SummaryId}|{x.MetricId}|{x.ColumnId}|{x.ProjectId ?? ""}")), "Công thức tổng hợp bị trùng.");
        foreach (var f in d.SummaryFormulas)
        {
            Require(f.ProjectId == null || (f.TargetKind == "column" && Key(f.ProjectId)), "Công thức tổng hợp riêng theo dự án chỉ áp dụng cho cột tổng hợp.");
            Require(Key(f.Id) && metrics.Contains(f.MetricId) && columns.Contains(f.ColumnId) && (f.TargetKind == "row" ? rows.Contains(f.SummaryId) : f.TargetKind == "column" && summaries.Contains(f.SummaryId)), "Đích công thức tổng hợp không tồn tại.");
            Require(f.Formula.ValueKind == JsonValueKind.Object && f.Formula.TryGetProperty("ast", out _), "Công thức tổng hợp thiếu AST.");
            CheckAst(f.Formula.GetProperty("ast"), 0, allowFieldReference: f.ProjectId != null);
        }
        void CheckPeriod(JsonElement ast)
        {
            if (!ast.TryGetProperty("period", out var period)) return;
            Require(period.ValueKind == JsonValueKind.Object && period.TryGetProperty("kind", out var periodKind) && periodKind.ValueKind == JsonValueKind.String, "Phạm vi tháng không hợp lệ.");
            var p = period.GetProperty("kind").GetString();
            bool Int(string name, int min, int max) => period.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var n) && n >= min && n <= max;
            Require(p switch {
                "current" or "previous" or "next" or "even" or "odd" or "ytd" => true,
                "offset" => Int("amount", -12, 12), "specific" => Int("month", 1, 12),
                "range" => Int("from", 1, 12) && Int("to", 1, 12) && period.GetProperty("from").GetInt32() <= period.GetProperty("to").GetInt32(),
                "selected" => period.TryGetProperty("months", out var ms) && ms.ValueKind == JsonValueKind.Array && ms.GetArrayLength() is > 0 and <= 12 && ms.EnumerateArray().All(v => v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var n) && n is >= 1 and <= 12),
                _ => false }, "Phạm vi tháng không hợp lệ.");
        }
        void CheckAst(JsonElement ast, int depth, bool allowFieldReference)
        {
            Require(depth <= 100 && ast.ValueKind == JsonValueKind.Object, "Cấu trúc công thức tổng hợp không hợp lệ.");
            string? Text(string name) => ast.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
            var kind = Text("kind");
            if (kind == "fieldReference")
            {
                var fieldId = Text("fieldId") ?? "";
                var isCalendar = calendarFieldIds.Contains(fieldId);
                Require(allowFieldReference || isCalendar, "Chỉ trường lịch làm việc hoặc công thức cột tổng hợp riêng theo dự án mới được tham chiếu trực tiếp fieldReference.");
                Require(Key(fieldId) && (Text("columnId") == null || columns.Contains(Text("columnId")!)), "Công thức tổng hợp tham chiếu trường hoặc cột không tồn tại.");
                Require(Text("projectScope") is null or "current", "Công thức tổng hợp riêng chỉ tham chiếu trường trong chính dự án đó.");
                CheckPeriod(ast);
            }
            else if (kind == "projectColumnReference")
            {
                Require(projectColumns.Contains(Text("projectColumnId") ?? ""), "Công thức tổng hợp tham chiếu cột thông tin dự án không tồn tại.");
                Require(Text("projectScope") is null or "current" or "all" or "filtered", "Phạm vi dự án không hợp lệ.");
            }
            else if (kind is "metricReference" or "summaryReference")
            {
                Require(metrics.Contains(Text("metricId") ?? "") && (Text("columnId") == null || columns.Contains(Text("columnId")!)), "Công thức tổng hợp tham chiếu chỉ tiêu hoặc cột không tồn tại.");
                Require(Text("projectScope") is null or "current" or "all" or "filtered", "Phạm vi dự án không hợp lệ.");
                if (kind == "summaryReference") Require(Text("summaryKind") == "row" ? rows.Contains(Text("summaryId") ?? "") : Text("summaryKind") == "column" && summaries.Contains(Text("summaryId") ?? ""), "Công thức tham chiếu dòng/cột tổng hợp không tồn tại.");
                CheckPeriod(ast);
            }
            else if (kind == "binary")
            {
                Require(ast.TryGetProperty("left", out _) && ast.TryGetProperty("right", out _), "Biểu thức thiếu toán hạng.");
                CheckAst(ast.GetProperty("left"), depth + 1, allowFieldReference); CheckAst(ast.GetProperty("right"), depth + 1, allowFieldReference);
            }
            else if (kind == "function")
            {
                Require(ast.TryGetProperty("args", out var args) && args.ValueKind == JsonValueKind.Array, "Hàm thiếu đối số.");
                foreach (var arg in ast.GetProperty("args").EnumerateArray()) CheckAst(arg, depth + 1, allowFieldReference);
            }
            else Require(kind == "literal" && ast.TryGetProperty("value", out _), "Công thức tổng hợp chỉ nhận tham chiếu chỉ tiêu hoặc dòng/cột tổng hợp.");
        }
    }
}
