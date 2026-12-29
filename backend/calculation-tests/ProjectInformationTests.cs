using System.Text.Json;
using backend.Controllers;
using backend.Data;
using backend.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

internal static class ProjectInformationTests
{
    public static async Task Run(KkvDbContext db, ConfigurationStore configurations, CancellationToken ct)
    {
        var transaction = db.Database.CurrentTransaction!;
        const string savepoint = "project_information_tests";
        await transaction.CreateSavepointAsync(savepoint, ct);
        void Check(bool value, string name) { if (!value) throw new Exception("Project information: " + name); }
        async Task Save(ConfigurationDocument config) { await configurations.Save(config, ct); db.ChangeTracker.Clear(); }
        async Task RejectConfig(Action<ConfigurationDocument> edit)
        {
            var config = (await configurations.Read(ct))!; var version = config.Version; edit(config);
            try { await configurations.Save(config, ct); throw new Exception("Invalid project configuration accepted"); }
            catch (ConfigurationValidationException) { }
            db.ChangeTracker.Clear(); Check((await configurations.Read(ct))!.Version == version, "invalid configuration preserves revision");
        }
        try
        {
            var config = (await configurations.Read(ct))!;
            Check(config.ProjectInformationFields.Count == 10, "standard roles seeded");
            config.ProjectCatalogItems.AddRange([
                new() { Id = "info-category", Kind = "category", Code = "INFO-CATEGORY", Label = "Khối thử nghiệm" },
                new() { Id = "info-strategy", Kind = "strategicMeasure", Code = "INFO-STRATEGY", Label = "Định hướng thử nghiệm", ParentId = "info-category" },
                new() { Id = "info-item", Kind = "improvementItem", Code = "INFO-ITEM", Label = "Hạng mục dùng chung", ParentId = "info-strategy" },
                new() { Id = "info-department", Kind = "department", Code = "INFO-DEPARTMENT", Label = "PD test" },
            ]);
            await Save(config);
            var request = new SaveProjectRequest {
                Year = 2026, Name = "Cải tiến sản phẩm A",
                CategoryId = "info-category", StrategicMeasureId = "info-strategy", ImprovementItemId = "info-item", DepartmentId = "info-department",
                TargetName = "Sản phẩm A", TargetCode = "PART-A", StartMonth = 1,
                Description = JsonSerializer.SerializeToElement(new { type = "doc", content = Array.Empty<object>() }),
            };
            var controller = new ProjectsController(db);
            var created = (ObjectResult)await controller.Create(request, ct); Check(created.StatusCode == 201, "create classified project");
            var dto = JsonSerializer.SerializeToElement(created.Value, WorkspaceStore.Json);
            Check(!dto.TryGetProperty("code", out _), "project DTO has no project code");
            Check(!dto.TryGetProperty("deadline", out _), "project DTO has no completion deadline");
            Check(!dto.TryGetProperty("targetDetails", out _), "project DTO has no supplemental target details");
            var sameName = (ObjectResult)await controller.Create(request, ct);
            Check(sameName.StatusCode == 201 && JsonSerializer.SerializeToElement(sameName.Value, WorkspaceStore.Json).GetProperty("id").GetString() != dto.GetProperty("id").GetString(), "duplicate project names have independent internal IDs");
            db.ChangeTracker.Clear();
            var id = dto.GetProperty("id").GetString()!; request.Version = dto.GetProperty("version").GetString();
            Check(dto.GetProperty("name").GetString() == request.Name && dto.GetProperty("improvementItem").GetString() == "Hạng mục dùng chung" && dto.GetProperty("targetCode").GetString() == "PART-A", "name, classification and product code are independent");
            db.ChangeTracker.Clear();
            request.CategoryId = null;
            Check(((ObjectResult)await controller.Update(id, request, ct)).StatusCode == 400, "reject wrong classification branch");
            request.CategoryId = "info-category"; db.ChangeTracker.Clear();
            config = (await configurations.Read(ct))!;
            config.ProjectInformationFields.Single(f => f.Id == "targetCode").Required = true;
            config.ProjectInformationFields.Single(f => f.Id == "targetName").Label = "Đối tượng cải tiến";
            await Save(config);
            request.TargetCode = "";
            Check(((ObjectResult)await controller.Update(id, request, ct)).StatusCode == 400, "configured required fields enforced by server");
            request.TargetCode = "PART-A"; db.ChangeTracker.Clear();
            var saved = (ObjectResult)await controller.Update(id, request, ct); Check(saved.StatusCode is null or 200, "save required information");
            db.ChangeTracker.Clear();
            await RejectConfig(c => c.ProjectCatalogItems.RemoveAll(i => i.Id == "info-item"));
            await RejectConfig(c => c.ProjectCatalogItems.Single(i => i.Id == "info-item").ParentId = "info-category");
            await RejectConfig(c => c.ProjectInformationFields.Single(f => f.Id == "name").Visible = false);
            await RejectConfig(c => c.ProjectInformationFields.Single(f => f.Id == "departmentId").DisplayMode = "richText");
            await RejectConfig(c => c.ProjectInformationFields.Single(f => f.Id == "categoryId").Visible = false);
            config = (await configurations.Read(ct))!;
            config.ProjectCatalogItems.Single(i => i.Id == "info-department").Enabled = false;
            config.ProjectCatalogItems.Single(i => i.Id == "info-category").Label = "Khối đã đổi tên";
            await Save(config);
            var current = (ObjectResult)await controller.Get(id, ct);
            dto = JsonSerializer.SerializeToElement(current.Value, WorkspaceStore.Json);
            Check(dto.GetProperty("category").GetString() == "Khối đã đổi tên" && dto.GetProperty("categoryId").GetString() == "info-category", "rename catalog keeps stable identity");
            request.Version = dto.GetProperty("version").GetString();
            Check(((ObjectResult)await controller.Update(id, request, ct)).StatusCode is null or 200, "existing disabled classification retained");
            Check(((ObjectResult)await controller.Create(request, ct)).StatusCode == 400, "disabled catalog unavailable for new assignments");
            await InlineProjectCatalogTests.Run(db, configurations, ct);
            Console.WriteLine("PASS: normalized project classifications, stable catalog identity, hierarchy validation, configurable required fields and protected catalog deletion.");
        }
        finally { await transaction.RollbackToSavepointAsync(savepoint, ct); db.ChangeTracker.Clear(); }
    }
}
