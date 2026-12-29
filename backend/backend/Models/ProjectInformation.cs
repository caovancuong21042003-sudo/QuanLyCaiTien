using System.Text.Json.Serialization;

namespace backend.Models;

public sealed class ProjectCatalogItem
{
    public string Id { get; set; } = "";
    public string Kind { get; set; } = "";
    public string Code { get; set; } = "";
    public string Label { get; set; } = "";
    public string? ParentId { get; set; }
    public int SortOrder { get; set; }
    public bool Enabled { get; set; } = true;
}

public sealed class ProjectInformationField
{
    public string Id { get; set; } = "";
    public string Label { get; set; } = "";
    public string Section { get; set; } = "classification";
    public string DisplayMode { get; set; } = "text";
    public int SortOrder { get; set; }
    public bool Visible { get; set; } = true;
    public bool Required { get; set; }
}
