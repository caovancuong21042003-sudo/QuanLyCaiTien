using System.Data;
using backend.Models;
using Microsoft.EntityFrameworkCore;

namespace backend.Data;

public sealed class LocalizationStore(KkvDbContext db)
{
    private static readonly HashSet<string> SupportedLanguages = ["ja", "en"];
    private static readonly HashSet<string> SupportedEntityTypes =
    [
        "ProjectInformationField",
        "ProjectCatalogItem",
        "FieldDefinition",
        "MonthlyColumn",
        "SummaryProjectColumn",
        "ColumnGroup",
        "SummaryMetric",
        "SummaryColumn",
        "SummaryRow",
        "FieldTemplate",
        "ChartDefinition",
        "ChartSeries"
    ];
    private static readonly HashSet<string> SupportedProperties = ["label", "suffix", "prefix", "description"];
    private static volatile bool sqlTableEnsured;

    public async Task EnsureTable(CancellationToken ct)
    {
        if (sqlTableEnsured || !db.Database.IsSqlServer()) return;
        await db.Database.ExecuteSqlRawAsync("""
            IF OBJECT_ID(N'[dbo].[LocalizedTexts]', N'U') IS NULL
            BEGIN
                CREATE TABLE [dbo].[LocalizedTexts] (
                    [EntityType] nvarchar(60) NOT NULL,
                    [EntityId] nvarchar(120) NOT NULL,
                    [Property] nvarchar(40) NOT NULL,
                    [Language] nvarchar(16) NOT NULL,
                    [Value] nvarchar(1000) NOT NULL,
                    [UpdatedAt] datetimeoffset NOT NULL,
                    CONSTRAINT [PK_LocalizedTexts] PRIMARY KEY ([EntityType], [EntityId], [Property], [Language])
                );
                CREATE INDEX [IX_LocalizedTexts_Language] ON [dbo].[LocalizedTexts] ([Language]);
            END
            """, ct);
        sqlTableEnsured = true;
    }

    public async Task<List<LocalizedText>> ListEntities(string? language, CancellationToken ct)
    {
        await EnsureTable(ct);
        var query = db.LocalizedTexts.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(language))
        {
            var lang = language.Trim().ToLowerInvariant();
            query = query.Where(x => x.Language == lang);
        }
        return await query
            .OrderBy(x => x.EntityType).ThenBy(x => x.EntityId).ThenBy(x => x.Property)
            .ToListAsync(ct);
    }

    public async Task<List<LocalizedTextEntry>> List(string? language, CancellationToken ct) =>
        (await ListEntities(language, ct))
            .Select(x => new LocalizedTextEntry(x.EntityType, x.EntityId, x.Property, x.Language, x.Value))
            .ToList();

    public async Task<List<LocalizedTextEntry>> Save(SaveLocalizedTextsRequest request, CancellationToken ct)
    {
        var lang = (request.Language ?? "").Trim().ToLowerInvariant();
        if (!SupportedLanguages.Contains(lang))
            throw new ConfigurationValidationException("Ngôn ngữ dịch không hợp lệ (hỗ trợ: ja, en).");
        if (request.Entries == null || request.Entries.Count > 5000)
            throw new ConfigurationValidationException("Danh sách bản dịch không hợp lệ.");

        await EnsureTable(ct);
        await using var transaction = db.Database.CurrentTransaction == null
            ? await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct) : null;
        if (transaction != null) await WorkspaceWriteLock.Acquire(db, ct);

        var existing = await db.LocalizedTexts
            .Where(x => x.Language == lang)
            .ToDictionaryAsync(x => $"{x.EntityType}|{x.EntityId}|{x.Property}", ct);

        var now = DateTimeOffset.UtcNow;
        foreach (var entry in request.Entries)
        {
            var entityType = (entry.EntityType ?? "").Trim();
            var entityId = (entry.EntityId ?? "").Trim();
            var property = (entry.Property ?? "label").Trim().ToLowerInvariant();
            if (!SupportedEntityTypes.Contains(entityType) ||
                string.IsNullOrWhiteSpace(entityId) || entityId.Length > 120 ||
                !SupportedProperties.Contains(property))
            {
                throw new ConfigurationValidationException("Khóa bản dịch không hợp lệ.");
            }
            var trimmedValue = (entry.Value ?? "").Trim();
            if (trimmedValue.Length > 1000)
                throw new ConfigurationValidationException("Nội dung bản dịch tối đa 1.000 ký tự.");

            var key = $"{entityType}|{entityId}|{property}";
            if (string.IsNullOrEmpty(trimmedValue))
            {
                if (existing.TryGetValue(key, out var old))
                {
                    db.LocalizedTexts.Remove(old);
                    existing.Remove(key);
                }
            }
            else if (existing.TryGetValue(key, out var found))
            {
                if (found.Value != trimmedValue)
                {
                    found.Value = trimmedValue;
                    found.UpdatedAt = now;
                }
            }
            else
            {
                var created = new LocalizedText
                {
                    EntityType = entityType,
                    EntityId = entityId,
                    Property = property,
                    Language = lang,
                    Value = trimmedValue,
                    UpdatedAt = now
                };
                db.LocalizedTexts.Add(created);
                existing[key] = created;
            }
        }

        await db.SaveChangesAsync(ct);
        if (transaction != null) await transaction.CommitAsync(ct);
        return await List(lang, ct);
    }
}
