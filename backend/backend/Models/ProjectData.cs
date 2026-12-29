using System.Text.Json;

namespace backend.Models;

public sealed class DataRevision
{
    public int Id { get; set; } = 1;
    public DateTimeOffset UpdatedAt { get; set; }
    public byte[] Version { get; set; } = [];
}
public sealed class ProjectValue
{
    public string ProjectId { get; set; } = "";
    public string FieldId { get; set; } = "";
    public JsonElement Value { get; set; }
}
public sealed class MonthlyValue
{
    public string ProjectId { get; set; } = "";
    public string FieldId { get; set; } = "";
    public int Year { get; set; }
    public int Month { get; set; }
    public string ColumnId { get; set; } = "";
    public JsonElement Value { get; set; }
}
public sealed class CalendarValue
{
    public string FieldId { get; set; } = "";
    public int Year { get; set; }
    public int Month { get; set; }
    public JsonElement Value { get; set; }
}
public sealed class MonthlyColumn
{
    public string Id { get; set; } = "";
    public string? Role { get; set; }
    public string Code { get; set; } = "";
    public string Label { get; set; } = "";
    public double SortOrder { get; set; }
}
public sealed class ProjectFormulaOverride
{
    public string Id { get; set; } = "";
    public string ProjectId { get; set; } = "";
    public string FieldId { get; set; } = "";
    public JsonElement Formula { get; set; }
}
public sealed class MonthlyFormulaOverride
{
    public string Id { get; set; } = "";
    public string? ProjectId { get; set; }
    public string FieldId { get; set; } = "";
    public string ColumnId { get; set; } = "";
    public int Year { get; set; }
    public List<int> Months { get; set; } = [];
    public JsonElement Formula { get; set; }
}
public sealed class ProjectDataDocument
{
    public string? Version { get; set; }
    public List<ProjectValue> FieldValues { get; set; } = [];
    public List<MonthlyValue> MonthlyValues { get; set; } = [];
    public List<CalendarValue> CalendarValues { get; set; } = [];
    public List<ProjectFormulaOverride> ProjectFormulaOverrides { get; set; } = [];
    public List<MonthlyFormulaOverride> FormulaOverrides { get; set; } = [];
}
