using System.Text.Json;
using backend.Calculations;
using backend.Models;

internal static class MonthlySummaryMappingTests
{
    public static int Run()
    {
        var project = new Project { Id = "mapping-project", Name = "Dự án test", Year = 2026, TemplateId = "mapping-template" };
        var templateField = new FieldDefinition { Id = "template-field", Label = "Hiệu quả mẫu", Scope = "monthly", OwnerType = "library" };
        var ownField = new FieldDefinition { Id = "own-field", Label = "Hiệu quả riêng", Scope = "monthly", OwnerType = "project", OwnerId = project.Id };
        // Chỉ tiêu ngừng chọn mới vẫn tính nếu còn ánh xạ đã lưu.
        var metric = new SummaryMetric { Id = "mapping-metric", Enabled = false };
        var templateItem = new TemplateMonthlyField { FieldId = templateField.Id, AllowedColumnIds = ["plan"], SummaryMetricId = metric.Id };
        var ownMapping = new ProjectMonthlyFieldConfig { FieldId = ownField.Id, ProjectId = project.Id, SummaryMetricId = metric.Id, HasSummaryOverride = true };
        var inheritedOverride = new ProjectMonthlyFieldConfig { FieldId = templateField.Id, ProjectId = project.Id, HasSummaryOverride = true };
        var config = new ConfigurationDocument
        {
            FieldDefinitions = [templateField, ownField],
            ProjectFieldTemplates = [new() { Id = project.TemplateId, Fields = [templateItem] }],
            ProjectMonthlyFieldConfigs = [ownMapping],
            MonthlySummaryMetrics = [metric]
        };
        var data = new ProjectDataDocument
        {
            MonthlyValues = [
                new() { ProjectId = project.Id, FieldId = templateField.Id, Year = project.Year, Month = 1, ColumnId = "plan", Value = JsonSerializer.SerializeToElement(10) },
                new() { ProjectId = project.Id, FieldId = ownField.Id, Year = project.Year, Month = 1, ColumnId = "plan", Value = JsonSerializer.SerializeToElement(20) }
            ]
        };
        CalculationResult Calculate() => new FieldFormulaEngine(config, data, [project])
            .Calculate(new(project.Id, metric.Id, project.Year, 1, "plan", "metric"));

        Check(Calculate().ErrorCode == "AmbiguousMetricMapping", "legacy duplicate must report an error");
        config.FieldDefinitions.Reverse();
        Check(Calculate().ErrorCode == "AmbiguousMetricMapping", "row order cannot change result");
        ownMapping.Visible = false;
        Check(Convert.ToDouble(Calculate().Value.Value) == 10, "hidden field does not contribute");
        ownMapping.Visible = true;
        ownMapping.AllowedColumnIds = [];
        Check(Convert.ToDouble(Calculate().Value.Value) == 10, "field without columns does not contribute");
        ownMapping.AllowedColumnIds = null;
        config.ProjectMonthlyFieldConfigs.Add(inheritedOverride);
        Check(Convert.ToDouble(Calculate().Value.Value) == 20, "explicit null removes inherited mapping while retired metric still calculates");
        return 5;
    }

    private static void Check(bool condition, string description)
    {
        if (!condition) throw new Exception("Monthly mapping: " + description);
    }
}
