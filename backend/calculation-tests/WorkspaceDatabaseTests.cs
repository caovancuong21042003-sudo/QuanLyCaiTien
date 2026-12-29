using System.Text.Json;
using System.Text.Json.Nodes;
using backend.Data;
using backend.Models;
using Microsoft.EntityFrameworkCore;

internal static class WorkspaceDatabaseTests
{
    public static async Task Run(KkvDbContext db, ConfigurationStore config, ProjectDataStore data, CancellationToken ct)
    {
        var workspace = new WorkspaceStore(db, config, data);
        var numericProjects = await db.MonthlyValues.Where(v => db.FieldDefinitions.Any(f => f.Id == v.FieldId && f.SemanticType == "Number")).GroupBy(v => v.ProjectId).Where(g => g.Count() >= 2).Select(g => g.Key).ToListAsync(ct);
        var project = await db.Projects.AsNoTracking().FirstAsync(p => numericProjects.Contains(p.Id), ct);
        var scope = new WorkspaceScope(project.Year, "project", project.Id);
        var first = await workspace.Read(scope, ct);
        Check(first.Data.MonthlyValues.All(v => v.ProjectId == project.Id && v.Year == project.Year), "project/year raw-value scope");
        Check(first.Configuration.FieldDefinitions.All(f => f.OwnerId == null || f.OwnerId == project.Id), "private field scope");
        var list = await workspace.Read(new(project.Year, "list"), ct);
        Check(list.Data.MonthlyValues.Count == 0 && list.Data.FieldValues.Count == 0 && list.Configuration.ProjectFieldConfigs.Count == 0, "list does not load project payloads");
        var charts = await workspace.Read(new(project.Year, "charts"), ct);
        Check(charts.Data.MonthlyValues.Count == 0, "charts do not load raw monthly data");
        var rows = first.Data.MonthlyValues.Where(v => first.Configuration.FieldDefinitions.Any(f => f.Id == v.FieldId && f.SemanticType == "Number")).Take(2).ToList();
        Check(rows.Count == 2, "fixture has numeric input rows");
        var old = rows.Select(v => JsonSerializer.SerializeToNode(v, WorkspaceStore.Json)!).ToList();
        WorkspaceChange Change(int index, int value) { var next = old[index].DeepClone(); next["value"] = value; return new("monthlyValues", WorkspaceStore.Key("monthlyValues", old[index]), old[index], next); }
        var allBefore = (await data.Read(ct))!;
        await workspace.Save(new() { Scope = scope, Changes = [Change(0, 101)] }, ct);
        db.ChangeTracker.Clear();
        // A second client based on the original revision can edit a different cell.
        await workspace.Save(new() { Scope = scope, Changes = [Change(1, 202)] }, ct);
        db.ChangeTracker.Clear();
        var updated = await workspace.Read(scope, ct);
        Check(updated.Data.MonthlyValues.Any(v => v.FieldId == rows[0].FieldId && v.Month == rows[0].Month && v.ColumnId == rows[0].ColumnId && v.Value.GetDouble() == 101), "first cell retained");
        Check(updated.Data.MonthlyValues.Any(v => v.FieldId == rows[1].FieldId && v.Month == rows[1].Month && v.ColumnId == rows[1].ColumnId && v.Value.GetDouble() == 202), "independent stale-base cell accepted");
        try { await workspace.Save(new() { Scope = scope, Changes = [Change(0, 303)] }, ct); throw new Exception("Accepted conflicting cell"); }
        catch (ConfigurationConflictException) { }
        var otherBefore = allBefore.MonthlyValues.Where(v => v.ProjectId != project.Id).Select(v => JsonSerializer.Serialize(v, WorkspaceStore.Json)).Order().ToList();
        var otherAfter = (await data.Read(ct))!.MonthlyValues.Where(v => v.ProjectId != project.Id).Select(v => JsonSerializer.Serialize(v, WorkspaceStore.Json)).Order().ToList();
        Check(otherBefore.SequenceEqual(otherAfter), "unloaded projects preserved by patch");
        var injection = old[0].DeepClone(); injection["year"] = project.Year + 1;
        try { await workspace.Save(new() { Scope = scope, Changes = [new("monthlyValues", WorkspaceStore.Key("monthlyValues", injection), null, injection)] }, ct); throw new Exception("Accepted cross-year input"); }
        catch (ConfigurationValidationException) { }
        var before = await workspace.Read(scope, ct);
        var calendar = before.Data.CalendarValues.First();
        var calendarNode = JsonSerializer.SerializeToNode(calendar, WorkspaceStore.Json)!;
        var invalid = calendarNode.DeepClone(); invalid["month"] = 13;
        var columnNode = JsonSerializer.SerializeToNode(before.Configuration.MonthlyColumns.First(), WorkspaceStore.Json)!;
        var renamed = columnNode.DeepClone(); renamed["label"] = "Must roll back";
        try
        {
            await workspace.Save(new() { Scope = scope, Changes = [new("monthlyColumns", WorkspaceStore.Key("monthlyColumns", columnNode), columnNode, renamed), new("calendarValues", WorkspaceStore.Key("calendarValues", invalid), null, invalid)] }, ct);
            throw new Exception("Accepted invalid mixed patch");
        }
        catch (ConfigurationValidationException) { }
        db.ChangeTracker.Clear();
        var after = await workspace.Read(scope, ct);
        Check(before.Configuration.Version == after.Configuration.Version && after.Configuration.MonthlyColumns.First().Label == before.Configuration.MonthlyColumns.First().Label, "mixed config/data failure rolls back completely");
        var projectNode = JsonSerializer.SerializeToNode(after.Projects.Single(p => JsonSerializer.SerializeToNode(p, WorkspaceStore.Json)!["id"]!.GetValue<string>() == project.Id), WorkspaceStore.Json)!;
        var editedProject = projectNode.DeepClone(); editedProject["owner"] = "Workspace metadata test";
        await workspace.Save(new() { Scope = scope, Changes = [new("projects", project.Id, projectNode, editedProject)] }, ct);
        db.ChangeTracker.Clear();
        Check((await db.Projects.AsNoTracking().SingleAsync(p => p.Id == project.Id, ct)).Owner == "Workspace metadata test", "project metadata shares patch persistence");
        try { await workspace.Save(new() { Scope = scope, Changes = [new("projects", project.Id, projectNode, editedProject)] }, ct); throw new Exception("Accepted stale project metadata"); }
        catch (ConfigurationConflictException) { }
        await CheckMonthlyMappings(db, workspace, project, ct);
        await CheckTemplateDeletion(db, workspace, project, ct);
        Console.WriteLine("PASS: scoped SQL workspaces, independent edits, same-cell conflicts, unloaded data preserved, scope validation and mixed-patch rollback.");
    }

