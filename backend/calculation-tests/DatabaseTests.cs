using System.Data;
using System.Text.Json;
using backend.Data;
using backend.Models;
using Microsoft.AspNetCore.Builder;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

internal static class DatabaseTests
{
    public static async Task Run(string fixturePath)
    {
        // Dùng cấu hình runtime của ứng dụng; không in chuỗi kết nối hoặc thông tin đăng nhập.
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions
        {
            ContentRootPath = Path.GetFullPath("backend/backend"),
            EnvironmentName = "Development"
        });
        var options = new DbContextOptionsBuilder<KkvDbContext>()
            .UseSqlServer(builder.Configuration.GetConnectionString("DefaultConnection")).Options;
        await using var db = new KkvDbContext(options);
        var store = new ConfigurationStore(db);
        var ct = CancellationToken.None;
        var json = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        var before = (await store.Read(ct))!;
        var dataStore = new ProjectDataStore(db);
        var originalData = (await dataStore.Read(ct))!;
        using var fixture = JsonDocument.Parse(await File.ReadAllTextAsync(fixturePath));
        var seed = fixture.RootElement.GetProperty("scenarios")[0].GetProperty("configuration").Deserialize<ConfigurationDocument>(json)!;
        await using (var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable))
        {
            var document = JsonSerializer.Deserialize<ConfigurationDocument>(JsonSerializer.Serialize(before, json), json)!;
            if (!before.SummaryInitialized)
            {
                document.SummaryProjectColumns = seed.SummaryProjectColumns;
                document.ColumnGroups = seed.ColumnGroups;
                document.MonthlySummaryMetrics = seed.MonthlySummaryMetrics;
                document.SummaryColumns = seed.SummaryColumns;
                document.SummaryRows = seed.SummaryRows;
                document.SummaryFormulas = seed.SummaryFormulas;
            }
            if (!before.ChartsInitialized) document.ChartDefinitions = seed.ChartDefinitions;
            var oldVersion = document.Version;
            var version = await store.Save(document, ct);
            db.ChangeTracker.Clear();
            var saved = (await store.Read(ct))!;
            Check(saved.SummaryInitialized && saved.Version == version && version != oldVersion, "summary initialization/revision");
            Check(saved.ChartsInitialized && saved.ChartDefinitions.Count == document.ChartDefinitions.Count, "chart initialization/round trip");
            foreach (var chart in saved.ChartDefinitions)
            {
                var source = document.ChartDefinitions.Single(x => x.Id == chart.Id);
                Check(chart.Series.Select(x => x.Id).SequenceEqual(source.Series.Select(x => x.Id)), "chart series order preserved");
            }
            Check(saved.SummaryFormulas.Count == document.SummaryFormulas.Count && saved.SummaryRows.Count == document.SummaryRows.Count, "summary round trip");
            Check(saved.SummaryFormulas.All(f => document.SummaryFormulas.Any(x => x.Id == f.Id && x.Formula.GetRawText() == f.Formula.GetRawText())), "formula AST round trip");
            var stale = JsonSerializer.Deserialize<ConfigurationDocument>(JsonSerializer.Serialize(saved, json), json)!;
            saved.SummaryRows[0].Label = "Database integration test";
            saved.ChartDefinitions[0].Name = "Chart integration test";
            saved.ChartDefinitions[0].Series.Reverse();
            var updatedVersion = await store.Save(saved, ct);
            db.ChangeTracker.Clear();
            var updated = (await store.Read(ct))!;
            Check(updated.SummaryRows[0].Label == "Database integration test" && updated.Version == updatedVersion, "summary update/reload");
            Check(updated.ChartDefinitions[0].Name == "Chart integration test" && updated.ChartDefinitions[0].Series.Select(x => x.Id).SequenceEqual(saved.ChartDefinitions[0].Series.Select(x => x.Id)), "chart rename/reorder/reload");
            try { await store.Save(stale, ct); throw new Exception("Stale configuration accepted"); }
            catch (ConfigurationConflictException) { }
            db.ChangeTracker.Clear();
            updated.ProjectFieldConfigs.Add(new() { ProjectId = before.ProjectFieldConfigs.First().ProjectId, FieldId = before.ProjectFieldConfigs.First().FieldId, SummaryProjectColumnId = "missing-column", HasSummaryOverride = true });
            try { await store.Save(updated, ct); throw new Exception("Invalid mapping accepted"); }
            catch (ConfigurationValidationException) { }
            db.ChangeTracker.Clear();
            var unchanged = (await store.Read(ct))!;
            Check(unchanged.Version == updatedVersion, "invalid save preserves revision");
            var invalidChart = JsonSerializer.Deserialize<ConfigurationDocument>(JsonSerializer.Serialize(unchanged, json), json)!;
            invalidChart.ChartDefinitions[0].Series[0].MetricId = "missing-metric";
            try { await store.Save(invalidChart, ct); throw new Exception("Invalid chart source accepted"); }
            catch (ConfigurationValidationException) { }
            db.ChangeTracker.Clear();
            await ProjectInformationTests.Run(db, store, ct);
            await WorkspaceDatabaseTests.Run(db, store, dataStore, ct);
            await TemplateConversionDatabaseTests.Run(db, store, dataStore, ct);
            await WorkflowTests.Run(db, store, dataStore, ct);
            db.ChangeTracker.Clear();
            var removed = (await store.Read(ct))!;
            removed.ChartDefinitions.RemoveAt(0);
            var remainingCharts = removed.ChartDefinitions.Count;
            await store.Save(removed, ct);
            db.ChangeTracker.Clear();
            Check((await store.Read(ct))!.ChartDefinitions.Count == remainingCharts, "chart deletion persists");
            await transaction.RollbackAsync();
        }
        db.ChangeTracker.Clear();
        var restored = (await store.Read(ct))!;
        Check(restored.Version == before.Version && restored.SummaryInitialized == before.SummaryInitialized && restored.SummaryFormulas.Count == before.SummaryFormulas.Count && restored.ChartsInitialized == before.ChartsInitialized && restored.ChartDefinitions.Count == before.ChartDefinitions.Count && (await dataStore.Read(ct))!.Version == originalData.Version, "transaction rollback preserves original database");
        Console.WriteLine("PASS: SQL Server summary/charts round trip, series order, deletion, stale revision, invalid source, full project/input/calculation/summary/chart workflow and rollback. Original data preserved.");
    }
    private static void Check(bool condition, string test)
    {
        if (!condition) throw new Exception("FAIL: " + test);
    }
}
