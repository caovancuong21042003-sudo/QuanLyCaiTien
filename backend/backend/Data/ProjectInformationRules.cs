using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using backend.Controllers;
using backend.Models;
using Microsoft.EntityFrameworkCore;

namespace backend.Data;

public static class ProjectInformationRules
{
    public static IQueryable<Project> WithInformation(this IQueryable<Project> query) => query
        .Include(p => p.Category).Include(p => p.StrategicMeasure).Include(p => p.ImprovementItem).Include(p => p.Department);

    public static List<ProjectInformationField> DefaultFields() => [
        Field("name", "Tên dự án", "classification", "text", 20, true),
        Field("categoryId", "Khối / nhóm", "classification", "select", 30),
        Field("strategicMeasureId", "Định hướng trọng điểm", "classification", "select", 40),
        Field("improvementItemId", "Hạng mục cải tiến", "classification", "select", 50),
        Field("departmentId", "Bộ phận thực hiện", "classification", "select", 60),
        Field("owner", "Người phụ trách", "classification", "text", 70),
        Field("startMonth", "Tháng bắt đầu", "classification", "select", 90, true),
        Field("targetName", "Sản phẩm / thiết bị / phạm vi áp dụng", "target", "multiline", 10),
        Field("targetCode", "Mã sản phẩm / thiết bị", "target", "text", 20),
        Field("description", "Nội dung cải tiến", "description", "richText", 10),
    ];
    private static ProjectInformationField Field(string id, string label, string section, string mode, int order, bool required = false) => new() { Id = id, Label = label, Section = section, DisplayMode = mode, SortOrder = order, Required = required };

    public static async Task ValidateConfiguration(KkvDbContext db, ConfigurationDocument document, CancellationToken ct)
    {
        void Require(bool condition, string message) { if (!condition) throw new ConfigurationValidationException(message); }
        var catalog = document.ProjectCatalogItems;
        Require(catalog.Select(i => i.Id).Distinct().Count() == catalog.Count, "ID danh mục dự án bị trùng.");
        Require(catalog.Select(i => i.Kind + "|" + i.Code.Trim().ToUpperInvariant()).Distinct().Count() == catalog.Count, "Mã danh mục bị trùng trong cùng loại.");
        var byId = catalog.ToDictionary(i => i.Id);
        foreach (var item in catalog)
        {
            Require(!string.IsNullOrWhiteSpace(item.Id) && item.Id.Length <= 100 && !string.IsNullOrWhiteSpace(item.Code) && item.Code.Length <= 100 && !string.IsNullOrWhiteSpace(item.Label) && item.Label.Length <= 1000, "Mã hoặc tên danh mục không hợp lệ.");
            Require(new[] { "category", "strategicMeasure", "improvementItem", "department" }.Contains(item.Kind), "Loại danh mục không hợp lệ.");
            var parentKind = item.Kind switch { "strategicMeasure" => "category", "improvementItem" => "strategicMeasure", _ => null };
            Require(parentKind == null ? item.ParentId == null : item.ParentId != null && byId.TryGetValue(item.ParentId, out var parent) && parent.Kind == parentKind, "Danh mục phải thuộc đúng khối hoặc định hướng cha.");
        }
        var allProjects = await db.Projects.IgnoreQueryFilters().AsNoTracking().ToListAsync(ct);
        foreach (var project in allProjects)
        {
            foreach (var (id, kind) in new[] { (project.CategoryId, "category"), (project.StrategicMeasureId, "strategicMeasure"), (project.ImprovementItemId, "improvementItem"), (project.DepartmentId, "department") })
                Require(id == null || byId.TryGetValue(id, out var item) && item.Kind == kind, "Không thể xóa hoặc đổi loại danh mục đang được dự án sử dụng. Có thể ngừng sử dụng danh mục.");
            Require(project.StrategicMeasureId == null || byId[project.StrategicMeasureId].ParentId == project.CategoryId, "Đổi danh mục cha sẽ làm sai khối của dự án hiện tại.");
            Require(project.ImprovementItemId == null || byId[project.ImprovementItemId].ParentId == project.StrategicMeasureId, "Đổi danh mục cha sẽ làm sai định hướng của dự án hiện tại.");
        }
        var defaults = DefaultFields().ToDictionary(f => f.Id);
        Require(document.ProjectInformationFields.Count == defaults.Count && document.ProjectInformationFields.Select(f => f.Id).Distinct().Count() == defaults.Count, "Cấu hình thông tin dự án phải có đủ các trường chuẩn.");
        foreach (var field in document.ProjectInformationFields)
        {
            Require(defaults.TryGetValue(field.Id, out var standard), "Vai trò thông tin dự án không tồn tại.");
            Require(!string.IsNullOrWhiteSpace(field.Label) && field.Label.Length <= 300 && new[] { "classification", "target", "description" }.Contains(field.Section), "Tên hoặc nhóm thông tin không hợp lệ.");
            Require(field.Visible || !field.Required, "Trường bắt buộc phải được hiển thị.");
            Require(field.Id is not ("name" or "startMonth") || field.Visible && field.Required, "Tên dự án và tháng bắt đầu luôn phải có.");
            var modes = field.Id is "name" or "targetName" or "owner" ? new[] { "text", "multiline" } : new[] { standard!.DisplayMode };
            Require(modes.Contains(field.DisplayMode), "Định dạng không phù hợp với vai trò thông tin.");
        }
        var fieldsById = document.ProjectInformationFields.ToDictionary(f => f.Id);
        foreach (var (child, parent) in new[] { ("strategicMeasureId", "categoryId"), ("improvementItemId", "strategicMeasureId") })
        {
            Require(!fieldsById[child].Visible || fieldsById[parent].Visible, "Trường phân loại con cần hiển thị trường cha để lựa chọn.");
            Require(!fieldsById[child].Required || fieldsById[parent].Required, "Trường phân loại con bắt buộc thì trường cha cũng phải bắt buộc.");
        }
    }