    private static async Task CheckTemplateDeletion(KkvDbContext db, WorkspaceStore workspace, Project source, CancellationToken ct)
    {
        var id = "template-deletion-" + Guid.NewGuid().ToString("N");
        var scope = new WorkspaceScope(source.Year, "structure");
        var template = new FieldTemplate { Id = id, Label = "Template deletion test" };
        var templateNode = JsonSerializer.SerializeToNode(template, WorkspaceStore.Json)!;
        var saved = await workspace.Save(new() { Scope = scope, Changes = [new("projectFieldTemplates", id, null, templateNode)] }, ct);
        db.ChangeTracker.Clear();
        var project = new Project
        {
            Id = id, Year = source.Year == 9999 ? source.Year - 1 : source.Year + 1, Name = source.Name,
            CategoryId = source.CategoryId, StrategicMeasureId = source.StrategicMeasureId,
            ImprovementItemId = source.ImprovementItemId, DepartmentId = source.DepartmentId,
            Owner = source.Owner, TargetName = source.TargetName, TargetCode = source.TargetCode,
            DescriptionJson = source.DescriptionJson, StartMonth = source.StartMonth, TemplateId = id,
        };
        db.Projects.Add(project);
        await db.SaveChangesAsync(ct);
        var savedTemplate = JsonSerializer.SerializeToNode(
            saved.Configuration.ProjectFieldTemplates.Single(item => item.Id == id), WorkspaceStore.Json);
        var delete = new WorkspacePatch { Scope = scope, Changes = [new("projectFieldTemplates", id, savedTemplate, null)] };
        try
        {
            await workspace.Save(delete, ct);
            throw new Exception("Accepted template deletion while an active project in another year uses it");
        }
        catch (ConfigurationValidationException ex)
        {
            Check(ex.Message.Contains("Không thể xóa mẫu"), "active project prevents template deletion across years");
        }

        var archivedAt = DateTimeOffset.UtcNow;
        await db.Projects.Where(item => item.Id == id)
            .ExecuteUpdateAsync(setters => setters.SetProperty(item => item.DeletedAt, archivedAt), ct);
        var deleted = await workspace.Save(delete, ct);
        Check(deleted.Configuration.ProjectFieldTemplates.All(item => item.Id != id),
            "soft-deleted projects do not block template deletion");
        var archivedProject = await db.Projects.IgnoreQueryFilters().AsNoTracking().SingleAsync(item => item.Id == id, ct);
        Check(archivedProject.DeletedAt == archivedAt && archivedProject.TemplateId == null && archivedProject.Name == source.Name,
            "template deletion retains the archived project and detaches only its template");
    }

