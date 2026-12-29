using System.Text.Json.Nodes;

namespace backend.Models;

public sealed record WorkspaceScope(int Year, string View = "list", string? ProjectId = null);
public sealed record WorkspaceDocument(WorkspaceScope Scope, IReadOnlyList<object> Projects,
    IReadOnlyList<int> AvailableYears, ConfigurationDocument Configuration, ProjectDataDocument Data,
    IReadOnlyDictionary<string, int>? MonthlySummaryMetricProjectCounts = null);
public sealed record WorkspaceChange(string Collection, string Key, JsonNode? Before, JsonNode? Value);
public sealed class WorkspacePatch
{
    public WorkspaceScope Scope { get; set; } = new(DateTime.UtcNow.Year);
    public List<WorkspaceChange> Changes { get; set; } = [];
}
public sealed class WorkspaceTemplateRequest
{
    public WorkspaceScope Scope { get; set; } = new(DateTime.UtcNow.Year, "project");
    public string ProjectId { get; set; } = "";
    public ProjectTemplateConversionRequest Request { get; set; } = new();
}
public sealed class WorkspaceTableExportRequest
{
    public int Year { get; set; } = DateTime.UtcNow.Year;
    public List<string>? FilteredProjectIds { get; set; }
    public string Mode { get; set; } = "xlsx";
    public string Language { get; set; } = "vi";
    public bool IncludeDocuments { get; set; } = true;
    public bool IncludeCharts { get; set; } = true;
    public bool HideParametersSheet { get; set; } = false;
}