    public static async Task<List<ProjectCatalogItem>> ValidateProject(KkvDbContext db, SaveProjectRequest request, Project? existing, CancellationToken ct)
    {
        var errors = new List<ValidationResult>();
        if (!Validator.TryValidateObject(request, new ValidationContext(request), errors, true) || string.IsNullOrWhiteSpace(request.Name))
            throw new ConfigurationValidationException("Tên hoặc thông tin dự án không hợp lệ.");
        if (existing != null && (request.Year != existing.Year || request.TemplateId != existing.TemplateId))
            throw new ConfigurationValidationException("Không được đổi năm hoặc mẫu khi sửa thông tin dự án.");
        if (request.Description.ValueKind != JsonValueKind.Object || !request.Description.TryGetProperty("type", out var type) || type.ValueKind != JsonValueKind.String || type.GetString() != "doc")
            throw new ConfigurationValidationException("Nội dung cải tiến phải là tài liệu hợp lệ.");
        var items = await db.ProjectCatalogItems.AsNoTracking().ToDictionaryAsync(i => i.Id, ct);
        foreach (var tracked in db.ChangeTracker.Entries<ProjectCatalogItem>().Where(e => e.State == EntityState.Added)) items[tracked.Entity.Id] = tracked.Entity;
        var created = ResolveCatalogs(request, items);
        foreach (var (id, oldId, kind) in new[] { (request.CategoryId, existing?.CategoryId, "category"), (request.StrategicMeasureId, existing?.StrategicMeasureId, "strategicMeasure"), (request.ImprovementItemId, existing?.ImprovementItemId, "improvementItem"), (request.DepartmentId, existing?.DepartmentId, "department") })
            if (id != null && (!items.TryGetValue(id, out var item) || item.Kind != kind || !item.Enabled && id != oldId))
                throw new ConfigurationValidationException("Danh mục không tồn tại, đã ngừng sử dụng hoặc không đúng loại.");
        if (request.StrategicMeasureId != null && items[request.StrategicMeasureId].ParentId != request.CategoryId || request.ImprovementItemId != null && items[request.ImprovementItemId].ParentId != request.StrategicMeasureId)
            throw new ConfigurationValidationException("Khối, định hướng và hạng mục cải tiến không cùng nhánh.");
        var fields = await db.ProjectInformationFields.AsNoTracking().Where(f => f.Required && f.Visible).ToListAsync(ct);
        var json = JsonSerializer.SerializeToElement(request, WorkspaceStore.Json);
        foreach (var field in fields)
        {
            var value = json.TryGetProperty(field.Id, out var property) ? property : default;
            bool HasContent(JsonElement node) => node.ValueKind switch
            {
                JsonValueKind.String => !string.IsNullOrWhiteSpace(node.GetString()),
                JsonValueKind.Object => node.TryGetProperty("text", out var text) && text.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(text.GetString()) || node.TryGetProperty("content", out var content) && content.ValueKind == JsonValueKind.Array && content.EnumerateArray().Any(HasContent),
                JsonValueKind.Number => true,
                _ => false,
            };
            if (!HasContent(value)) throw new ConfigurationValidationException($"{field.Label} không được để trống.");
        }
        return created;
    }

