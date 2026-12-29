using System.Text.Json;
using backend.Calculations;
using backend.Data;
using backend.Models;

var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
try
{
if (args.Contains("--database"))
{
    await DatabaseTests.Run(args[0]);
    return;
}
using var fixture = JsonDocument.Parse(await File.ReadAllTextAsync(args[0]));
var passed = MonthlySummaryMappingTests.Run() + ProjectDocumentPreviewTests.Run() + SummaryExcelExportTests.Run();
foreach (var scenario in fixture.RootElement.GetProperty("scenarios").EnumerateArray())
{
    var config = scenario.GetProperty("configuration").Deserialize<ConfigurationDocument>(options)!;
    var data = scenario.GetProperty("data").Deserialize<ProjectDataDocument>(options)!;
    var projects = scenario.GetProperty("projects").Deserialize<List<Project>>(options)!;
    SummaryValidation.Validate(config);
    ChartValidation.Validate(config);
    if (scenario.GetProperty("name").GetString() == "all")
    {
        passed += TemplateConversionTests.Run(config, data, projects);
        passed += SummaryExcelExportTests.RunFixture(config, data, projects);
    }
    var filter = scenario.TryGetProperty("filteredProjectIds", out var ids) ? ids.Deserialize<HashSet<string>>(options) : null;
    var engine = new FieldFormulaEngine(config, data, projects, filter);
    foreach (var item in scenario.GetProperty("cases").EnumerateArray())
    {
        var query = item.GetProperty("query").Deserialize<CalculationQuery>(options)!;
        var actual = engine.Calculate(query);
        Equal(item.GetProperty("expected"), JsonSerializer.SerializeToElement(actual, options), scenario.GetProperty("name").GetString() + ":" + FieldFormulaEngine.Key(query));
        passed++;
    }
    if (scenario.TryGetProperty("previews", out var previews)) foreach (var item in previews.EnumerateArray())
    {
        var query = item.GetProperty("query").Deserialize<CalculationQuery>(options)!;
        var actual = engine.EvaluateSummary(query, item.GetProperty("ast"));
        Equal(item.GetProperty("expected"), JsonSerializer.SerializeToElement(actual, options), "preview:" + item.GetProperty("ast").GetRawText());
        passed++;
    }
    // Dữ liệu có quan hệ hỏng phải bị từ chối trước khi lưu.
    var invalid = JsonSerializer.Deserialize<ConfigurationDocument>(JsonSerializer.Serialize(config, options), options)!;
    invalid.ProjectMonthlyFieldConfigs.Add(new() { ProjectId = projects[0].Id, FieldId = "savingUsd", SummaryMetricId = "missing-metric", HasSummaryOverride = true });
    try { SummaryValidation.Validate(invalid); throw new Exception("Accepted missing metric mapping"); }
    catch (ConfigurationValidationException) { passed++; }
    invalid = JsonSerializer.Deserialize<ConfigurationDocument>(JsonSerializer.Serialize(config, options), options)!;
    if (invalid.SummaryFormulas.Count > 0)
    {
        invalid.SummaryFormulas.Add(invalid.SummaryFormulas[0]);
        try { SummaryValidation.Validate(invalid); throw new Exception("Accepted duplicate summary formula"); }
        catch (ConfigurationValidationException) { passed++; }
    }
    if (config.ChartDefinitions.Count > 0)
    {
        invalid = JsonSerializer.Deserialize<ConfigurationDocument>(JsonSerializer.Serialize(config, options), options)!;
        invalid.ChartDefinitions[0].Series[0].ColumnId = "missing-column";
        try { ChartValidation.Validate(invalid); throw new Exception("Accepted invalid chart column"); }
        catch (ConfigurationValidationException) { passed++; }
        invalid = JsonSerializer.Deserialize<ConfigurationDocument>(JsonSerializer.Serialize(config, options), options)!;
        invalid.ChartDefinitions[0].Series.Add(invalid.ChartDefinitions[0].Series[0]);
        try { ChartValidation.Validate(invalid); throw new Exception("Accepted duplicate chart series"); }
        catch (ConfigurationValidationException) { passed++; }
    }
}
Console.WriteLine($"PASS: {passed} calculation/trace/validation cases.");
}
catch (Exception error)
{
    Console.Error.WriteLine(error.Message);
    for (Exception? cause = error; cause != null; cause = cause.InnerException)
        if (cause is Microsoft.Data.SqlClient.SqlException sqlError)
        {
            Console.Error.WriteLine($"SQL Server error {sqlError.Number} (state {sqlError.State}).");
            break;
        }
    Environment.ExitCode = 1;
}

static void Equal(JsonElement expected, JsonElement actual, string path)
{
    if (expected.ValueKind == JsonValueKind.String && actual.ValueKind == JsonValueKind.String && expected.GetString() == actual.GetString()) return;
    if (expected.ValueKind == JsonValueKind.Number && actual.ValueKind == JsonValueKind.Number)
    {
        var a = expected.GetDouble(); var b = actual.GetDouble();
        if (Math.Abs(a - b) <= 1e-9 * Math.Max(1, Math.Abs(a))) return;
    }
    else if (expected.ValueKind == JsonValueKind.Object && actual.ValueKind == JsonValueKind.Object)
    {
        foreach (var property in expected.EnumerateObject())
        {
            if (!actual.TryGetProperty(property.Name, out var found)) throw new Exception(path + "." + property.Name + " missing");
            Equal(property.Value, found, path + "." + property.Name);
        }
        return;
    }
    else if (expected.ValueKind == JsonValueKind.Array && actual.ValueKind == JsonValueKind.Array)
    {
        if (expected.GetArrayLength() != actual.GetArrayLength()) throw new Exception($"{path}: length {expected.GetArrayLength()} != {actual.GetArrayLength()}");
        for (var i = 0; i < expected.GetArrayLength(); i++) Equal(expected[i], actual[i], path + $"[{i}]");
        return;
    }
    else if (expected.ValueKind == actual.ValueKind && expected.GetRawText() == actual.GetRawText()) return;
    throw new Exception($"{path}: {expected.GetRawText()} != {actual.GetRawText()}");
}
