using backend.Models;

namespace backend.Data;

internal sealed record MonthlySummaryMapping(string MetricId, FieldDefinition Field, string Label);

internal sealed record MonthlySummaryMappingConflict(
    string? ProjectId, string? TemplateId, string OwnerLabel, string MetricId, MonthlySummaryMapping[] Sources)
{
    public bool Includes(MonthlySummaryMappingConflict candidate) =>
        ProjectId == candidate.ProjectId && TemplateId == candidate.TemplateId && MetricId == candidate.MetricId &&
        candidate.Sources.All(source => Sources.Any(old => old.Field.Id == source.Field.Id));
}

internal sealed class MonthlySummaryMappings
{
    private readonly Dictionary<string, FieldDefinition> fields;
    private readonly ILookup<string, FieldDefinition> ownedFields;
    private readonly Dictionary<string, FieldTemplate> templates;
    private readonly ILookup<string, ProjectMonthlyFieldConfig> overrides;

    public MonthlySummaryMappings(
        IEnumerable<FieldDefinition> definitions,
        IEnumerable<FieldTemplate> projectTemplates,
        IEnumerable<ProjectMonthlyFieldConfig> projectOverrides)
    {
        fields = definitions.Where(field => field.Scope == "monthly" && field.DeletedAt == null && field.OwnerType != "system")
            .ToDictionary(field => field.Id);
        ownedFields = fields.Values.Where(field => field.OwnerType == "project" && field.OwnerId != null)
            .ToLookup(field => field.OwnerId!);
        templates = projectTemplates.ToDictionary(template => template.Id);
        overrides = projectOverrides.ToLookup(item => item.ProjectId);
    }

    public MonthlySummaryMappings(ConfigurationDocument configuration)
        : this(configuration.FieldDefinitions, configuration.ProjectFieldTemplates, configuration.ProjectMonthlyFieldConfigs) { }

    public IEnumerable<MonthlySummaryMapping> ForProject(string projectId, string? templateId)
    {
        var inherited = templateId != null && templates.TryGetValue(templateId, out var template)
            ? template.Fields.ToDictionary(item => item.FieldId)
            : null;
        var custom = overrides[projectId].ToDictionary(item => item.FieldId);
        var candidates = (inherited?.Keys.AsEnumerable() ?? [])
            .Concat(custom.Keys)
            .Concat(ownedFields[projectId].Select(field => field.Id))
            .Distinct();

        foreach (var id in candidates)
        {
            if (!fields.TryGetValue(id, out var field)) continue;
            var own = field.OwnerType == "project" && field.OwnerId == projectId;
            if (field.OwnerType == "project" && !own) continue;
            var item = inherited?.GetValueOrDefault(id);
            var change = custom.GetValueOrDefault(id);
            if (!own && item == null && change?.Visible != true) continue;
            if (!(change?.Visible ?? item?.Visible ?? true)) continue;
            if ((change?.AllowedColumnIds ?? item?.AllowedColumnIds) is { Count: 0 }) continue;
            var metricId = change?.HasSummaryOverride == true ? change.SummaryMetricId : item?.SummaryMetricId;
            if (metricId != null)
                yield return new(metricId, field, Label(change?.DisplayLabel, item?.DisplayLabel, field.Label));
        }
    }

    public IEnumerable<MonthlySummaryMappingConflict> Conflicts(IEnumerable<Project> projects)
    {
        foreach (var template in templates.Values)
        {
            var sources = template.Fields.Where(item => item.Visible != false && item.AllowedColumnIds.Count > 0 && item.SummaryMetricId != null)
                .Where(item => fields.TryGetValue(item.FieldId, out var field) && field.OwnerType == "library")
                .Select(item => new MonthlySummaryMapping(item.SummaryMetricId!, fields[item.FieldId],
                    Label(item.DisplayLabel, fields[item.FieldId].Label)));
            foreach (var group in sources.GroupBy(item => item.MetricId).Where(group => group.Count() > 1))
                yield return new(null, template.Id, $"Mẫu “{template.Label}”", group.Key, group.ToArray());
        }

        foreach (var project in projects.Where(project => project.DeletedAt == null))
            foreach (var group in ForProject(project.Id, project.TemplateId).GroupBy(item => item.MetricId).Where(group => group.Count() > 1))
                yield return new(project.Id, null, $"Dự án “{project.Name}”", group.Key, group.ToArray());
    }

    public Dictionary<string, int> CountProjects(IEnumerable<Project> projects) =>
        projects.Where(project => project.DeletedAt == null)
            .SelectMany(project => ForProject(project.Id, project.TemplateId).Select(item => item.MetricId).Distinct())
            .GroupBy(metricId => metricId)
            .ToDictionary(group => group.Key, group => group.Count());

    public static string ConflictMessage(MonthlySummaryMappingConflict conflict, IEnumerable<SummaryMetric> metrics)
    {
        var name = metrics.FirstOrDefault(metric => metric.Id == conflict.MetricId)?.Label ?? conflict.MetricId;
        var labels = string.Join(", ", conflict.Sources.Select(item => $"“{item.Label}”"));
        return $"{conflict.OwnerLabel} đang ánh xạ {labels} vào cùng chỉ tiêu “{name}”. Chỉ chọn một hàng đang sử dụng cho mỗi chỉ tiêu.";
    }

    private static string Label(params string?[] labels) =>
        labels.FirstOrDefault(label => !string.IsNullOrWhiteSpace(label))?.Trim() ?? "";
}
