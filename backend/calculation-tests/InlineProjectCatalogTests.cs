using System.Text.Json;
using backend.Controllers;
using backend.Data;
using backend.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

internal static class InlineProjectCatalogTests
{
    public static async Task Run(KkvDbContext db, ConfigurationStore configurations, CancellationToken ct)
    {
        void Check(bool value, string message) { if (!value) throw new Exception("Inline catalogs: " + message); }
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var labels = new Dictionary<string, string> {
            ["categoryId"] = "  Khối   nhập trực tiếp " + suffix,
            ["strategicMeasureId"] = "Định hướng mới " + suffix,
            ["improvementItemId"] = "Hạng mục mới " + suffix,
            ["departmentId"] = "PD mới " + suffix,
        };
        SaveProjectRequest Request() => new() {
            Name = "Dự án nhập trực tiếp", Year = 2026, StartMonth = 1,
            TargetCode = "PART-INLINE", Description = JsonSerializer.SerializeToElement(new { type = "doc", content = Array.Empty<object>() }),
            CatalogDrafts = new(labels),
        };
        var before = (await configurations.Read(ct))!;
        var count = before.ProjectCatalogItems.Count;
        var controller = new ProjectsController(db);
        var first = (ObjectResult)await controller.Create(Request(), ct);
        Check(first.StatusCode == 201, "create project with new classification chain");
        var firstDto = JsonSerializer.SerializeToElement(first.Value, WorkspaceStore.Json);
        var firstId = firstDto.GetProperty("id").GetString()!;
        db.ChangeTracker.Clear();
        var saved = (await configurations.Read(ct))!;
        Check(saved.ProjectCatalogItems.Count == count + 4 && saved.Version != before.Version, "catalogs saved and shared revision updated atomically");
        Check(firstDto.GetProperty("category").GetString() == "Khối nhập trực tiếp " + suffix, "normalize whitespace in label");
        var secondRequest = Request();
        secondRequest.CatalogDrafts = labels.ToDictionary(p => p.Key, p => p.Value.ToUpperInvariant() + "   ");
        var second = (ObjectResult)await controller.Create(secondRequest, ct);
        Check(second.StatusCode == 201, "create second project using typed existing names");
        var secondDto = JsonSerializer.SerializeToElement(second.Value, WorkspaceStore.Json);
        foreach (var role in labels.Keys) Check(firstDto.GetProperty(role).GetString() == secondDto.GetProperty(role).GetString(), "reuse catalog ID for " + role);
        db.ChangeTracker.Clear();
        Check((await configurations.Read(ct))!.ProjectCatalogItems.Count == count + 4, "no duplicate typed catalogs");
        var branchRequest = Request(); branchRequest.CatalogDrafts!["categoryId"] = "Khối khác " + suffix;
        var branch = (ObjectResult)await controller.Create(branchRequest, ct);
        Check(branch.StatusCode == 201, "create same names under another branch");
        var branchDto = JsonSerializer.SerializeToElement(branch.Value, WorkspaceStore.Json);
        Check(branchDto.GetProperty("strategicMeasureId").GetString() != firstDto.GetProperty("strategicMeasureId").GetString() && branchDto.GetProperty("improvementItemId").GetString() != firstDto.GetProperty("improvementItemId").GetString(), "different branches have independent IDs");
        db.ChangeTracker.Clear();
        var invalid = Request(); invalid.CatalogDrafts = new() { ["strategicMeasureId"] = "Thiếu khối " + suffix };
        Check(((ObjectResult)await controller.Create(invalid, ct)).StatusCode == 400, "reject missing parent without creating orphan catalogs");
        db.ChangeTracker.Clear();
        var workspace = new WorkspaceStore(db, configurations, new ProjectDataStore(db));
        var scope = new WorkspaceScope(2026, "project", firstId);
        var document = await workspace.Read(scope, ct);
        var original = document.Projects.Select(p => JsonSerializer.SerializeToNode(p, WorkspaceStore.Json)!).Single(p => p["id"]!.GetValue<string>() == firstId);
        var changed = original.DeepClone();
        var failureMarker = "INLINE-ROLLBACK-" + Guid.NewGuid().ToString("N");
        changed["targetCode"] = failureMarker;
        changed["catalogDrafts"] = JsonSerializer.SerializeToNode(new Dictionary<string, string> { ["departmentId"] = "Phải rollback " + suffix });
        // DDL CHECK literals cannot be SQL parameters; the marker contains only a fixed prefix and a generated hexadecimal GUID.
#pragma warning disable EF1002
        // DDL CHECK literals cannot be SQL parameters; the marker contains only a fixed prefix and a generated hexadecimal GUID.
#pragma warning disable EF1002
        await db.Database.ExecuteSqlRawAsync($"ALTER TABLE [Projects] ADD CONSTRAINT [CK_InlineCatalogRollback] CHECK ([TargetCode] <> N'{failureMarker}')", ct);
#pragma warning restore EF1002
#pragma warning restore EF1002
        try
        {
            try { await workspace.Save(new() { Scope = scope, Changes = [new("projects", firstId, original, changed)] }, ct); throw new Exception("Accepted forced database failure"); }
            catch (DbUpdateException) { }
        }
        finally { await db.Database.ExecuteSqlRawAsync("ALTER TABLE [Projects] DROP CONSTRAINT [CK_InlineCatalogRollback]", ct); }
        db.ChangeTracker.Clear();
        var restored = (await configurations.Read(ct))!;
        Check(restored.Version == document.Configuration.Version && restored.ProjectCatalogItems.All(i => i.Label != "Phải rollback " + suffix), "failed save rolls back staged catalog and revision");
        var successfulChange = original.DeepClone();
        successfulChange["catalogDrafts"] = JsonSerializer.SerializeToNode(new Dictionary<string, string> { ["departmentId"] = "PD đổi trực tiếp " + suffix });
        var updated = await workspace.Save(new() { Scope = scope, Changes = [new("projects", firstId, original, successfulChange)] }, ct);
        var updatedProject = updated.Projects.Select(p => JsonSerializer.SerializeToNode(p, WorkspaceStore.Json)!).Single(p => p["id"]!.GetValue<string>() == firstId);
        Check(updatedProject["department"]!.GetValue<string>() == "PD đổi trực tiếp " + suffix && updatedProject["catalogDrafts"] == null, "workspace response replaces draft name with canonical catalog selection");
        db.ChangeTracker.Clear();
        restored = (await configurations.Read(ct))!;
        var disabled = restored.ProjectCatalogItems.Single(i => i.Id == firstDto.GetProperty("departmentId").GetString()); disabled.Enabled = false;
        await configurations.Save(restored, ct); db.ChangeTracker.Clear();
        Check(((ObjectResult)await controller.Create(Request(), ct)).StatusCode == 400, "typing a disabled catalog cannot create an enabled duplicate");
        Console.WriteLine("PASS: inline catalog creation, normalized-name reuse, branch isolation, disabled-item protection and atomic rollback.");
    }
}
