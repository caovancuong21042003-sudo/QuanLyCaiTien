using System.Text.Json;

namespace backend.Models;

public sealed class SummaryProjectColumn
{
    public string Id { get; set; } = "";
    public string Code { get; set; } = "";
    public string Label { get; set; } = "";
    public string? ParentId { get; set; }
    public string ColumnType { get; set; } = "standalone";
    public double SortOrder { get; set; }
    public double? Width { get; set; }
    public bool Enabled { get; set; }
}
public sealed class ColumnGroup
{
    public string Id { get; set; } = "";
    public string Code { get; set; } = "";
    public string Label { get; set; } = "";
    public double SortOrder { get; set; }
}
public sealed class SummaryMetric
{
    public string Id { get; set; } = "";
    public string Code { get; set; } = "";
    public string Label { get; set; } = "";
    public string SemanticType { get; set; } = "Number";
    public string DisplayMode { get; set; } = "number";
    public int? DisplayPrecision { get; set; }
    public string? Prefix { get; set; }
    public string? Suffix { get; set; }
    public double SortOrder { get; set; }
    public bool Enabled { get; set; }
}
public sealed class SummaryColumn
{
    public string Id { get; set; } = "";
    public string Code { get; set; } = "";
    public string Label { get; set; } = "";
    public string? Role { get; set; }
    /// <summary>True = cột tổng hợp đơn (gộp tiêu đề 2 tầng, không chia cột con Kế hoạch/Thực tế).</summary>
    public bool SingleColumn { get; set; }
    public List<int> Months { get; set; } = [];
    public List<string> ColumnIds { get; set; } = [];
    public double SortOrder { get; set; }
    public bool Enabled { get; set; }
}
public sealed class SummaryRow
{
    public string Id { get; set; } = "";
    public string Code { get; set; } = "";
    public string Label { get; set; } = "";
    public bool ShowInMonthlyColumns { get; set; }
    public List<string> SummaryColumnIds { get; set; } = [];
    public double SortOrder { get; set; }
    public bool Enabled { get; set; }
}
public sealed class SummaryFormula
{
    public string Id { get; set; } = "";
    public string TargetKind { get; set; } = "";
    public string SummaryId { get; set; } = "";
    public string MetricId { get; set; } = "";
    public string ColumnId { get; set; } = "";
    /// <summary>Null = công thức chung cho mọi dự án; có giá trị = công thức ghi đè riêng cho dự án (chỉ dùng cho TargetKind = "column").</summary>
    public string? ProjectId { get; set; }
    public JsonElement Formula { get; set; }

    public static SummaryFormula? ResolveColumnFormula(
        IEnumerable<SummaryFormula> formulas,
        string summaryId,
        string metricId,
        string columnId,
        string? projectId)
    {
        SummaryFormula? fallback = null;
        foreach (var f in formulas)
        {
            if (f.TargetKind != "column" || f.SummaryId != summaryId || f.MetricId != metricId || f.ColumnId != columnId)
                continue;
            if (!string.IsNullOrEmpty(projectId) && f.ProjectId == projectId)
                return f;
            if (f.ProjectId == null)
                fallback = f;
        }
        return fallback;
    }
}
