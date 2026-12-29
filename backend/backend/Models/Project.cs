namespace backend.Models;

public sealed class Project
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public int Year { get; set; }
    public string Name { get; set; } = "";
    public string? CategoryId { get; set; }
    public string? StrategicMeasureId { get; set; }
    public string? ImprovementItemId { get; set; }
    public string? DepartmentId { get; set; }
    [System.Text.Json.Serialization.JsonIgnore] public ProjectCatalogItem? Category { get; set; }
    [System.Text.Json.Serialization.JsonIgnore] public ProjectCatalogItem? StrategicMeasure { get; set; }
    [System.Text.Json.Serialization.JsonIgnore] public ProjectCatalogItem? ImprovementItem { get; set; }
    [System.Text.Json.Serialization.JsonIgnore] public ProjectCatalogItem? Department { get; set; }
    public string Owner { get; set; } = "";
    public string TargetName { get; set; } = "";
    public string TargetCode { get; set; } = "";
    public string DescriptionJson { get; set; } = "{\"type\":\"doc\",\"content\":[]}";
    public int StartMonth { get; set; } = 1;
    public string? TemplateId { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? DeletedAt { get; set; }
    public byte[] Version { get; set; } = [];
}
