using System.Text.Json;
using System.Text.Json.Serialization;

namespace backend.Models;

public sealed class ConfigurationRevision
{
    public bool ChartsInitialized { get; set; }
    public bool SummaryInitialized { get; set; }
    public int Id { get; set; } = 1;
    public DateTimeOffset UpdatedAt { get; set; }
    public byte[] Version { get; set; } = [];
}

public sealed class FieldDefinition
{
    public string Id { get; set; } = "";
    public string Code { get; set; } = "";
    public string Label { get; set; } = "";
    public string Scope { get; set; } = "";
    public string OwnerType { get; set; } = "";
    public string? OwnerId { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public string? ParentId { get; set; }
    public string ColumnType { get; set; } = "standalone";
    public string SemanticType { get; set; } = "Number";
    public string DisplayMode { get; set; } = "number";
    public int? DisplayPrecision { get; set; }
    public string InputMode { get; set; } = "manual";
    public string? Prefix { get; set; }
    public string? Suffix { get; set; }
    public int RowIndex { get; set; }
    public double SortOrder { get; set; }
    public JsonElement? FixedValue { get; set; }
    public JsonElement? Formula { get; set; }
    public JsonElement? ColumnFormulas { get; set; }
    public JsonElement? ErrorPolicy { get; set; }
}

public sealed class FieldTemplate
{
    public string Id { get; set; } = "";
    public string Label { get; set; } = "";
    public string Description { get; set; } = "";
    public List<TemplateProjectField> ProjectFields { get; set; } = [];
    public List<TemplateMonthlyField> Fields { get; set; } = [];
    public List<TemplateFormula> Formulas { get; set; } = [];
    public List<string> DisabledFormulaKeys { get; set; } = [];
    public MonthlyLayout MonthlyLayout { get; set; } = new();
}

public sealed class TemplateProjectField
{
    [JsonIgnore] public string TemplateId { get; set; } = "";
    public string FieldId { get; set; } = "";
    public double? SortOrder { get; set; }
    public string? DisplayLabel { get; set; }
    public string? DisplaySuffix { get; set; }
    public string? SummaryProjectColumnId { get; set; }
    public bool? Visible { get; set; }
}

public sealed class TemplateMonthlyField
{
    [JsonIgnore] public string TemplateId { get; set; } = "";
    public string FieldId { get; set; } = "";
    public string? DisplayLabel { get; set; }
    public string? DisplaySuffix { get; set; }
    public List<string> AllowedColumnIds { get; set; } = [];
    public string? SummaryMetricId { get; set; }
    public bool? Visible { get; set; }
}

public sealed class TemplateFormula
{
    [JsonIgnore] public string TemplateId { get; set; } = "";
    [JsonIgnore] public string ColumnKey { get; set; } = "";
    public string FieldId { get; set; } = "";
    public string? ColumnId { get; set; }
    public JsonElement Formula { get; set; }
}

public sealed class MonthlyLayout
{
    [JsonIgnore] public string Id { get; set; } = "";
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? ProjectId { get; set; }
    [JsonIgnore] public string? TemplateId { get; set; }
    public List<LayoutRow> Rows { get; set; } = [];
    public List<FieldPlacement> Placements { get; set; } = [];
}

public sealed class LayoutRow
{
    [JsonIgnore] public string LayoutId { get; set; } = "";
    public string Id { get; set; } = "";
    public string? Label { get; set; }
    public double SortOrder { get; set; }
}

public sealed class FieldPlacement
{
    [JsonIgnore] public string LayoutId { get; set; } = "";
    public string FieldId { get; set; } = "";
    public string RowId { get; set; } = "";
    public double SortOrder { get; set; }
}

[JsonConverter(typeof(ProjectFieldConfigConverter))]
public sealed class ProjectFieldConfig
{
    public string ProjectId { get; set; } = "";
    public string FieldId { get; set; } = "";
    public bool? Visible { get; set; }
    public double? SortOrder { get; set; }
    public string? DisplayLabel { get; set; }
    public string? DisplaySuffix { get; set; }
    public string? SummaryProjectColumnId { get; set; }
    [JsonIgnore] public bool HasSummaryOverride { get; set; }
}

[JsonConverter(typeof(ProjectMonthlyFieldConfigConverter))]
public sealed class ProjectMonthlyFieldConfig
{
    public string ProjectId { get; set; } = "";
    public string FieldId { get; set; } = "";
    public bool? Visible { get; set; }
    public string? DisplayLabel { get; set; }
    public string? DisplaySuffix { get; set; }
    public List<string>? AllowedColumnIds { get; set; }
    public string? SummaryMetricId { get; set; }
    [JsonIgnore] public bool HasSummaryOverride { get; set; }
}

public sealed class ConfigurationDocument
{
    public List<ProjectCatalogItem> ProjectCatalogItems { get; set; } = [];
    public List<ProjectInformationField> ProjectInformationFields { get; set; } = [];
    public bool ChartsInitialized { get; set; }
    [JsonRequired] public List<ChartDefinition> ChartDefinitions { get; set; } = [];
    public bool SummaryInitialized { get; set; }
    public List<SummaryProjectColumn> SummaryProjectColumns { get; set; } = [];
    public List<ColumnGroup> ColumnGroups { get; set; } = [];
    public List<SummaryMetric> MonthlySummaryMetrics { get; set; } = [];
    public List<SummaryColumn> SummaryColumns { get; set; } = [];
    public List<SummaryRow> SummaryRows { get; set; } = [];
    public List<SummaryFormula> SummaryFormulas { get; set; } = [];
    public string? Version { get; set; }
    public List<MonthlyColumn> MonthlyColumns { get; set; } = [];
    public List<FieldDefinition> FieldDefinitions { get; set; } = [];
    public List<FieldTemplate> ProjectFieldTemplates { get; set; } = [];
    public List<MonthlyLayout> ProjectMonthlyLayouts { get; set; } = [];
    public List<ProjectFieldConfig> ProjectFieldConfigs { get; set; } = [];
    public List<ProjectMonthlyFieldConfig> ProjectMonthlyFieldConfigs { get; set; } = [];
}
