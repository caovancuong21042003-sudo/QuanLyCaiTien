using System.Data;
using backend.Models;
using Microsoft.EntityFrameworkCore;

namespace backend.Data;

public sealed class ConfigurationConflictException(string message) : Exception(message);
public sealed class ConfigurationValidationException(string message) : Exception(message);

public sealed class ConfigurationStore(KkvDbContext db)
{
    public async Task<ConfigurationDocument?> Read(CancellationToken ct, IReadOnlyCollection<string>? projectIds = null)
    {
        await using var transaction = db.Database.CurrentTransaction == null
            ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct) : null;
        var revision = await db.ConfigurationRevisions.AsNoTracking().SingleOrDefaultAsync(ct);
        if (revision == null) return null;
        var document = new ConfigurationDocument
        {
            ProjectCatalogItems = await db.ProjectCatalogItems.AsNoTracking().OrderBy(x => x.SortOrder).ThenBy(x => x.Id).ToListAsync(ct),
            ProjectInformationFields = await db.ProjectInformationFields.AsNoTracking().OrderBy(x => x.SortOrder).ThenBy(x => x.Id).ToListAsync(ct),
            Version = Convert.ToBase64String(revision.Version),
            SummaryInitialized = revision.SummaryInitialized,
            ChartsInitialized = revision.ChartsInitialized,
            ChartDefinitions = await db.ChartDefinitions.AsNoTracking().Include(x => x.Series.OrderBy(s => s.SortOrder)).OrderBy(x => x.SortOrder).ThenBy(x => x.Id).ToListAsync(ct),
            SummaryProjectColumns = await db.SummaryProjectColumns.AsNoTracking().OrderBy(x => x.SortOrder).ToListAsync(ct),
            ColumnGroups = await db.ColumnGroups.AsNoTracking().OrderBy(x => x.SortOrder).ToListAsync(ct),
            MonthlySummaryMetrics = await db.SummaryMetrics.AsNoTracking().OrderBy(x => x.SortOrder).ToListAsync(ct),
            SummaryColumns = await db.SummaryColumns.AsNoTracking().OrderBy(x => x.SortOrder).ToListAsync(ct),
            SummaryRows = await db.SummaryRows.AsNoTracking().OrderBy(x => x.SortOrder).ToListAsync(ct),
            SummaryFormulas = await db.SummaryFormulas.AsNoTracking().Where(x => projectIds == null || x.ProjectId == null || projectIds.Contains(x.ProjectId)).OrderBy(x => x.Id).ToListAsync(ct),
            MonthlyColumns = await db.MonthlyColumns.AsNoTracking().OrderBy(x => x.SortOrder).ToListAsync(ct),
            FieldDefinitions = await db.FieldDefinitions.AsNoTracking().Where(x => projectIds == null || x.OwnerId == null || projectIds.Contains(x.OwnerId)).OrderBy(x => x.SortOrder).ThenBy(x => x.Id).ToListAsync(ct),
            ProjectFieldTemplates = await db.FieldTemplates.AsNoTracking().AsSplitQuery()
                .Include(x => x.ProjectFields.OrderBy(f => f.SortOrder).ThenBy(f => f.FieldId))
                .Include(x => x.Fields.OrderBy(f => f.FieldId))
                .Include(x => x.Formulas.OrderBy(f => f.FieldId).ThenBy(f => f.ColumnKey))
                .Include(x => x.MonthlyLayout).ThenInclude(x => x.Rows.OrderBy(r => r.SortOrder).ThenBy(r => r.Id))
                .Include(x => x.MonthlyLayout).ThenInclude(x => x.Placements.OrderBy(p => p.RowId).ThenBy(p => p.SortOrder).ThenBy(p => p.FieldId))
                .OrderBy(x => x.Id).ToListAsync(ct),
            ProjectMonthlyLayouts = await db.MonthlyLayouts.AsNoTracking().AsSplitQuery()
                .Where(x => x.ProjectId != null && (projectIds == null || projectIds.Contains(x.ProjectId)))
                .Include(x => x.Rows.OrderBy(r => r.SortOrder).ThenBy(r => r.Id))
                .Include(x => x.Placements.OrderBy(p => p.RowId).ThenBy(p => p.SortOrder).ThenBy(p => p.FieldId))
                .OrderBy(x => x.ProjectId).ToListAsync(ct),
            ProjectFieldConfigs = await db.ProjectFieldConfigs.AsNoTracking().Where(x => projectIds == null || projectIds.Contains(x.ProjectId)).OrderBy(x => x.ProjectId).ThenBy(x => x.FieldId).ToListAsync(ct),
            ProjectMonthlyFieldConfigs = await db.ProjectMonthlyFieldConfigs.AsNoTracking().Where(x => projectIds == null || projectIds.Contains(x.ProjectId)).OrderBy(x => x.ProjectId).ThenBy(x => x.FieldId).ToListAsync(ct)
        };
        if (transaction != null) await transaction.CommitAsync(ct);
        return document;
    }

    public async Task<string> Save(ConfigurationDocument document, CancellationToken ct, bool initialize = false, Project? projectWithNewTemplate = null)
    {
        await using var transaction = db.Database.CurrentTransaction == null
            ? await db.Database.BeginTransactionAsync(ct) : null;
        var revision = await db.ConfigurationRevisions.SingleOrDefaultAsync(ct);
        if (revision == null)
        {
            if (!initialize) throw new ConfigurationConflictException("Cấu hình máy chủ chưa được khởi tạo.");
            revision = new ConfigurationRevision();
            db.ConfigurationRevisions.Add(revision);
        }
        else if (initialize || document.Version != Convert.ToBase64String(revision.Version))
            throw new ConfigurationConflictException("Cấu hình đã thay đổi ở phiên khác. Hãy tải lại trước khi sửa tiếp.");
        await Validate(document, projectWithNewTemplate, ct);
        await ProjectInformationRules.ValidateConfiguration(db, document, ct);
        var catalogs = await db.ProjectCatalogItems.ToDictionaryAsync(x => x.Id, ct);
        var removedCatalogs = catalogs.Values.Where(x => document.ProjectCatalogItems.All(i => i.Id != x.Id)).ToList();
        if (removedCatalogs.Count > 0)
        {
            db.ProjectCatalogItems.RemoveRange(removedCatalogs);
            await db.SaveChangesAsync(ct);
            foreach (var removed in removedCatalogs) catalogs.Remove(removed.Id);
        }
        // Tạm đổi mã nếu hai danh mục đang hoán đổi (Kind, Code) để tránh đụng unique index khi cập nhật từng dòng.
        var catalogCodeChanged = document.ProjectCatalogItems.Where(i => catalogs.TryGetValue(i.Id, out var t) && (t.Kind != i.Kind || !string.Equals(t.Code, i.Code, StringComparison.OrdinalIgnoreCase))).ToList();
        if (catalogCodeChanged.Count > 0)
        {
            foreach (var item in catalogCodeChanged) catalogs[item.Id].Code = "tmp-" + Guid.NewGuid().ToString("N");
            await db.SaveChangesAsync(ct);
        }
        foreach (var item in document.ProjectCatalogItems)
        {
            if (catalogs.TryGetValue(item.Id, out var target)) db.Entry(target).CurrentValues.SetValues(item);
            else db.ProjectCatalogItems.Add(item);
        }
        var information = await db.ProjectInformationFields.ToDictionaryAsync(x => x.Id, ct);
        foreach (var item in document.ProjectInformationFields)
        {
            if (information.TryGetValue(item.Id, out var target)) db.Entry(target).CurrentValues.SetValues(item);
            else db.ProjectInformationFields.Add(item);
        }
        revision.UpdatedAt = DateTimeOffset.UtcNow;
        revision.SummaryInitialized = true;
        revision.ChartsInitialized = true;
        // Giữ khóa revision tới cuối transaction, ngăn hai thay đổi cấu hình ghi xen kẽ.
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { throw new ConfigurationConflictException("Cấu hình đã thay đổi ở phiên khác. Hãy tải lại trước khi sửa tiếp."); }

        // Xóa các phụ thuộc biểu đồ trước khi cập nhật danh mục tổng hợp trong cùng transaction.
        await db.ChartDefinitions.ExecuteDeleteAsync(ct);
        await db.Set<FieldPlacement>().ExecuteDeleteAsync(ct);
        await db.Set<LayoutRow>().ExecuteDeleteAsync(ct);
        await db.MonthlyLayouts.ExecuteDeleteAsync(ct);
        await db.Set<TemplateFormula>().ExecuteDeleteAsync(ct);
        await db.Set<TemplateMonthlyField>().ExecuteDeleteAsync(ct);
        await db.Set<TemplateProjectField>().ExecuteDeleteAsync(ct);
        await db.ProjectMonthlyFieldConfigs.ExecuteDeleteAsync(ct);
        await db.ProjectFieldConfigs.ExecuteDeleteAsync(ct);

        await db.SummaryFormulas.ExecuteDeleteAsync(ct);
        await db.SummaryProjectColumns.ExecuteDeleteAsync(ct);
        await db.ColumnGroups.ExecuteDeleteAsync(ct);
        await db.SummaryMetrics.ExecuteDeleteAsync(ct);
        await db.SummaryRows.ExecuteDeleteAsync(ct);
        await db.SummaryColumns.ExecuteDeleteAsync(ct);
        db.ColumnGroups.AddRange(document.ColumnGroups);
        db.SummaryProjectColumns.AddRange(document.SummaryProjectColumns);
        db.SummaryMetrics.AddRange(document.MonthlySummaryMetrics);
        db.SummaryColumns.AddRange(document.SummaryColumns);
        db.SummaryRows.AddRange(document.SummaryRows);
        db.SummaryFormulas.AddRange(document.SummaryFormulas);
        foreach (var chart in document.ChartDefinitions)
        {
            for (var i = 0; i < chart.Series.Count; i++)
            {
                chart.Series[i].ChartId = chart.Id;
                chart.Series[i].SortOrder = i;
            }
        }
        db.ChartDefinitions.AddRange(document.ChartDefinitions);

        var columns = await db.MonthlyColumns.ToDictionaryAsync(x => x.Id, ct);
        var removedMonthColumns = columns.Values.Where(x => document.MonthlyColumns.All(c => c.Id != x.Id)).ToList();
        if (removedMonthColumns.Count > 0)
        {
            db.MonthlyColumns.RemoveRange(removedMonthColumns);
            await db.SaveChangesAsync(ct);
            foreach (var removed in removedMonthColumns) columns.Remove(removed.Id);
        }
        // Xóa tạm vai trò nếu có sự chuyển đổi vai trò giữa các cột tháng để tránh đụng unique index IX_MonthlyColumns_Role.
        var roleChanged = document.MonthlyColumns.Where(s => columns.TryGetValue(s.Id, out var t) && t.Role != s.Role && t.Role != null).ToList();
        if (roleChanged.Count > 0)
        {
            foreach (var source in roleChanged) columns[source.Id].Role = null;
            await db.SaveChangesAsync(ct);
        }
        foreach (var source in document.MonthlyColumns)
        {
            if (columns.TryGetValue(source.Id, out var target)) db.Entry(target).CurrentValues.SetValues(source);
            else db.MonthlyColumns.Add(source);
        }

        var fields = await db.FieldDefinitions.ToDictionaryAsync(x => x.Id, ct);
        foreach (var source in document.FieldDefinitions)
        {
            if (fields.TryGetValue(source.Id, out var target)) db.Entry(target).CurrentValues.SetValues(source);
            else db.FieldDefinitions.Add(source);
        }
        var templates = await db.FieldTemplates.ToDictionaryAsync(x => x.Id, ct);
        var removedTemplates = templates.Values.Where(x => document.ProjectFieldTemplates.All(t => t.Id != x.Id)).ToList();
        if (removedTemplates.Count > 0)
        {
            var removedTemplateIds = removedTemplates.Select(template => template.Id).ToList();
            await db.Projects.IgnoreQueryFilters()
                .Where(project => project.DeletedAt != null && project.TemplateId != null && removedTemplateIds.Contains(project.TemplateId))
                .ExecuteUpdateAsync(setters => setters.SetProperty(project => project.TemplateId, (string?)null), ct);
            db.FieldTemplates.RemoveRange(removedTemplates);
        }
        foreach (var source in document.ProjectFieldTemplates)
        {
            if (!templates.TryGetValue(source.Id, out var target))
            {
                target = new FieldTemplate { Id = source.Id, MonthlyLayout = null! };
                db.FieldTemplates.Add(target);
            }
            target.Label = source.Label.Trim();
            target.Description = source.Description;
            target.DisabledFormulaKeys = source.DisabledFormulaKeys;
        }
        await db.SaveChangesAsync(ct);

        foreach (var template in document.ProjectFieldTemplates)
        {
            template.ProjectFields.ForEach(x => x.TemplateId = template.Id);
            template.Fields.ForEach(x => x.TemplateId = template.Id);
            template.Formulas.ForEach(x => { x.TemplateId = template.Id; x.ColumnKey = x.ColumnId ?? ""; });
            db.Set<TemplateProjectField>().AddRange(template.ProjectFields);
            db.Set<TemplateMonthlyField>().AddRange(template.Fields);
            db.Set<TemplateFormula>().AddRange(template.Formulas);
            AddLayout(template.MonthlyLayout, "template:" + template.Id, null, template.Id);
        }
        foreach (var layout in document.ProjectMonthlyLayouts)
            AddLayout(layout, "project:" + layout.ProjectId, layout.ProjectId, null);
        db.ProjectFieldConfigs.AddRange(document.ProjectFieldConfigs);
        db.ProjectMonthlyFieldConfigs.AddRange(document.ProjectMonthlyFieldConfigs);
        await db.SaveChangesAsync(ct);
        if (transaction != null) await transaction.CommitAsync(ct);
        return Convert.ToBase64String(revision.Version);
    }

    private void AddLayout(MonthlyLayout layout, string id, string? projectId, string? templateId)
    {
        layout.Id = id; layout.ProjectId = projectId; layout.TemplateId = templateId;
        layout.Rows.ForEach(row => row.LayoutId = id);
        layout.Placements.ForEach(placement => placement.LayoutId = id);
        db.MonthlyLayouts.Add(layout);
    }

    private async Task Validate(ConfigurationDocument document, Project? projectWithNewTemplate, CancellationToken ct)
    {
        static void Require(bool condition, string message)
        {
            if (!condition) throw new ConfigurationValidationException(message);
        }
        static bool Unique(IEnumerable<string> keys) { var values = keys.ToList(); return values.Distinct().Count() == values.Count; }
        static bool Key(string? value) => !string.IsNullOrWhiteSpace(value) && value.Length <= 100;
        Require(Unique(document.FieldDefinitions.Select(x => x.Id)), "ID trường bị trùng.");
        Require(Unique(document.ProjectFieldTemplates.Select(x => x.Id)), "ID mẫu bị trùng.");
        var fields = document.FieldDefinitions.ToDictionary(x => x.Id);
        Require(document.MonthlyColumns.Count > 0 && Unique(document.MonthlyColumns.Select(x => x.Id)) && document.MonthlyColumns.All(x => Key(x.Id) && !string.IsNullOrWhiteSpace(x.Label) && x.Label.Length <= 300 && Key(x.Code) && x.Role is null or "plan" or "actual"), "Cột tháng không hợp lệ.");
        Require(Unique(document.MonthlyColumns.Where(x => x.Role != null).Select(x => x.Role!)), "Vai trò cột tháng bị trùng.");
        var columnIds = document.MonthlyColumns.Select(x => x.Id).ToHashSet();
        SummaryValidation.Validate(document);
        ChartValidation.Validate(document);
        var removedColumns = await db.MonthlyColumns.Where(x => !columnIds.Contains(x.Id)).Select(x => x.Id).ToListAsync(ct);
        if (removedColumns.Count > 0)
        {
            Require(!await db.ProjectDocumentLinks.AnyAsync(x => x.ColumnId != null && removedColumns.Contains(x.ColumnId), ct),
                "Không thể xóa cột đang có tài liệu đính kèm. Hãy gỡ liên kết ở dự án trước.");
            var removedSet = removedColumns.ToHashSet();
            Require(!await db.MonthlyValues.AnyAsync(x => removedColumns.Contains(x.ColumnId), ct) && !await db.MonthlyFormulaOverrides.AnyAsync(x => removedColumns.Contains(x.ColumnId), ct), "Không thể xóa cột còn dữ liệu hoặc công thức riêng.");
            // Kiểm tra cả tham chiếu cột nằm trong AST của công thức ghi đè để tránh khóa lưu dữ liệu toàn hệ thống.
            bool AstUsesRemovedColumn(System.Text.Json.JsonElement node)
            {
                if (node.ValueKind != System.Text.Json.JsonValueKind.Object) return false;
                if (node.TryGetProperty("kind", out var k) && k.ValueKind == System.Text.Json.JsonValueKind.String && k.GetString() == "fieldReference"
                    && node.TryGetProperty("columnId", out var c) && c.ValueKind == System.Text.Json.JsonValueKind.String && removedSet.Contains(c.GetString()!))
                    return true;
                foreach (var prop in node.EnumerateObject())
                {
                    if (prop.Value.ValueKind == System.Text.Json.JsonValueKind.Object && AstUsesRemovedColumn(prop.Value)) return true;
                    if (prop.Value.ValueKind == System.Text.Json.JsonValueKind.Array && prop.Value.EnumerateArray().Any(AstUsesRemovedColumn)) return true;
                }
                return false;
            }
            var projectOverrides = await db.ProjectFormulaOverrides.AsNoTracking().Select(x => x.Formula).ToListAsync(ct);
            var monthlyOverrides = await db.MonthlyFormulaOverrides.AsNoTracking().Select(x => x.Formula).ToListAsync(ct);
            Require(!projectOverrides.Concat(monthlyOverrides).Any(f => f.ValueKind == System.Text.Json.JsonValueKind.Object && f.TryGetProperty("ast", out var ast) && AstUsesRemovedColumn(ast)),
                "Không thể xóa cột đang được công thức riêng tham chiếu.");
        }
        var templates = document.ProjectFieldTemplates.Select(x => x.Id).ToHashSet();
        var projects = await db.Projects.IgnoreQueryFilters().AsNoTracking().ToListAsync(ct);
        var projectIds = projects.Select(x => x.Id).ToHashSet();
        Require(document.SummaryFormulas.All(f => f.ProjectId == null || projectIds.Contains(f.ProjectId)),
            "Công thức tổng hợp riêng tham chiếu dự án không tồn tại.");
        Require(projects.All(x => x.DeletedAt != null || x.TemplateId == null || templates.Contains(x.TemplateId)),
            "Không thể xóa mẫu đang được dự án sử dụng.");
        var oldFields = await db.FieldDefinitions.AsNoTracking().ToDictionaryAsync(x => x.Id, ct);
        Require(oldFields.Keys.All(fields.ContainsKey), "Trường đã lưu phải được xóa mềm để giữ các dữ liệu và công thức tham chiếu.");
        void CheckAst(System.Text.Json.JsonElement ast, string? ownerId)
        {
            Require(ast.ValueKind == System.Text.Json.JsonValueKind.Object && ast.TryGetProperty("kind", out var kindProp) && kindProp.ValueKind == System.Text.Json.JsonValueKind.String, "Cấu trúc công thức không hợp lệ.");
            var kind = ast.GetProperty("kind").GetString();
            if (kind == "fieldReference")
            {
                Require(ast.TryGetProperty("fieldId", out var id) && id.ValueKind == System.Text.Json.JsonValueKind.String && fields.ContainsKey(id.GetString()!), "Công thức tham chiếu trường không tồn tại.");
                var referenced = fields[ast.GetProperty("fieldId").GetString()!];
                Require(referenced.OwnerType != "project" || referenced.OwnerId == ownerId, "Công thức không được tham chiếu trường riêng của dự án khác.");
                Require(!ast.TryGetProperty("columnId", out var col) || col.ValueKind != System.Text.Json.JsonValueKind.String || columnIds.Contains(col.GetString()!), "Công thức tham chiếu cột không tồn tại.");
            }
            else if (kind == "binary")
            {
                Require(ast.TryGetProperty("left", out _) && ast.TryGetProperty("right", out _), "Biểu thức thiếu toán hạng.");
                CheckAst(ast.GetProperty("left"), ownerId); CheckAst(ast.GetProperty("right"), ownerId);
            }
            else if (kind == "function")
            {
                Require(ast.TryGetProperty("args", out var args) && args.ValueKind == System.Text.Json.JsonValueKind.Array, "Hàm thiếu danh sách đối số.");
                foreach (var argument in ast.GetProperty("args").EnumerateArray()) CheckAst(argument, ownerId);
            }
            else Require(kind is "literal" or "metricReference" or "summaryReference" or "projectColumnReference", "Loại biểu thức không hợp lệ.");
        }
        void CheckFormula(System.Text.Json.JsonElement? formula, string? ownerId)
        {
            if (formula == null || formula.Value.ValueKind == System.Text.Json.JsonValueKind.Null) return;
            Require(formula.Value.ValueKind == System.Text.Json.JsonValueKind.Object && formula.Value.TryGetProperty("ast", out _), "Công thức thiếu AST.");
            CheckAst(formula.Value.GetProperty("ast"), ownerId);
        }
        foreach (var summaryFormula in document.SummaryFormulas)
        {
            if (summaryFormula.ProjectId != null)
                CheckFormula(summaryFormula.Formula, summaryFormula.ProjectId);
        }
        foreach (var field in fields.Values)
        {
            Require(Key(field.Id) && Key(field.Code) && !string.IsNullOrWhiteSpace(field.Label) && field.Label.Length <= 1000, "ID, mã hoặc tên trường không hợp lệ.");
            Require(new[] { "project", "monthly", "calendar" }.Contains(field.Scope), "Phạm vi trường không hợp lệ.");
            Require(new[] { "Number", "Text", "Boolean", "Date" }.Contains(field.SemanticType), "Kiểu dữ liệu không hợp lệ.");
            Require(new[] { "number", "text", "richText", "date", "badge", "progress" }.Contains(field.DisplayMode), "Kiểu hiển thị không hợp lệ.");
            Require(new[] { "manual", "fixed", "formula" }.Contains(field.InputMode), "Cách nhập không hợp lệ.");
            Require(field.OwnerType == "project" ? field.OwnerId != null && projectIds.Contains(field.OwnerId) : new[] { "library", "system" }.Contains(field.OwnerType) && field.OwnerId == null, "Chủ sở hữu trường không hợp lệ.");
            Require(field.ColumnType is "standalone" or "child" && (field.ParentId == null || field.ParentId.Length <= 100), "Loại cột hoặc nhóm cha của trường không hợp lệ.");
            Require(field.DisplayPrecision == null || field.DisplayPrecision is >= 0 and <= 20, "Số chữ số thập phân không hợp lệ.");
            oldFields.TryGetValue(field.Id, out var old);
            Require(old == null || old.Scope == field.Scope && old.OwnerType == field.OwnerType && old.OwnerId == field.OwnerId, "Không thể chuyển chủ sở hữu hoặc phạm vi của trường đã lưu.");
            if (old != null && old.SemanticType != field.SemanticType)
            {
                var hasValues = field.Scope switch
                {
                    "project" => await db.ProjectValues.AsNoTracking().AnyAsync(x => x.FieldId == field.Id, ct),
                    "calendar" => await db.CalendarValues.AsNoTracking().AnyAsync(x => x.FieldId == field.Id, ct),
                    _ => await db.MonthlyValues.AsNoTracking().AnyAsync(x => x.FieldId == field.Id, ct),
                };
                Require(!hasValues, $"Không thể đổi kiểu dữ liệu của trường “{field.Label}” vì đã có giá trị được lưu.");
            }
            CheckFormula(field.Formula, field.OwnerId);
            if (field.ColumnFormulas is { ValueKind: System.Text.Json.JsonValueKind.Array } columnFormulas)
                foreach (var formula in columnFormulas.EnumerateArray()) CheckFormula(formula, field.OwnerId);
        }
        bool Accessible(string projectId, string fieldId, string scope) => fields.TryGetValue(fieldId, out var field) && field.Scope == scope && (field.OwnerType != "project" || field.OwnerId == projectId);
        void Layout(MonthlyLayout layout, HashSet<string> allowed)
        {
            Require(Unique(layout.Rows.Select(x => x.Id)) && layout.Rows.All(x => Key(x.Id) && double.IsFinite(x.SortOrder)), "Hàng bố cục không hợp lệ.");
            var rows = layout.Rows.Select(x => x.Id).ToHashSet();
            Require(Unique(layout.Placements.Select(x => x.FieldId)), "Một trường chỉ được đặt vào một hàng.");
            Require(layout.Placements.All(x => allowed.Contains(x.FieldId) && rows.Contains(x.RowId) && double.IsFinite(x.SortOrder)), "Bố cục chứa trường hoặc hàng không tồn tại.");
        }
        foreach (var template in document.ProjectFieldTemplates)
        {
            Require(Key(template.Id) && !string.IsNullOrWhiteSpace(template.Label) && template.Label.Length <= 1000, "Tên hoặc ID mẫu không hợp lệ.");
            Require(Unique(template.ProjectFields.Select(x => x.FieldId)) && Unique(template.Fields.Select(x => x.FieldId)), "Mẫu chứa trường trùng lặp.");
            Require(template.ProjectFields.All(x => fields.TryGetValue(x.FieldId, out var field) && field.Scope == "project" && field.OwnerType == "library"), "Mẫu chỉ được dùng trường thông tin thuộc thư viện.");
            Require(template.Fields.All(x => fields.TryGetValue(x.FieldId, out var field) && field.Scope == "monthly" && field.OwnerType == "library" && Unique(x.AllowedColumnIds)), "Trường tháng trong mẫu không hợp lệ.");
            Require(template.Fields.All(x => x.AllowedColumnIds.All(columnIds.Contains)), "Mẫu tham chiếu cột không tồn tại.");
            var monthlyIds = template.Fields.Select(x => x.FieldId).ToHashSet();
            var templateIds = monthlyIds.Concat(template.ProjectFields.Select(x => x.FieldId)).ToHashSet();
            Require(Unique(template.Formulas.Select(x => x.FieldId + "|" + x.ColumnId)) && template.Formulas.All(x => templateIds.Contains(x.FieldId) && x.Formula.ValueKind == System.Text.Json.JsonValueKind.Object), "Công thức mẫu không hợp lệ.");
            template.Formulas.ForEach(x => CheckFormula(x.Formula, null));
            Require(template.Formulas.All(x => x.ColumnId == null || columnIds.Contains(x.ColumnId)), "Công thức mẫu dùng cột không tồn tại.");
            Layout(template.MonthlyLayout, monthlyIds);
            Require(template.MonthlyLayout.Placements.Select(x => x.FieldId).ToHashSet().SetEquals(monthlyIds), "Mỗi trường tháng trong mẫu phải có vị trí hiển thị.");
        }
        Require(Unique(document.ProjectMonthlyLayouts.Select(x => x.ProjectId ?? "")), "Bố cục dự án bị trùng.");
        foreach (var layout in document.ProjectMonthlyLayouts)
        {
            Require(layout.ProjectId != null && projectIds.Contains(layout.ProjectId), "Dự án của bố cục không tồn tại.");
            Layout(layout, fields.Values.Where(x => Accessible(layout.ProjectId!, x.Id, "monthly")).Select(x => x.Id).ToHashSet());
        }
        Require(Unique(document.ProjectFieldConfigs.Select(x => x.ProjectId + "|" + x.FieldId)) && document.ProjectFieldConfigs.All(x => projectIds.Contains(x.ProjectId) && Accessible(x.ProjectId, x.FieldId, "project")), "Cấu hình chỉ tiêu dự án không hợp lệ.");
        Require(Unique(document.ProjectMonthlyFieldConfigs.Select(x => x.ProjectId + "|" + x.FieldId)) && document.ProjectMonthlyFieldConfigs.All(x => projectIds.Contains(x.ProjectId) && Accessible(x.ProjectId, x.FieldId, "monthly") && (x.AllowedColumnIds == null || Unique(x.AllowedColumnIds) && x.AllowedColumnIds.All(columnIds.Contains))), "Cấu hình hàng tháng không hợp lệ.");

        var proposedProjects = projects.Select(project => project.Id == projectWithNewTemplate?.Id ? projectWithNewTemplate! : project);
        var conflicts = new MonthlySummaryMappings(document).Conflicts(proposedProjects).ToList();
        if (conflicts.Count > 0)
        {
            // Cho phép sửa từng xung đột cũ. Mọi xung đột mới hoặc thêm hàng vào xung đột cũ đều bị từ chối.
            var previous = await Read(ct);
            var previousConflicts = previous == null ? [] : new MonthlySummaryMappings(previous).Conflicts(projects).ToList();
            var conflict = conflicts.Find(candidate => !previousConflicts.Any(old => old.Includes(candidate)));
            if (conflict != null)
                throw new ConfigurationValidationException(MonthlySummaryMappings.ConflictMessage(conflict, document.MonthlySummaryMetrics));
        }
    }
}
