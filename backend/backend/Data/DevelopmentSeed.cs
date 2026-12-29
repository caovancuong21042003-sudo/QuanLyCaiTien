using System.Text.Json;
using backend.Models;
using Microsoft.EntityFrameworkCore;

namespace backend.Data;

public static class DevelopmentSeed
{
    public static async Task Run(KkvDbContext db)
    {
        if (await db.Projects.IgnoreQueryFilters().AnyAsync())
            throw new InvalidOperationException("Demo seed requires an empty Projects table.");
        foreach (var id in new[] { "quality", "cycle", "custom" })
            if (!await db.FieldTemplates.AnyAsync(template => template.Id == id))
                db.FieldTemplates.Add(new FieldTemplate { Id = id, Label = id, MonthlyLayout = null! });
        await db.SaveChangesAsync();
        var catalogs = new Dictionary<string, ProjectCatalogItem>();
        string Item(string kind, string label, string? parent = null)
        {
            var normalized = new string(label.Normalize(System.Text.NormalizationForm.FormD).Where(c => System.Globalization.CharUnicodeInfo.GetUnicodeCategory(c) != System.Globalization.UnicodeCategory.NonSpacingMark).ToArray());
            var slug = System.Text.RegularExpressions.Regex.Replace(normalized, "[^a-zA-Z0-9]+", "-");
            var id = kind == "category" ? "production" : kind + "-" + slug[..Math.Min(slug.Length, 60)];
            catalogs.TryAdd(id, new() { Id = id, Kind = kind, Code = id, Label = label, ParentId = parent });
            return id;
        }
        var category = Item("category", "Khối sản xuất");
        var projects = new List<Project> {
            Create("project-1", "Giảm lỗi", "Nâng cao năng suất", "Sản xuất", "An", "Vỏ A-YY8 VN082311-0060", "quality", "Lắp tấm chịu áp, kiểm tra tiếp xúc và bổ sung Oni land."),
            Create("project-2", "Giảm lỗi", "Nâng cao năng suất", "Chất lượng", "Bình", "HOUSING, MCV, EV", "quality", "Khi khởi động, giảm số shot loại bỏ."),
            Create("project-3", "Rút ngắn chu kỳ", "Nâng cao năng suất", "Kỹ thuật", "Cường", "COVER FRONT CONTAINER COLOR ASSY(XH)", "cycle", "Cải tiến thao tác, đồ gá và dây chuyền lắp ráp."),
            Create("project-4", "Giảm sử dụng máy nén khí nhà máy", "Tiết kiệm năng lượng", "Bảo trì", "Dũng", "Hệ thống khí nén", null, "Xác nhận hiệu quả bằng thiết bị phát hiện rò khí.") };
        var labels = new[] { ("Giảm lỗi", "Nâng cao năng suất", "Sản xuất"), ("Giảm lỗi", "Nâng cao năng suất", "Chất lượng"), ("Rút ngắn chu kỳ", "Nâng cao năng suất", "Kỹ thuật"), ("Giảm sử dụng máy nén khí nhà máy", "Tiết kiệm năng lượng", "Bảo trì") };
        for (var i = 0; i < projects.Count; i++)
        {
            var (item, measure, department) = labels[i];
            projects[i].CategoryId = category;
            projects[i].StrategicMeasureId = Item("strategicMeasure", measure, category);
            projects[i].ImprovementItemId = Item("improvementItem", item, projects[i].StrategicMeasureId);
            projects[i].DepartmentId = Item("department", department);
        }
        foreach (var item in catalogs.Values) if (!await db.ProjectCatalogItems.AnyAsync(x => x.Id == item.Id)) db.ProjectCatalogItems.Add(item);
        db.Projects.AddRange(projects);
        await db.SaveChangesAsync();
    }

    private static Project Create(string id, string item, string measure, string department, string owner, string target, string? template, string description) => new()
    {
        Id = id,
        Year = 2026,
        Name = item + " · " + target,
        Owner = owner,
        TargetName = target,
        TemplateId = template,
        StartMonth = 1,
        DescriptionJson = JsonSerializer.Serialize(new
        {
            type = "doc",
            content = new[] { new { type = "paragraph", content = new[] { new { type = "text", text = description } } } }
        })
    };
}
