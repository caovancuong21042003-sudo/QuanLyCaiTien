using System.Text.Json;
using System.Text.Json.Serialization;

namespace backend.Models;

internal static class ConfigurationJson
{
    public static T? Get<T>(JsonElement root, string key) => root.TryGetProperty(key, out var value) && value.ValueKind != JsonValueKind.Null ? value.Deserialize<T>() : default;
    public static void Write(Utf8JsonWriter writer, Dictionary<string, object?> values, string mappingKey, bool hasMapping, string? mapping)
    {
        writer.WriteStartObject();
        foreach (var (key, value) in values)
        {
            if (value == null) continue;
            writer.WritePropertyName(key);
            JsonSerializer.Serialize(writer, value);
        }
        if (hasMapping) { writer.WritePropertyName(mappingKey); JsonSerializer.Serialize(writer, mapping); }
        writer.WriteEndObject();
    }
}

public sealed class ProjectFieldConfigConverter : JsonConverter<ProjectFieldConfig>
{
    public override ProjectFieldConfig Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        using var doc = JsonDocument.ParseValue(ref reader);
        var root = doc.RootElement;
        return new ProjectFieldConfig
        {
            ProjectId = ConfigurationJson.Get<string>(root, "projectId") ?? "",
            FieldId = ConfigurationJson.Get<string>(root, "fieldId") ?? "",
            Visible = ConfigurationJson.Get<bool?>(root, "visible"),
            SortOrder = ConfigurationJson.Get<double?>(root, "sortOrder"),
            DisplayLabel = ConfigurationJson.Get<string>(root, "displayLabel"),
            DisplaySuffix = ConfigurationJson.Get<string>(root, "displaySuffix"),
            SummaryProjectColumnId = ConfigurationJson.Get<string>(root, "summaryProjectColumnId"),
            HasSummaryOverride = root.TryGetProperty("summaryProjectColumnId", out _)
        };
    }
    public override void Write(Utf8JsonWriter writer, ProjectFieldConfig value, JsonSerializerOptions options) => ConfigurationJson.Write(writer, new()
    {
        ["projectId"] = value.ProjectId, ["fieldId"] = value.FieldId, ["visible"] = value.Visible,
        ["sortOrder"] = value.SortOrder, ["displayLabel"] = value.DisplayLabel, ["displaySuffix"] = value.DisplaySuffix,
    }, "summaryProjectColumnId", value.HasSummaryOverride, value.SummaryProjectColumnId);
}

public sealed class ProjectMonthlyFieldConfigConverter : JsonConverter<ProjectMonthlyFieldConfig>
{
    public override ProjectMonthlyFieldConfig Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        using var doc = JsonDocument.ParseValue(ref reader);
        var root = doc.RootElement;
        return new ProjectMonthlyFieldConfig
        {
            ProjectId = ConfigurationJson.Get<string>(root, "projectId") ?? "",
            FieldId = ConfigurationJson.Get<string>(root, "fieldId") ?? "",
            Visible = ConfigurationJson.Get<bool?>(root, "visible"),
            DisplayLabel = ConfigurationJson.Get<string>(root, "displayLabel"),
            DisplaySuffix = ConfigurationJson.Get<string>(root, "displaySuffix"),
            AllowedColumnIds = ConfigurationJson.Get<List<string>>(root, "allowedColumnIds"),
            SummaryMetricId = ConfigurationJson.Get<string>(root, "summaryMetricId"),
            HasSummaryOverride = root.TryGetProperty("summaryMetricId", out _)
        };
    }
    public override void Write(Utf8JsonWriter writer, ProjectMonthlyFieldConfig value, JsonSerializerOptions options) => ConfigurationJson.Write(writer, new()
    {
        ["projectId"] = value.ProjectId, ["fieldId"] = value.FieldId, ["visible"] = value.Visible,
        ["displayLabel"] = value.DisplayLabel, ["displaySuffix"] = value.DisplaySuffix, ["allowedColumnIds"] = value.AllowedColumnIds,
    }, "summaryMetricId", value.HasSummaryOverride, value.SummaryMetricId);
}
