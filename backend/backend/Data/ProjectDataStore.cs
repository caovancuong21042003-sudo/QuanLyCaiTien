using System.Data;
using System.Text.Json;
using backend.Models;
using Microsoft.EntityFrameworkCore;

namespace backend.Data;

public sealed class ProjectDataStore(KkvDbContext db)
{
    public async Task<ProjectDataDocument?> Read(CancellationToken ct, int? year = null, IReadOnlyCollection<string>? projectIds = null, bool includeMonthlyValues = true)
    {
        await using var transaction = db.Database.CurrentTransaction == null
            ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct) : null;
        var revision = await db.DataRevisions.AsNoTracking().SingleOrDefaultAsync(ct);
        if (revision == null) return null;
        var result = new ProjectDataDocument
        {
            Version = Convert.ToBase64String(revision.Version),
            FieldValues = await db.ProjectValues.AsNoTracking().Where(x => projectIds == null || projectIds.Contains(x.ProjectId)).ToListAsync(ct),
            MonthlyValues = includeMonthlyValues ? await db.MonthlyValues.AsNoTracking().Where(x => (year == null || x.Year == year) && (projectIds == null || projectIds.Contains(x.ProjectId))).ToListAsync(ct) : [],
            CalendarValues = await db.CalendarValues.AsNoTracking().Where(x => year == null || x.Year == year).ToListAsync(ct),
            ProjectFormulaOverrides = await db.ProjectFormulaOverrides.AsNoTracking().Where(x => projectIds == null || projectIds.Contains(x.ProjectId)).ToListAsync(ct),
            FormulaOverrides = await db.MonthlyFormulaOverrides.AsNoTracking().Where(x => (year == null || x.Year == year) && (projectIds == null || x.ProjectId == null || projectIds.Contains(x.ProjectId))).ToListAsync(ct),
        };
        if (transaction != null) await transaction.CommitAsync(ct);
        return result;
    }

    public async Task<string> Save(ProjectDataDocument document, CancellationToken ct, bool initialize = false)
    {
        await using var transaction = db.Database.CurrentTransaction == null
            ? await db.Database.BeginTransactionAsync(ct) : null;
        var revision = await db.DataRevisions.SingleOrDefaultAsync(ct);
        if (revision == null)
        {
            if (!initialize) throw new ConfigurationConflictException("Dữ liệu máy chủ chưa được khởi tạo.");
            revision = new DataRevision(); db.DataRevisions.Add(revision);
        }
        else if (initialize || document.Version != Convert.ToBase64String(revision.Version))
            throw new ConfigurationConflictException("Dữ liệu đã thay đổi ở phiên khác. Hãy tải lại trước khi sửa tiếp.");
        var fields = await db.FieldDefinitions.AsNoTracking().ToDictionaryAsync(x => x.Id, ct);
        var projects = await db.Projects.IgnoreQueryFilters().AsNoTracking().ToDictionaryAsync(x => x.Id, ct);
        var columns = await db.MonthlyColumns.AsNoTracking().Select(x => x.Id).ToListAsync(ct);
        FieldDefinition Field(string fieldId, string? projectId, string scope, int? year = null)
        {
            if (!fields.TryGetValue(fieldId, out var field) || field.Scope != scope)
                throw new ConfigurationValidationException("Trường không tồn tại hoặc không đúng phạm vi dữ liệu.");
            if (projectId != null && (!projects.TryGetValue(projectId, out var project) || year != null && project.Year != year))
                throw new ConfigurationValidationException("Dự án hoặc năm dữ liệu không hợp lệ.");
            if (field.OwnerType == "project" && field.OwnerId != projectId)
                throw new ConfigurationValidationException("Không được ghi dữ liệu vào trường của dự án khác.");
            return field;
        }
        void Value(FieldDefinition field, JsonElement value)
        {
            if (value.ValueKind == JsonValueKind.Undefined) throw new ConfigurationValidationException("Thiếu giá trị của ô dữ liệu.");
            if (value.ValueKind == JsonValueKind.Object && value.TryGetProperty("numericValue", out var number)) value = number;
            if (value.ValueKind == JsonValueKind.Null) return;
            var valid = field.SemanticType switch
            {
                "Number" => value.ValueKind == JsonValueKind.Number && value.TryGetDouble(out var numberValue) && double.IsFinite(numberValue),
                "Boolean" => value.ValueKind is JsonValueKind.True or JsonValueKind.False,
                "Date" => value.ValueKind == JsonValueKind.String && (value.GetString() == "" || DateOnly.TryParseExact(value.GetString(), "yyyy-MM-dd", out _)),
                "Text" => value.ValueKind == JsonValueKind.String || value.ValueKind == JsonValueKind.Object && value.TryGetProperty("type", out var type) && type.GetString() == "doc",
                _ => false,
            };
            if (!valid) throw new ConfigurationValidationException($"Giá trị của {field.Label} không đúng kiểu {field.SemanticType}.");
        }
        void Period(int year, int month, string? column = null)
        {
            if (year is < 1900 or > 9999 || month is < 1 or > 12 || column != null && !columns.Contains(column))
                throw new ConfigurationValidationException("Tháng, năm hoặc cột dữ liệu không hợp lệ.");
        }
        void Formula(JsonElement formula, string? projectId)
        {
            if (formula.ValueKind != JsonValueKind.Object || !formula.TryGetProperty("ast", out var ast))
                throw new ConfigurationValidationException("Công thức thiếu AST.");
            void Visit(JsonElement node, int depth)
            {
                if (depth > 100 || node.ValueKind != JsonValueKind.Object || !node.TryGetProperty("kind", out var kind) || kind.ValueKind != JsonValueKind.String) throw new ConfigurationValidationException("Biểu thức không hợp lệ.");
                switch (kind.GetString())
                {
                    case "fieldReference":
                        if (!node.TryGetProperty("fieldId", out var id) || id.ValueKind != JsonValueKind.String || !fields.TryGetValue(id.GetString() ?? "", out var field) || field.OwnerType == "project" && field.OwnerId != projectId)
                            throw new ConfigurationValidationException("Công thức tham chiếu trường không tồn tại hoặc thuộc dự án khác.");
                        if (node.TryGetProperty("columnId", out var col) && col.ValueKind == JsonValueKind.String && !columns.Contains(col.GetString()!)) throw new ConfigurationValidationException("Cột tham chiếu không tồn tại.");
                        break;
                    case "binary":
                        if (!node.TryGetProperty("left", out var left) || !node.TryGetProperty("right", out var right)) throw new ConfigurationValidationException("Biểu thức thiếu toán hạng.");
                        Visit(left, depth + 1); Visit(right, depth + 1);
                        break;
                    case "function":
                        if (!node.TryGetProperty("args", out var args) || args.ValueKind != JsonValueKind.Array) throw new ConfigurationValidationException("Hàm thiếu danh sách đối số.");
                        foreach (var argument in args.EnumerateArray()) Visit(argument, depth + 1);
                        break;
                    case "literal": break;
                    default: throw new ConfigurationValidationException("Công thức field chỉ được tham chiếu trường dữ liệu.");
                }
            }
            Visit(ast, 0);
        }
        foreach (var value in document.FieldValues) Value(Field(value.FieldId, value.ProjectId, "project"), value.Value);
        foreach (var value in document.MonthlyValues) { Period(value.Year, value.Month, value.ColumnId); Value(Field(value.FieldId, value.ProjectId, "monthly", value.Year), value.Value); }
        foreach (var value in document.CalendarValues) { Period(value.Year, value.Month); Value(Field(value.FieldId, null, "calendar"), value.Value); }
        var projectOverrideKeys = new HashSet<string>();
        foreach (var item in document.ProjectFormulaOverrides)
        {
            if (string.IsNullOrWhiteSpace(item.Id) || item.Id.Length > 100) throw new ConfigurationValidationException("ID công thức riêng không hợp lệ.");
            if (!projectOverrideKeys.Add($"{item.ProjectId}|{item.FieldId}")) throw new ConfigurationValidationException("Công thức riêng của chỉ tiêu dự án bị trùng.");
            Field(item.FieldId, item.ProjectId, "project"); Formula(item.Formula, item.ProjectId);
        }
        var coverage = new HashSet<string>();
        foreach (var item in document.FormulaOverrides)
        {
            if (string.IsNullOrWhiteSpace(item.Id) || item.Id.Length > 100) throw new ConfigurationValidationException("ID công thức riêng không hợp lệ.");
            Field(item.FieldId, item.ProjectId, "monthly", item.Year); Formula(item.Formula, item.ProjectId);
            if (item.Months == null || item.Months.Count == 0 || item.Months.Distinct().Count() != item.Months.Count) throw new ConfigurationValidationException("Chọn ít nhất một tháng và không lặp tháng.");
            foreach (var month in item.Months)
            {
                Period(item.Year, month, item.ColumnId);
                if (!coverage.Add($"{item.ProjectId}|{item.FieldId}|{item.Year}|{item.ColumnId}|{month}")) throw new ConfigurationValidationException("Các công thức riêng đang trùng phạm vi tháng.");
            }
        }
        revision.UpdatedAt = DateTimeOffset.UtcNow;
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { throw new ConfigurationConflictException("Dữ liệu đã thay đổi ở phiên khác. Hãy tải lại."); }
        await Sync(document.FieldValues, x => $"{x.ProjectId}|{x.FieldId}", ct);
        await Sync(document.MonthlyValues, x => $"{x.ProjectId}|{x.FieldId}|{x.Year}|{x.Month}|{x.ColumnId}", ct);
        await Sync(document.CalendarValues, x => $"{x.FieldId}|{x.Year}|{x.Month}", ct);
        await Sync(document.ProjectFormulaOverrides, x => x.Id, ct);
        await Sync(document.FormulaOverrides, x => x.Id, ct);
        await db.SaveChangesAsync(ct);
        if (transaction != null) await transaction.CommitAsync(ct);
        return Convert.ToBase64String(revision.Version);
    }

    private async Task Sync<T>(List<T> incoming, Func<T, string> key, CancellationToken ct) where T : class
    {
        var values = new Dictionary<string, T>();
        foreach (var value in incoming)
            if (!values.TryAdd(key(value), value)) throw new ConfigurationValidationException("Có bản ghi trùng khóa dữ liệu.");
        var stored = await db.Set<T>().ToListAsync(ct);
        foreach (var old in stored)
        {
            if (!values.Remove(key(old), out var value)) db.Remove(old);
            else if (JsonSerializer.Serialize(old) != JsonSerializer.Serialize(value)) db.Entry(old).CurrentValues.SetValues(value);
        }
        db.AddRange(values.Values);
    }
}
