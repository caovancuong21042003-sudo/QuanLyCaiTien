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
    public JsonElement Formula { get; set; }
}
