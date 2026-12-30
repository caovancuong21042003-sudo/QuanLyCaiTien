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

        // Kiểm chứng ghi đè công thức cột tổng hợp riêng theo ProjectId
        if (projects.Count >= 2 && config.SummaryColumns.Count > 0)
        {
            var colFormula = config.SummaryFormulas.FirstOrDefault(f => f.TargetKind == "column" && f.ProjectId == null);
            if (colFormula != null)
            {
                var overrideConfig = JsonSerializer.Deserialize<ConfigurationDocument>(JsonSerializer.Serialize(config, options), options)!;
                var targetProjectId = projects[0].Id;
                var otherProjectId = projects[1].Id;
                overrideConfig.SummaryFormulas.Add(new SummaryFormula
                {
                    Id = "test-project-summary-override",
                    TargetKind = "column",
                    SummaryId = colFormula.SummaryId,
                    MetricId = colFormula.MetricId,
                    ColumnId = colFormula.ColumnId,
                    ProjectId = targetProjectId,
                    Formula = JsonSerializer.SerializeToElement(new
                    {
                        id = "test-project-summary-override-formula",
                        ast = new { kind = "literal", value = 12345.0 },
                        internalExpression = "12345",
                        businessExpression = "12345"
                    }, options)
                });
                SummaryValidation.Validate(overrideConfig);
                var baseEngine = new FieldFormulaEngine(config, data, projects);
                var overrideEngine = new FieldFormulaEngine(overrideConfig, data, projects);
                var qA = new CalculationQuery(targetProjectId, colFormula.MetricId, projects[0].Year, 12, colFormula.ColumnId, "summaryColumn", colFormula.SummaryId);
                var qB = new CalculationQuery(otherProjectId, colFormula.MetricId, projects[1].Year, 12, colFormula.ColumnId, "summaryColumn", colFormula.SummaryId);
                var resA = overrideEngine.Calculate(qA);
                var resB = overrideEngine.Calculate(qB);
                var baseB = baseEngine.Calculate(qB);
                if (resA.Value.Kind != "scalar" || Convert.ToDouble(resA.Value.Value) != 12345.0)
                    throw new Exception("Project summary column override did not apply to target project.");
                Equal(JsonSerializer.SerializeToElement(baseB.Value, options), JsonSerializer.SerializeToElement(resB.Value, options), "summary-override-other-project");
                passed += 2;

                // Kiểm chứng công thức cột tổng hợp riêng tham chiếu trực tiếp trường dự án (fieldReference)
                var projectField = overrideConfig.FieldDefinitions.FirstOrDefault(f =>
                    f.Scope == "project" && f.SemanticType == "Number" && f.DeletedAt == null &&
                    (f.OwnerType != "project" || f.OwnerId == targetProjectId));
                if (projectField != null)
                {
                    var pfValResult = baseEngine.Calculate(new CalculationQuery(targetProjectId, projectField.Id, projects[0].Year, 12, colFormula.ColumnId));
                    var pfVal = pfValResult.Value.Kind == "scalar" && pfValResult.Value.Value != null ? Convert.ToDouble(pfValResult.Value.Value) : 0d;
                    var overrideItem = overrideConfig.SummaryFormulas.Single(x => x.Id == "test-project-summary-override");
                    overrideItem.Formula = JsonSerializer.SerializeToElement(new
                    {
                        id = "test-project-summary-override-pf-formula",
                        ast = new
                        {
                            kind = "binary",
                            @operator = "+",
                            left = new { kind = "fieldReference", fieldId = projectField.Id },
                            right = new { kind = "literal", value = 100.0 }
                        },
                        internalExpression = $"[ref:{projectField.Id}] + 100",
                        businessExpression = $"[{projectField.Label}] + 100"
                    }, options);
                    SummaryValidation.Validate(overrideConfig);
                    var pfEngine = new FieldFormulaEngine(overrideConfig, data, projects);
                    var pfRes = pfEngine.Calculate(qA);
                    if (pfRes.Value.Kind != "scalar" || Math.Abs(Convert.ToDouble(pfRes.Value.Value) - (pfVal + 100.0)) > 1e-6)
                        throw new Exception("Project summary column override failed to evaluate project fieldReference.");
                    passed++;

                    // Kiểm chứng từ chối fieldReference trên công thức tổng hợp CHUNG (ProjectId == null)
                    var badGlobalConfig = JsonSerializer.Deserialize<ConfigurationDocument>(JsonSerializer.Serialize(config, options), options)!;
                    var globalCol = badGlobalConfig.SummaryFormulas.First(f => f.TargetKind == "column" && f.ProjectId == null);
                    globalCol.Formula = overrideItem.Formula;
                    try { SummaryValidation.Validate(badGlobalConfig); throw new Exception("Accepted fieldReference on global summary formula"); }
                    catch (ConfigurationValidationException) { passed++; }
                }

                // Kiểm chứng công thức tổng hợp CHUNG hỗ trợ Lịch làm việc (calendar) & Cột thông tin dự án chung (projectColumnReference)
                var calField = config.FieldDefinitions.FirstOrDefault(f => f.Scope == "calendar" && f.DeletedAt == null);
                var projCol = config.SummaryProjectColumns.FirstOrDefault(c => c.Enabled);
                if (calField != null && projCol != null)
                {
                    var nhomAConfig = JsonSerializer.Deserialize<ConfigurationDocument>(JsonSerializer.Serialize(config, options), options)!;
                    var globalTarget = nhomAConfig.SummaryFormulas.First(f => f.TargetKind == "column" && f.ProjectId == null);
                    globalTarget.Formula = JsonSerializer.SerializeToElement(new
                    {
                        id = "test-global-cal-pcol",
                        ast = new
                        {
                            kind = "binary",
                            @operator = "+",
                            left = new
                            {
                                kind = "function",
                                name = "SUM",
                                args = new object[]
                                {
                                    new { kind = "fieldReference", fieldId = calField.Id, period = new { kind = "range", from = 1, to = 12 } }
                                }
                            },
                            right = new { kind = "projectColumnReference", projectColumnId = projCol.Id }
                        },
                        internalExpression = $"SUM([ref:{calField.Id}||range:1-12]) + [pcol:{projCol.Id}]",
                        businessExpression = $"SUM([{calField.Label}]) + [{projCol.Label}]"
                    }, options);
                    SummaryValidation.Validate(nhomAConfig);
                    var nhomAEngine = new FieldFormulaEngine(nhomAConfig, data, projects);
                    var nhomARes = nhomAEngine.Calculate(new CalculationQuery(targetProjectId, globalTarget.MetricId, projects[0].Year, 12, globalTarget.ColumnId, "summaryColumn", globalTarget.SummaryId));
                    if (nhomARes.State == "Error")
                        throw new Exception($"Global summary formula with calendar + projectColumnReference failed: {nhomARes.ErrorCode}");
                    passed++;

                    // Kiểm chứng SingleColumn = true nhưng nhiều hơn 1 cột con bị từ chối
                    if (nhomAConfig.MonthlyColumns.Count >= 2)
                    {
                        nhomAConfig.SummaryColumns[0].SingleColumn = true;
                        nhomAConfig.SummaryColumns[0].ColumnIds = nhomAConfig.MonthlyColumns.Take(2).Select(c => c.Id).ToList();
                        try { SummaryValidation.Validate(nhomAConfig); throw new Exception("Accepted SingleColumn with 2 columns"); }
                        catch (ConfigurationValidationException) { passed++; }
                    }
                }

                // Kiểm chứng các đơn giản hóa công thức (#1 chia cho trống, #6 IF(null)/IFBLANK, #8 ROUND 1 tham số, #4 onError)
                var simpleEngine = new FieldFormulaEngine(config, data, projects);
                var qSample = new CalculationQuery(projects[0].Id, "savingUsd", projects[0].Year, 12, "actual");
                var divNull = simpleEngine.Evaluate(qSample, JsonSerializer.SerializeToElement(new
                {
                    kind = "binary", @operator = "/",
                    left = new { kind = "literal", value = 100.0 },
                    right = new { kind = "literal", value = (object?)null }
                }, options));
                if (divNull.State == "Error" || divNull.Value.Value != null)
                    throw new Exception("Division by null should return null instead of DivideByZero.");
                var ifNull = simpleEngine.Evaluate(qSample, JsonSerializer.SerializeToElement(new
                {
                    kind = "function", name = "IF",
                    args = new object[]
                    {
                        new { kind = "literal", value = (object?)null },
                        new { kind = "literal", value = 1.0 },
                        new { kind = "literal", value = 2.0 }
                    }
                }, options));
                if (Convert.ToDouble(ifNull.Value.Value) != 2.0)
                    throw new Exception("IF(null, 1, 2) should evaluate false branch (2).");
                var ifBlank = simpleEngine.Evaluate(qSample, JsonSerializer.SerializeToElement(new
                {
                    kind = "function", name = "IFBLANK",
                    args = new object[]
                    {
                        new { kind = "literal", value = (object?)null },
                        new { kind = "literal", value = 42.0 }
                    }
                }, options));
                if (Convert.ToDouble(ifBlank.Value.Value) != 42.0)
                    throw new Exception("IFBLANK(null, 42) should return 42.");
                var round1 = simpleEngine.Evaluate(qSample, JsonSerializer.SerializeToElement(new
                {
                    kind = "function", name = "ROUND",
                    args = new object[] { new { kind = "literal", value = 3.6 } }
                }, options));
                if (Convert.ToDouble(round1.Value.Value) != 4.0)
                    throw new Exception("ROUND(3.6) should default to 0 digits and return 4.");
                var onErrorZero = FieldFormulaEngine.ApplyFormulaOptions(
                    CalculationResult.Error("DivideByZero"),
                    JsonSerializer.SerializeToElement(new { onError = "zero" }, options),
                    "Number");
                if (onErrorZero.State != "ErrorFallback" || Convert.ToDouble(onErrorZero.Value.Value) != 0.0)
                    throw new Exception("onError = 'zero' should fallback to 0.");
                passed += 5;

                // Kiểm chứng từ chối ProjectId trên dòng tổng hợp (TargetKind = "row")
                var rowFormula = overrideConfig.SummaryFormulas.FirstOrDefault(f => f.TargetKind == "row");
                if (rowFormula != null)
                {
                    overrideConfig.SummaryFormulas.Add(new SummaryFormula
                    {
                        Id = "test-invalid-row-project-override",
                        TargetKind = "row",
                        SummaryId = rowFormula.SummaryId,
                        MetricId = rowFormula.MetricId,
                        ColumnId = rowFormula.ColumnId,
                        ProjectId = targetProjectId,
                        Formula = rowFormula.Formula
                    });
                    try { SummaryValidation.Validate(overrideConfig); throw new Exception("Accepted ProjectId on row summary formula"); }
                    catch (ConfigurationValidationException) { passed++; }
                }
            }
        }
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