    private static List<ProjectCatalogItem> ResolveCatalogs(SaveProjectRequest request, Dictionary<string, ProjectCatalogItem> items)
    {
        var drafts = request.CatalogDrafts;
        if (drafts == null || drafts.Count == 0) return [];
        if (drafts.Keys.Any(key => !new[] { "categoryId", "strategicMeasureId", "improvementItemId", "departmentId" }.Contains(key)))
            throw new ConfigurationValidationException("Loại danh mục nhập mới không hợp lệ.");
        string Label(string value) => System.Text.RegularExpressions.Regex.Replace(value.Normalize(System.Text.NormalizationForm.FormKC).Trim(), @"\s+", " ");
        var created = new List<ProjectCatalogItem>();
        string? Resolve(string role, string kind, string? parent, string? selected)
        {
            if (!drafts.TryGetValue(role, out var text)) return selected;
            if (string.IsNullOrWhiteSpace(text) || text.Length > 1000) throw new ConfigurationValidationException("Tên danh mục mới phải có từ 1 đến 1.000 ký tự.");
            if (kind is "strategicMeasure" or "improvementItem" && parent == null) throw new ConfigurationValidationException("Nhập hoặc chọn danh mục cha trước.");
            var label = Label(text);
            var found = items.Values.Where(i => i.Kind == kind && i.ParentId == parent && Label(i.Label).Equals(label, StringComparison.OrdinalIgnoreCase))
                .OrderByDescending(i => i.Id == selected).ThenByDescending(i => i.Enabled).ThenBy(i => i.Id).FirstOrDefault();
            if (found != null) return found.Id;
            var id = "catalog-" + Guid.NewGuid().ToString("N");
            var item = new ProjectCatalogItem { Id = id, Kind = kind, Code = id, Label = label, ParentId = parent, Enabled = true, SortOrder = items.Values.Where(i => i.Kind == kind).Select(i => i.SortOrder).DefaultIfEmpty(0).Max() + 10 };
            items.Add(id, item); created.Add(item);
            return id;
        }
        request.CategoryId = Resolve("categoryId", "category", null, request.CategoryId);
        request.StrategicMeasureId = Resolve("strategicMeasureId", "strategicMeasure", request.CategoryId, request.StrategicMeasureId);
        request.ImprovementItemId = Resolve("improvementItemId", "improvementItem", request.StrategicMeasureId, request.ImprovementItemId);
        request.DepartmentId = Resolve("departmentId", "department", null, request.DepartmentId);
        return created;
    }

    public static async Task StageCatalogs(KkvDbContext db, List<ProjectCatalogItem> catalogs, CancellationToken ct)
    {
        if (catalogs.Count == 0) return;
        db.ProjectCatalogItems.AddRange(catalogs);
        var revision = await db.ConfigurationRevisions.SingleOrDefaultAsync(ct) ?? throw new ConfigurationConflictException("Chưa khởi tạo cấu hình dự án.");
        revision.UpdatedAt = DateTimeOffset.UtcNow;
    }
}
