namespace backend.Models;

/// <summary>Lưu nhãn đa ngôn ngữ cho các trường, danh mục và cấu hình động của Web KKV.</summary>
public sealed class LocalizedText
{
    public string EntityType { get; set; } = "";
    public string EntityId { get; set; } = "";
    public string Property { get; set; } = "label";
    public string Language { get; set; } = "ja";
    public string Value { get; set; } = "";
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed record LocalizedTextEntry(
    string EntityType,
    string EntityId,
    string Property,
    string Language,
    string Value);

public sealed class LocalizedTextUpsert
{
    public string EntityType { get; set; } = "";
    public string EntityId { get; set; } = "";
    public string Property { get; set; } = "label";
    public string Value { get; set; } = "";
}

public sealed class SaveLocalizedTextsRequest
{
    public string Language { get; set; } = "ja";
    public List<LocalizedTextUpsert> Entries { get; set; } = [];
}
