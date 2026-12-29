namespace backend.Models;

public sealed class ProjectDocument
{
    public Guid Id { get; set; }
    public string ProjectId { get; set; } = "";
    public string FileName { get; set; } = "";
    public string ContentType { get; set; } = "";
    public long Size { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public List<ProjectDocumentLink> Links { get; set; } = [];
}

public sealed class ProjectDocumentLink
{
    public Guid Id { get; set; }
    public Guid DocumentId { get; set; }
    public string FieldId { get; set; } = "";
    public int? Month { get; set; }
    public string? ColumnId { get; set; }
}

public sealed record ProjectDocumentTarget(string FieldId, int? Month, string? ColumnId);
