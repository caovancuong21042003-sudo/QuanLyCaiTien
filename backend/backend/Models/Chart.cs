using System.Text.Json.Serialization;

namespace backend.Models;

public sealed class ChartDefinition
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public string? DashboardScope { get; set; }
    public string CategoryAxis { get; set; } = "month";
    public string? Presentation { get; set; }
    public string FilterScope { get; set; } = "followPageFilters";
    public string Size { get; set; } = "half";
    public string Height { get; set; } = "medium";
    public string? Orientation { get; set; }
    public string? CategorySort { get; set; }

    public int? TopN { get; set; }
    public bool? GroupRemainder { get; set; }
    public string? ColumnMode { get; set; }
    public double SortOrder { get; set; }
    public List<ChartSeries> Series { get; set; } = [];
}

public sealed class ChartSeries
{
    [JsonIgnore] public string ChartId { get; set; } = "";
    [JsonIgnore] public int SortOrder { get; set; }
    public string Id { get; set; } = "";
    public string Label { get; set; } = "";
    public string SourceKind { get; set; } = "";
    public string? SummaryRowId { get; set; }
    public string? SummaryColumnId { get; set; }
    public string? FieldId { get; set; }
    public string? MetricId { get; set; }
    public string ColumnId { get; set; } = "";
    public int? Month { get; set; }
    public string Renderer { get; set; } = "column";
    public string ValueAxis { get; set; } = "left";
    public string Color { get; set; } = "#135D66";
    public bool ShowValue { get; set; }
}
