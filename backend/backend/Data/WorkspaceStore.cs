using System.Data;
using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using backend.Controllers;
using backend.Models;
using Microsoft.EntityFrameworkCore;

namespace backend.Data;

public sealed class WorkspaceStore(KkvDbContext db, ConfigurationStore configurations, ProjectDataStore values)
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };
    public static readonly HashSet<string> ConfigCollections = ["projectCatalogItems", "projectInformationFields", "monthlyColumns", "fieldDefinitions", "projectFieldTemplates", "projectMonthlyLayouts", "projectFieldConfigs", "projectMonthlyFieldConfigs", "summaryProjectColumns", "columnGroups", "monthlySummaryMetrics", "summaryColumns", "summaryRows", "summaryFormulas", "chartDefinitions"];
    public static readonly HashSet<string> DataCollections = ["fieldValues", "monthlyValues", "calendarValues", "projectFormulaOverrides", "formulaOverrides"];
    public static void ValidateScope(WorkspaceScope scope)
    {
        if (scope.Year is < 1900 or > 9999 || !new[] { "list", "project", "structure", "formula", "summary", "table", "charts" }.Contains(scope.View) || scope.ProjectId?.Length > 100)
            throw new ConfigurationValidationException("Phạm vi dữ liệu không hợp lệ.");
        if (scope.View == "project" && string.IsNullOrWhiteSpace(scope.ProjectId)) throw new ConfigurationValidationException("Chọn dự án cần tải.");
    }
    private async Task<List<Project>> Projects(WorkspaceScope scope, CancellationToken ct) => await db.Projects.AsNoTracking().WithInformation().Where(p => p.Year == scope.Year).OrderBy(p => p.Name).ThenBy(p => p.Id).ToListAsync(ct);
    private static List<string> ScopeIds(WorkspaceScope scope, List<Project> projects)
    {
        if (scope.ProjectId != null)
        {
            if (projects.All(p => p.Id != scope.ProjectId)) throw new ConfigurationValidationException("Dự án không tồn tại trong năm đã chọn.");
            return [scope.ProjectId];
        }
        if (scope.View == "formula") return projects.Take(1).Select(p => p.Id).ToList();
        return scope.View is "list" or "structure" ? [] : projects.Select(p => p.Id).ToList();
    }
    public async Task<WorkspaceDocument> Read(WorkspaceScope scope, CancellationToken ct)
    {
        ValidateScope(scope);
        await using var transaction = db.Database.CurrentTransaction == null ? await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct) : null;
        if (transaction != null) await WorkspaceWriteLock.AcquireShared(db, ct);
        var projects = await Projects(scope, ct);
        var ids = ScopeIds(scope, projects);
        var config = await configurations.Read(ct, ids) ?? throw new ConfigurationConflictException("Chưa khởi tạo cấu hình máy chủ.");
        var data = await values.Read(ct, scope.Year, ids, scope.View is "project" or "formula") ?? throw new ConfigurationConflictException("Chưa khởi tạo dữ liệu máy chủ.");
        if (scope.View is "list" or "structure" or "summary")
        {
            data.FieldValues.Clear(); data.FormulaOverrides.Clear(); data.ProjectFormulaOverrides.Clear();
        }
        var metricCounts = scope.View is "structure" or "summary"
            ? await CountMonthlySummaryMappings(projects, config, ids.Count == projects.Count, ct)
            : null;
        var years = await db.Projects.AsNoTracking().Select(p => p.Year).Distinct().OrderBy(y => y).ToListAsync(ct);
        if (transaction != null) await transaction.CommitAsync(ct);
        return new(scope, projects.Select(ProjectsController.ToDto).ToList(), years, config, data, metricCounts);
    }

    public async Task<SummaryExportResult> ExportSummaryTable(
        WorkspaceTableExportRequest request,
        ProjectDocumentStorage? storage,
        CancellationToken ct)
    {
        var year = request.Year;
        if (year is < 1900 or > 9999) throw new ConfigurationValidationException("Năm dữ liệu không hợp lệ.");
        if (request.FilteredProjectIds?.Count > 10000) throw new ConfigurationValidationException("Danh sách dự án lọc quá lớn.");
        var mode = (request.Mode ?? "xlsx").Trim().ToLowerInvariant();
        if (mode is not ("xlsx" or "zip")) throw new ConfigurationValidationException("Định dạng xuất không hợp lệ (chỉ hỗ trợ xlsx hoặc zip).");
        var language = (request.Language ?? "vi").Trim().ToLowerInvariant();
        if (language is not ("vi" or "ja" or "vi-ja")) throw new ConfigurationValidationException("Ngôn ngữ xuất không hợp lệ (hỗ trợ: vi, ja, vi-ja).");

        var localizationStore = new LocalizationStore(db);
        if (language != "vi") await localizationStore.EnsureTable(ct);

        await using var transaction = db.Database.CurrentTransaction == null
            ? await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct) : null;
        if (transaction != null) await WorkspaceWriteLock.AcquireShared(db, ct);
        var scope = new WorkspaceScope(year, "table");
        var projects = await Projects(scope, ct);
        var ids = projects.Select(p => p.Id).ToList();
        var config = await configurations.Read(ct, ids) ?? throw new ConfigurationConflictException("Chưa khởi tạo cấu hình máy chủ.");
        var data = await values.Read(ct, year, ids, includeMonthlyValues: true) ?? throw new ConfigurationConflictException("Chưa khởi tạo dữ liệu máy chủ.");

        var documents = new List<ProjectDocument>();
        if (request.IncludeDocuments && ids.Count > 0)
        {
            documents = await db.ProjectDocuments.AsNoTracking()
                .Include(d => d.Links)
                .Where(d => d.DeletedAt == null && ids.Contains(d.ProjectId))
                .OrderBy(d => d.CreatedAt).ThenBy(d => d.Id)
                .ToListAsync(ct);
        }
        var localizedTexts = language != "vi"
            ? await db.LocalizedTexts.AsNoTracking().Where(x => x.Language == "ja").ToListAsync(ct)
            : [];
        if (transaction != null) await transaction.CommitAsync(ct);

        Stream? OpenDocument(Guid documentId)
        {
            if (storage == null) return null;
            try { return storage.Open(documentId); }
            catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException or IOException) { return null; }
        }

        var options = new SummaryExportOptions(
            Mode: mode,
            IncludeDocuments: request.IncludeDocuments,
            IncludeCharts: request.IncludeCharts,
            HideParametersSheet: request.HideParametersSheet,
            Language: language);

        return SummaryTableExcelExporter.ExportDetailed(
            year, config, data, projects, request.FilteredProjectIds, documents, OpenDocument, options, localizedTexts);
    }

    private async Task<Dictionary<string, int>> CountMonthlySummaryMappings(
        List<Project> projects, ConfigurationDocument configuration, bool hasAllProjects, CancellationToken ct)
    {
        if (projects.Count == 0 || configuration.MonthlySummaryMetrics.Count == 0) return [];
        if (hasAllProjects) return new MonthlySummaryMappings(configuration).CountProjects(projects);

        // Trang cấu hình chỉ nhận số đếm. Cấu hình riêng và giá trị nhập không được thêm vào payload.
        var projectIds = projects.Select(project => project.Id).ToList();
        var definitions = await db.FieldDefinitions.AsNoTracking()
            .Where(field => field.Scope == "monthly" && field.DeletedAt == null &&
                field.OwnerType == "project" && field.OwnerId != null && projectIds.Contains(field.OwnerId))
            .ToListAsync(ct);
        var overrides = await db.ProjectMonthlyFieldConfigs.AsNoTracking()
            .Where(item => projectIds.Contains(item.ProjectId)).ToListAsync(ct);
        return new MonthlySummaryMappings(
            configuration.FieldDefinitions.Where(field => field.OwnerType != "project").Concat(definitions),
            configuration.ProjectFieldTemplates, overrides).CountProjects(projects);
    }
    public async Task<int?> CountTemplateFormulaProjects(string templateId, string fieldId, string? columnId, CancellationToken ct)
    {
        var monthly = columnId != null;
        var fieldExists = await db.FieldDefinitions.AsNoTracking().AnyAsync(
            field => field.Id == fieldId && field.DeletedAt == null &&
                field.Scope == (monthly ? "monthly" : "project"), ct);
        var template = await db.FieldTemplates.AsNoTracking().AsSplitQuery()
            .Include(item => item.ProjectFields).Include(item => item.Fields).Include(item => item.Formulas)
            .FirstOrDefaultAsync(item => item.Id == templateId, ct);
        if (!fieldExists || template == null || template.DisabledFormulaKeys.Contains($"{fieldId}|{columnId}") ||
            !template.Formulas.Any(item => item.FieldId == fieldId && item.ColumnId == columnId))
            return null;

        var projects = db.Projects.AsNoTracking().Where(project => project.TemplateId == templateId);
        if (columnId == null)
        {
            var membersProject = await projects.Select(project => project.Id).ToListAsync(ct);
            var templateProjectField = template.ProjectFields.Find(item => item.FieldId == fieldId);
            var templateVisible = templateProjectField?.Visible ?? true;
            var projectVisibility = await db.ProjectFieldConfigs.AsNoTracking()
                .Where(item => item.FieldId == fieldId && projects.Any(project => project.Id == item.ProjectId))
                .ToDictionaryAsync(item => item.ProjectId, item => item.Visible, ct);
            var overridden = (await db.ProjectFormulaOverrides.AsNoTracking()
                .Where(rule => rule.FieldId == fieldId && projects.Any(project => project.Id == rule.ProjectId))
                .Select(rule => rule.ProjectId)
                .ToListAsync(ct)).ToHashSet();
            return membersProject.Count(projectId =>
            {
                if (overridden.Contains(projectId)) return false;
                projectVisibility.TryGetValue(projectId, out var visibleOverride);
                return visibleOverride ?? templateVisible;
            });
        }

        var members = await projects.Select(project => new { project.Id, project.Year }).ToListAsync(ct);
        var configByProject = await db.ProjectMonthlyFieldConfigs.AsNoTracking()
            .Where(item => item.FieldId == fieldId && projects.Any(project => project.Id == item.ProjectId))
            .ToDictionaryAsync(item => item.ProjectId, item => new { item.Visible, item.AllowedColumnIds }, ct);
        var templateMonthlyField = template.Fields.Find(item => item.FieldId == fieldId);
        var templateMonthlyVisible = templateMonthlyField?.Visible ?? true;
        var templateColumns = templateMonthlyField?.AllowedColumnIds;
        var overrides = await db.MonthlyFormulaOverrides.AsNoTracking()
            .Where(rule => rule.FieldId == fieldId && rule.ColumnId == columnId &&
                (rule.ProjectId == null || projects.Any(project => project.Id == rule.ProjectId)))
            .Select(rule => new { rule.Year, rule.ProjectId, rule.Months }).ToListAsync(ct);
        var overridesByYear = overrides.ToLookup(rule => rule.Year);

        return members.Count(project =>
        {
            configByProject.TryGetValue(project.Id, out var projectConfig);
            if (!(projectConfig?.Visible ?? templateMonthlyVisible)) return false;
            var allowed = projectConfig?.AllowedColumnIds ?? templateColumns;
            if (allowed != null && !allowed.Contains(columnId)) return false;
            var coveredMonths = overridesByYear[project.Year]
                .Where(rule => rule.ProjectId == null || rule.ProjectId == project.Id)
                .SelectMany(rule => rule.Months).ToHashSet();
            return Enumerable.Range(1, 12).Any(month => !coveredMonths.Contains(month));
        });
    }

    public async Task<WorkspaceDocument> Save(WorkspacePatch patch, CancellationToken ct)
    {
        ValidateScope(patch.Scope);
        if (patch.Changes.Count is 0 or > 10000) throw new ConfigurationValidationException("Số thay đổi không hợp lệ.");
        if (patch.Changes.Select(c => c.Collection + "|" + c.Key).Distinct().Count() != patch.Changes.Count) throw new ConfigurationValidationException("Thay đổi trùng khóa.");
        await using var transaction = db.Database.CurrentTransaction == null ? await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct) : null;
        var ambient = db.Database.CurrentTransaction!;
        var savepoint = "ws" + Guid.NewGuid().ToString("N")[..28];
        if (transaction == null) await ambient.CreateSavepointAsync(savepoint, ct);
        try
        {
            await WorkspaceWriteLock.Acquire(db, ct);
            var projectIds = ScopeIds(patch.Scope, await Projects(patch.Scope, ct)).ToHashSet();
            var projectChanges = new List<(Project Project, SaveProjectRequest Request)>();
            var config = await configurations.Read(ct) ?? throw new ConfigurationConflictException("Chưa khởi tạo cấu hình.");
            var data = await values.Read(ct) ?? throw new ConfigurationConflictException("Chưa khởi tạo dữ liệu.");
            var configJson = JsonSerializer.SerializeToNode(config, Json)!.AsObject();
            var dataJson = JsonSerializer.SerializeToNode(data, Json)!.AsObject();
            foreach (var change in patch.Changes)
            {
                ct.ThrowIfCancellationRequested();
                if (change.Collection == "projects")
                {
                    if (!projectIds.Contains(change.Key) || change.Before == null || change.Value == null)
                        throw new ConfigurationValidationException("Chỉ sửa thông tin dự án đang mở; tạo/xóa dùng thao tác riêng.");
                    var project = await db.Projects.WithInformation().SingleAsync(p => p.Id == change.Key, ct);
                    if (!JsonNode.DeepEquals(JsonSerializer.SerializeToNode(ProjectsController.ToDto(project), Json), change.Before))
                        throw new ConfigurationConflictException("Thông tin dự án đã được phiên khác thay đổi. Bản nháp được giữ.");
                    if (change.Value["id"]?.GetValue<string>() != project.Id) throw new ConfigurationValidationException("Không được đổi ID dự án.");
                    var node = change.Value.DeepClone();
                    SaveProjectRequest request;
                    try { request = node.Deserialize<SaveProjectRequest>(Json) ?? throw new ConfigurationValidationException("Thông tin dự án không hợp lệ."); }
                    catch (JsonException) { throw new ConfigurationValidationException("Thông tin dự án không đúng định dạng."); }
                    var errors = new List<ValidationResult>();
                    if (!Validator.TryValidateObject(request, new ValidationContext(request), errors, true) || request.Year != project.Year || request.TemplateId != project.TemplateId)
                        throw new ConfigurationValidationException("Thông tin dự án không hợp lệ; không được đổi năm hoặc mẫu khi sửa thông tin.");
                    projectChanges.Add((project, request));
                    continue;
                }
                if (!ConfigCollections.Contains(change.Collection) && !DataCollections.Contains(change.Collection)) throw new ConfigurationValidationException("Không được sửa collection này.");
                var root = ConfigCollections.Contains(change.Collection) ? configJson : dataJson;
                var list = root[change.Collection]!.AsArray();
                var current = list.SingleOrDefault(node => Key(change.Collection, node!) == change.Key);
                if (!JsonNode.DeepEquals(current, change.Before)) throw new ConfigurationConflictException("Bản ghi đã được phiên khác thay đổi. Bản nháp được giữ; hãy tải bản máy chủ trước khi sửa tiếp.");
                foreach (var node in new[] { change.Before, change.Value }.Where(n => n != null))
                {
                    if (node is not JsonObject || Key(change.Collection, node) != change.Key) throw new ConfigurationValidationException("Không được đổi khóa của bản ghi.");
                    CheckOwnership(change.Collection, node, patch.Scope, projectIds);
                }
                if (current != null) list.Remove(current);
                if (change.Value != null) list.Add(change.Value.DeepClone());
            }
            var configChanged = patch.Changes.Any(c => ConfigCollections.Contains(c.Collection));
            var dataChanged = patch.Changes.Any(c => DataCollections.Contains(c.Collection));
            // Giữ thứ tự khóa Projects -> Configuration -> Data thống nhất với luồng đọc Serializable để tránh deadlock.
            if (projectChanges.Count > 0 && (configChanged || dataChanged))
            {
                foreach (var (project, _) in projectChanges)
                    await db.Database.ExecuteSqlInterpolatedAsync($"SELECT Id FROM Projects WITH (XLOCK, ROWLOCK) WHERE Id = {project.Id}", ct);
            }
            try
            {
                if (configChanged) await configurations.Save(configJson.Deserialize<ConfigurationDocument>(Json) ?? throw new ConfigurationValidationException("Cấu hình không hợp lệ."), ct);
                if (dataChanged) await values.Save(dataJson.Deserialize<ProjectDataDocument>(Json) ?? throw new ConfigurationValidationException("Dữ liệu không hợp lệ."), ct);
            }
            catch (JsonException) { throw new ConfigurationValidationException("Dữ liệu gửi lên không đúng định dạng."); }
            foreach (var (project, request) in projectChanges) { var catalogs = await ProjectInformationRules.ValidateProject(db, request, project, ct); await ProjectInformationRules.StageCatalogs(db, catalogs, ct); ProjectsController.Apply(project, request); }
            try { if (projectChanges.Count > 0) await db.SaveChangesAsync(ct); }
            catch (DbUpdateConcurrencyException) { throw new ConfigurationConflictException("Dự án đã được phiên khác thay đổi."); }
            var result = await Read(patch.Scope, ct);
            if (transaction != null) await transaction.CommitAsync(ct);
            return result;
        }
        catch
        {
            if (transaction == null) await ambient.RollbackToSavepointAsync(savepoint, ct);
            db.ChangeTracker.Clear();
            throw;
        }
    }
    private static void CheckOwnership(string collection, JsonNode node, WorkspaceScope scope, HashSet<string> ids)
    {
        string? ReadString(string prop) => node[prop] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
        var project = ReadString("projectId");
        if (collection == "fieldDefinitions" && ReadString("ownerType") == "project") project = ReadString("ownerId");
        if (project != null && !ids.Contains(project)) throw new ConfigurationValidationException("Bản ghi nằm ngoài phạm vi dự án đang mở.");
        if (DataCollections.Contains(collection) && node["year"] is JsonNode year)
        {
            if (year is not JsonValue yv || !yv.TryGetValue<int>(out var y) || y != scope.Year)
                throw new ConfigurationValidationException("Bản ghi nằm ngoài năm đang mở.");
        }
        if (scope.View is "list" or "structure" or "table" or "charts" or "summary" && DataCollections.Contains(collection) && collection != "calendarValues")
            throw new ConfigurationValidationException("Mở chi tiết dự án hoặc trình công thức để sửa giá trị.");
    }
    public static string Key(string collection, JsonNode node)
    {
        string Text(string name) => node[name]?.ToString() ?? "";
        return collection switch
        {
            "fieldValues" or "projectFieldConfigs" or "projectMonthlyFieldConfigs" => Text("projectId") + "|" + Text("fieldId"),
            "monthlyValues" => string.Join('|', new[] { "projectId", "fieldId", "year", "month", "columnId" }.Select(Text)),
            "calendarValues" => string.Join('|', new[] { "fieldId", "year", "month" }.Select(Text)),
            "projectMonthlyLayouts" => Text("projectId"),
            _ => Text("id")
        };
    }
}