    private static async Task CheckMonthlyMappings(KkvDbContext db, WorkspaceStore workspace, Project project, CancellationToken ct)
    {
        const string savepoint = "testMonthlyMappings";
        var transaction = db.Database.CurrentTransaction!;
        await transaction.CreateSavepointAsync(savepoint, ct);
        try
        {
            var scope = new WorkspaceScope(project.Year, "project", project.Id);
            var structureScope = new WorkspaceScope(project.Year, "structure");
            var id = "mapping-test-" + Guid.NewGuid().ToString("N");
            var metric = new SummaryMetric { Id = id, Code = id, Label = "Chỉ tiêu test ánh xạ", Enabled = true };
            FieldDefinition Field(string suffix) => new()
            {
                Id = id + suffix, Code = id + suffix, Label = "Hàng " + suffix,
                Scope = "monthly", OwnerType = "project", OwnerId = project.Id, RowIndex = 1
            };
            ProjectMonthlyFieldConfig Mapping(FieldDefinition field, string? metricId, bool? visible = null) => new()
            {
                ProjectId = project.Id, FieldId = field.Id, SummaryMetricId = metricId,
                HasSummaryOverride = true, Visible = visible
            };
            WorkspaceChange Patch(string collection, object? before, object after)
            {
                var value = JsonSerializer.SerializeToNode(after, WorkspaceStore.Json)!;
                return new(collection, WorkspaceStore.Key(collection, value),
                    before == null ? null : JsonSerializer.SerializeToNode(before, WorkspaceStore.Json), value);
            }
            var first = Field("-first");
            var second = Field("-second");
            var firstMapping = Mapping(first, id);
            var secondMapping = Mapping(second, id);
            await workspace.Save(new() { Scope = scope, Changes = [
                Patch("monthlySummaryMetrics", null, metric),
                Patch("fieldDefinitions", null, first),
                Patch("fieldDefinitions", null, second),
                Patch("projectMonthlyFieldConfigs", null, firstMapping)
            ] }, ct);
            db.ChangeTracker.Clear();
            var structure = await workspace.Read(structureScope, ct);
            Check(structure.Configuration.ProjectMonthlyFieldConfigs.Count == 0 &&
                structure.Configuration.FieldDefinitions.All(field => field.OwnerId == null) &&
                structure.MonthlySummaryMetricProjectCounts?.GetValueOrDefault(id) == 1,
                "structure counts effective private mapping without loading private fields into the response");
            var summary = await workspace.Read(new(project.Year, "summary"), ct);
            Check(summary.MonthlySummaryMetricProjectCounts?.GetValueOrDefault(id) == 1, "summary count agrees with structure");

            try
            {
                await workspace.Save(new() { Scope = scope, Changes = [Patch("projectMonthlyFieldConfigs", null, secondMapping)] }, ct);
                throw new Exception("Accepted duplicate effective mapping");
            }
            catch (ConfigurationValidationException ex)
            {
                Check(ex.Message.Contains(first.Label) && ex.Message.Contains(second.Label) && ex.Message.Contains(metric.Label),
                    "duplicate mapping names both fields and the metric");
            }
            var rejected = await workspace.Read(structureScope, ct);
            Check(rejected.Configuration.Version == structure.Configuration.Version, "rejected mapping preserves configuration");

            await workspace.Save(new() { Scope = scope, Changes = [
                Patch("projectMonthlyFieldConfigs", firstMapping, Mapping(first, null)),
                Patch("projectMonthlyFieldConfigs", null, secondMapping)
            ] }, ct);
            db.ChangeTracker.Clear();
            Check((await workspace.Read(structureScope, ct)).MonthlySummaryMetricProjectCounts?.GetValueOrDefault(id) == 1,
                "moving a mapping in one patch is allowed");
            await workspace.Save(new() { Scope = scope, Changes = [
                Patch("projectMonthlyFieldConfigs", secondMapping, Mapping(second, id, false))
            ] }, ct);
            db.ChangeTracker.Clear();
            Check((await workspace.Read(structureScope, ct)).MonthlySummaryMetricProjectCounts?.GetValueOrDefault(id) == 0,
                "hidden mapping is excluded from the count");
        }
        finally
        {
            await transaction.RollbackToSavepointAsync(savepoint, ct);
            db.ChangeTracker.Clear();
        }
    }
    private static void Check(bool value, string message) { if (!value) throw new Exception("Workspace: " + message); }
}
