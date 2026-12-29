using System.ComponentModel.DataAnnotations;

namespace backend.Models;

public sealed class ProjectTemplateConversionRequest
{
    [Required] public string ProjectVersion { get; set; } = "";
    [Required] public string ConfigurationVersion { get; set; } = "";
    [Required] public string DataVersion { get; set; } = "";
    [Required, MaxLength(1000)] public string Label { get; set; } = "";
    [MaxLength(4000)] public string Description { get; set; } = "";
}

public sealed record ProjectTemplateConversionResult(
    Project Project, ConfigurationDocument Configuration, ProjectDataDocument Data,
    Dictionary<string, string> FieldMappings);
