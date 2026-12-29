using System.Text.Json;
using backend.Calculations;
using backend.Data;
using backend.Models;
using Microsoft.EntityFrameworkCore;

internal static class TemplateConversionDatabaseTests
{
    private static void Check(bool condition, string name) { if (!condition) throw new Exception("Conversion SQL: " + name); }
    public static async Task Run(KkvDbContext db, ConfigurationStore store, ProjectDataStore values, CancellationToken ct)
    {
        var service = new ProjectTemplateConversionService(db, store, values);
        foreach (var projectId in new[] { "project-4", "project-1" })
        {
            db.ChangeTracker.Clear();
            var config = (await store.Read(ct))!;
            var data = (await values.Read(ct))!;
            var source = await db.Projects.AsNoTracking().SingleAsync(x => x.Id == projectId, ct);
            var request = new ProjectTemplateConversionRequest {
                ProjectVersion = Convert.ToBase64String(source.Version), ConfigurationVersion = config.Version!, DataVersion = data.Version!, Label = "SQL template " + source.Name, Description = "Atomic conversion test"
            };
            // Gây lỗi ở bước lưu giá trị, sau khi bước lưu cấu hình đã chạy, rồi kiểm tra rollback.
            if (projectId == "project-4")
            {
                var cell = await db.MonthlyValues.FirstAsync(x => x.ProjectId == projectId && x.FieldId == "custom-output", ct);
                var valid = cell.Value;
                cell.Value = JsonSerializer.SerializeToElement("invalid-number");
                await db.SaveChangesAsync(ct); db.ChangeTracker.Clear();
                try { await service.Convert(projectId, request, ct); throw new Exception("Invalid data accepted during conversion"); }
                catch (ConfigurationValidationException) { }
                db.ChangeTracker.Clear();
                var failedConfig = (await store.Read(ct))!;
                var failedProject = await db.Projects.AsNoTracking().SingleAsync(x => x.Id == projectId, ct);
                Check(failedConfig.Version == config.Version && failedConfig.ProjectFieldTemplates.Count == config.ProjectFieldTemplates.Count && failedConfig.FieldDefinitions.Count == config.FieldDefinitions.Count && failedProject.TemplateId == source.TemplateId && Convert.ToBase64String(failedProject.Version) == request.ProjectVersion, "failed value save rolls back template, fields and project");
                var restore = await db.MonthlyValues.FirstAsync(x => x.ProjectId == projectId && x.FieldId == cell.FieldId && x.Month == cell.Month && x.Year == cell.Year && x.ColumnId == cell.ColumnId, ct);
                restore.Value = valid; await db.SaveChangesAsync(ct); db.ChangeTracker.Clear();
            }
            var result = await service.Convert(projectId, request, ct);
            Check(result.Project.TemplateId != null && result.Project.TemplateId != source.TemplateId, "source assigned new template");
            Check(result.Configuration.Version != config.Version && result.Data.Version != data.Version && Convert.ToBase64String(result.Project.Version) != request.ProjectVersion, "all three revisions advance together");
            Check(result.Configuration.ProjectMonthlyLayouts.All(x => x.ProjectId != projectId), "layout now inherited");
            var projects = await db.Projects.AsNoTracking().ToListAsync(ct);
            var beforeProjects = projects.Select(x => x.Id == source.Id ? source : x).ToList();
            var before = new FieldFormulaEngine(config, data, beforeProjects);
            var after = new FieldFormulaEngine(result.Configuration, result.Data, projects);
            foreach (var (oldId, newId) in result.FieldMappings)
            {
                var old = before.Calculate(new(projectId, oldId, source.Year, 3, "plan"));
                var current = after.Calculate(new(projectId, newId, source.Year, 3, "plan"));
                Check(old.State == current.State && JsonSerializer.Serialize(old.Value) == JsonSerializer.Serialize(current.Value), "stored calculations preserved");
            }
            db.ChangeTracker.Clear();
            try { await service.Convert(projectId, request, ct); throw new Exception("Stale/repeated conversion accepted"); }
            catch (ConfigurationConflictException) { }
            db.ChangeTracker.Clear();
            Check((await store.Read(ct))!.ProjectFieldTemplates.Count == result.Configuration.ProjectFieldTemplates.Count, "repeat request creates no duplicate template");
            var reload = await db.Projects.AsNoTracking().SingleAsync(x => x.Id == projectId, ct);
            Check(reload.TemplateId == result.Project.TemplateId, "project reload keeps new template");
        }
        db.ChangeTracker.Clear();
        Console.WriteLine("PASS: atomic template conversion for private/shared fields, persisted calculations, stale retry rejection and rollback after a value-save failure.");
    }
}
