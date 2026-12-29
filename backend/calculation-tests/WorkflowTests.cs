using System.Text.Json;
using backend.Calculations;
using backend.Controllers;
using backend.Data;
using backend.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

internal static class WorkflowTests
{
    public static async Task Run(KkvDbContext db, ConfigurationStore store, ProjectDataStore values, CancellationToken ct)
    {
        var json = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        void Check(bool condition, string name) { if (!condition) throw new Exception("Workflow: " + name); }
        var controller = new ProjectsController(db);
        var create = new SaveProjectRequest { Year = 2026, Name = "Workflow test", StartMonth = 1, Description = JsonSerializer.SerializeToElement(new { type = "doc", content = Array.Empty<object>() }) };
        var result = (ObjectResult)await controller.Create(create, ct);
        Check(result.StatusCode == 201, "create project");
        var dto = JsonSerializer.SerializeToElement(result.Value, json);
        var projectId = dto.GetProperty("id").GetString()!;
        var version = dto.GetProperty("version").GetString()!;
        db.ChangeTracker.Clear();
        var config = (await store.Read(ct))!;
        var metric = config.MonthlySummaryMetrics.Single(x => x.Id == "savingUsd");
        var column = config.MonthlyColumns[0].Id;
        var fieldId = "workflow-field";
        config.FieldDefinitions.Add(new FieldDefinition { Id = fieldId, Code = fieldId, Label = "Workflow monthly input", Scope = "monthly", OwnerType = "project", OwnerId = projectId, InputMode = "manual", SemanticType = "Number", RowIndex = 1, SortOrder = 1 });
        config.ProjectMonthlyFieldConfigs.Add(new() { ProjectId = projectId, FieldId = fieldId, Visible = true, SummaryMetricId = metric.Id, HasSummaryOverride = true, AllowedColumnIds = [column] });
        config.ProjectMonthlyLayouts.Add(new() { ProjectId = projectId, Rows = [new() { Id = "workflow-row", SortOrder = 1 }], Placements = [new() { FieldId = fieldId, RowId = "workflow-row", SortOrder = 1 }] });
        config.ChartDefinitions.Add(new() { Id = "workflow-chart", Name = "Workflow result", DashboardScope = "project", Series = [new() { Id = "workflow-series", Label = "Input", SourceKind = "monthlyField", FieldId = fieldId, ColumnId = column }] });
        await store.Save(config, ct);
        db.ChangeTracker.Clear();
        var data = (await values.Read(ct))!;
        data.MonthlyValues.Add(new() { ProjectId = projectId, FieldId = fieldId, Year = 2026, Month = 1, ColumnId = column, Value = JsonSerializer.SerializeToElement(42) });
        await values.Save(data, ct);
        db.ChangeTracker.Clear();
        config = (await store.Read(ct))!;
        data = (await values.Read(ct))!;
        var projects = await db.Projects.AsNoTracking().ToListAsync(ct);
        var engine = new FieldFormulaEngine(config, data, projects, new HashSet<string> { projectId });
        var cell = engine.Calculate(new(projectId, fieldId, 2026, 1, column));
        var aggregated = engine.Calculate(new(projectId, metric.Id, 2026, 1, column, "metric"));
        Check(Convert.ToDouble(cell.Value.Value) == 42 && Convert.ToDouble(aggregated.Value.Value) == 42, "input reload and mapped metric");
        var total = config.SummaryRows.First(x => x.Code == "grandTotal");
        var summary = engine.Calculate(new(projectId, metric.Id, 2026, 1, column, "summaryRow", total.Id));
        Check(Convert.ToDouble(summary.Value.Value) == 42, "filtered summary");
        Check(config.ChartDefinitions.Single(x => x.Id == "workflow-chart").Series[0].FieldId == fieldId, "chart shares source field");
        create.Version = "stale";
        Check(((ObjectResult)await controller.Update(projectId, create, ct)).StatusCode == 409, "stale project update");
        db.ChangeTracker.Clear();
        create.Version = version;
        create.Name = "Updated workflow";
        var updated = (ObjectResult)await controller.Update(projectId, create, ct);
        Check(updated.StatusCode is null or 200, "update project");
        var latest = JsonSerializer.SerializeToElement(updated.Value, json).GetProperty("version").GetString();
        db.ChangeTracker.Clear();
        Check(await controller.Delete(projectId, latest, ct) is NoContentResult, "soft delete project");
        db.ChangeTracker.Clear();
        Check(!await db.Projects.AnyAsync(x => x.Id == projectId, ct), "deleted project excluded");
    }
}
