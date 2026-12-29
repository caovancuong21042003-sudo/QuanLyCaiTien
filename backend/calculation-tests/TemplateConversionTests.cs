using System.Text.Json;
using System.Text.Json.Nodes;
using backend.Calculations;
using backend.Data;
using backend.Models;

internal static class TemplateConversionTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static T Copy<T>(T value) => JsonSerializer.Deserialize<T>(JsonSerializer.Serialize(value, Json), Json)!;
    private static void Check(bool condition, string name) { if (!condition) throw new Exception("Template conversion: " + name); }
    private static double Number(CalculationResult result) => Convert.ToDouble(result.Value.Value);
    public static int Run(ConfigurationDocument original, ProjectDataDocument values, List<Project> projects)
    {
        var tests = 0;
        foreach (var source in projects)
        {
            var result = ProjectTemplateConversion.Prepare(original, values, projects, source, "Converted " + source.Name, "Test");
            Check(result.Project.TemplateId != source.TemplateId, "source adopts new template");
            Check(original.ProjectFieldTemplates.All(t => t.Id != result.Project.TemplateId), "input snapshot unchanged");
            Check(result.Configuration.ProjectMonthlyLayouts.All(x => x.ProjectId != source.Id), "layout inherits template");
            foreach (var (oldId, newId) in result.FieldMappings)
            {
                var old = original.FieldDefinitions.Single(x => x.Id == oldId);
                Check(old.OwnerType == "library" ? oldId == newId : oldId != newId, "stable shared IDs/private copy");
                Check(result.Configuration.FieldDefinitions.Single(x => x.Id == newId).OwnerType == "library", "library ownership");
            }
            SummaryValidation.Validate(result.Configuration);
            ChartValidation.Validate(result.Configuration);
            tests += 5;
        }

        var config = Copy(original);
        var data = Copy(values);
        var privateSource = projects.Single(p => p.Id == "project-4");
        config.FieldDefinitions.Add(new() { Id = "hidden-dependency", Code = "hiddenDependency", Label = "Hidden", Scope = "monthly", OwnerType = "project", OwnerId = privateSource.Id, InputMode = "manual", RowIndex = 1 });
        config.ProjectMonthlyFieldConfigs.Add(new() { ProjectId = privateSource.Id, FieldId = "hidden-dependency", Visible = false });
        data.MonthlyValues.Add(new() { ProjectId = privateSource.Id, FieldId = "hidden-dependency", Year = privateSource.Year, Month = 2, ColumnId = "plan", Value = JsonSerializer.SerializeToElement(123d) });
        var ast = new { kind = "fieldReference", fieldId = "hidden-dependency", columnId = "plan" };
        data.FormulaOverrides.Add(new() { Id = "private-month-rule", ProjectId = privateSource.Id, FieldId = "custom-saving", ColumnId = "plan", Year = privateSource.Year, Months = [2], Formula = JsonSerializer.SerializeToElement(new { id = "rule", ast, internalExpression = "( [ref:hidden-dependency|plan|current] )", preserveUserParentheses = true }) });
        data.ProjectFormulaOverrides.Add(new() { Id = "private-info-rule", ProjectId = privateSource.Id, FieldId = "custom-price", Formula = JsonSerializer.SerializeToElement(new { id = "price-rule", ast = new { kind = "literal", value = 0.22 }, internalExpression = "( 0.22 )", preserveUserParentheses = true }) });
        var converted = ProjectTemplateConversion.Prepare(config, data, projects, privateSource, "With hidden dependency", "");
        var template = converted.Configuration.ProjectFieldTemplates.Single(t => t.Id == converted.Project.TemplateId);
        var hiddenId = converted.FieldMappings["hidden-dependency"];
        Check(template.Fields.Single(f => f.FieldId == hiddenId).Visible == false, "hidden dependency stays hidden in template");
        var savingId = converted.FieldMappings["custom-saving"];
        var rule = converted.Data.FormulaOverrides.Single(o => o.ProjectId == privateSource.Id && o.FieldId == savingId);
        Check(rule.Months.SequenceEqual(new[] { 2 }), "month override scope unchanged");
        Check(rule.Formula.GetProperty("ast").GetProperty("fieldId").GetString() == hiddenId && rule.Formula.GetProperty("internalExpression").GetString()!.Contains(hiddenId), "AST and parenthesized expression remapped");
        Check(converted.Data.ProjectFormulaOverrides.All(x => x.ProjectId != privateSource.Id || x.FieldId != converted.FieldMappings["custom-price"]), "information formula inherits");
        var sourceProjects = projects.Select(p => p.Id == privateSource.Id ? converted.Project : p).ToList();
        Check(Number(new FieldFormulaEngine(converted.Configuration, converted.Data, sourceProjects).Calculate(new(privateSource.Id, savingId, privateSource.Year, 2, "plan"))) == 123, "month override value preserved");
        template.Formulas.Single(f => f.FieldId == savingId && f.ColumnId == "plan").Formula = JsonSerializer.SerializeToElement(new { id = "edit", ast = new { kind = "literal", value = 77d } });
        var edited = new FieldFormulaEngine(converted.Configuration, converted.Data, sourceProjects);
        Check(Number(edited.Calculate(new(privateSource.Id, savingId, privateSource.Year, 1, "plan"))) == 77 && Number(edited.Calculate(new(privateSource.Id, savingId, privateSource.Year, 2, "plan"))) == 123, "template edits propagate except overridden months");
        var target = Copy(privateSource); target.Id = "new-template-project"; target.TemplateId = template.Id;
        sourceProjects.Add(target);
        Check(Number(new FieldFormulaEngine(converted.Configuration, converted.Data, sourceProjects).Calculate(new(target.Id, savingId, target.Year, 2, "plan"))) == 77, "source-only month rule not inherited by new projects");

        data = Copy(values);
        data.FormulaOverrides.RemoveAll(rule => rule.ProjectId == privateSource.Id && rule.FieldId == "custom-saving" && rule.ColumnId == "plan");
        data.FormulaOverrides.Add(new()
        {
            Id = "private-annual", ProjectId = privateSource.Id, FieldId = "custom-saving", ColumnId = "plan",
            Year = privateSource.Year, Months = Enumerable.Range(1, 12).ToList(),
            Formula = JsonSerializer.SerializeToElement(new { id = "annual", ast = new { kind = "fieldReference", fieldId = "custom-price" } })
        });
        data.FieldValues.RemoveAll(value => value.ProjectId == privateSource.Id && value.FieldId == "custom-price");
        data.FieldValues.Add(new()
        {
            ProjectId = privateSource.Id, FieldId = "custom-price",
            Value = JsonSerializer.SerializeToElement(new { numericValue = 0.12, rightNote = " USD/kWh " })
        });
        converted = ProjectTemplateConversion.Prepare(original, data, projects, privateSource, "Uses annual formula", "");
        template = converted.Configuration.ProjectFieldTemplates.Single(t => t.Id == converted.Project.TemplateId);
        savingId = converted.FieldMappings["custom-saving"];
        var priceId = converted.FieldMappings["custom-price"];
        var annualFormula = template.Formulas.Single(f => f.FieldId == savingId && f.ColumnId == "plan");
        Check(annualFormula.Formula.GetProperty("ast").GetProperty("fieldId").GetString() == priceId, "annual override becomes a template formula with remapped references");
        Check(!converted.Data.FormulaOverrides.Any(rule => rule.ProjectId == privateSource.Id && rule.FieldId == savingId && rule.ColumnId == "plan"), "source inherits annual template formula");
        Check(template.ProjectFields.Single(field => field.FieldId == priceId).DisplaySuffix == "USD/kWh", "numeric value suffix becomes the template default");
        var newProject = Copy(privateSource);
        newProject.Id = "annual-template-project";
        newProject.TemplateId = template.Id;
        converted.Data.FieldValues.Add(new() { ProjectId = newProject.Id, FieldId = priceId, Value = JsonSerializer.SerializeToElement(0.25) });
        sourceProjects = projects.Select(p => p.Id == privateSource.Id ? converted.Project : p).Append(newProject).ToList();
        var annualEngine = new FieldFormulaEngine(converted.Configuration, converted.Data, sourceProjects);
        Check(Number(annualEngine.Calculate(new(privateSource.Id, savingId, privateSource.Year, 1, "plan"))) == 0.12 &&
            Number(annualEngine.Calculate(new(newProject.Id, savingId, newProject.Year, 12, "plan"))) == 0.25,
            "template calculations use each project's own input, including the last month");
        annualFormula.Formula = JsonSerializer.SerializeToElement(new { id = "edited-annual", ast = new { kind = "literal", value = 9 } });
        converted.Data.FormulaOverrides.Add(new()
        {
            Id = "new-project-feb", ProjectId = newProject.Id, FieldId = savingId, ColumnId = "plan",
            Year = newProject.Year, Months = [2],
            Formula = JsonSerializer.SerializeToElement(new { id = "feb", ast = new { kind = "literal", value = 7 } })
        });
        annualEngine = new FieldFormulaEngine(converted.Configuration, converted.Data, sourceProjects);
        Check(Number(annualEngine.Calculate(new(privateSource.Id, savingId, privateSource.Year, 2, "plan"))) == 9 &&
            Number(annualEngine.Calculate(new(newProject.Id, savingId, newProject.Year, 1, "plan"))) == 9 &&
            Number(annualEngine.Calculate(new(newProject.Id, savingId, newProject.Year, 2, "plan"))) == 7,
            "template change reaches both projects except the new project's private month");

        data = Copy(values);
        data.FormulaOverrides.Add(new() { Id = "global-rule", FieldId = "savingUsd", ColumnId = "actual", Year = 2026, Months = [3], Formula = JsonSerializer.SerializeToElement(new { id = "global", ast = new { kind = "literal", value = 19d } }) });
        var shared = projects.Single(p => p.Id == "project-1");
        converted = ProjectTemplateConversion.Prepare(original, data, projects, shared, "Shared library", "");
        var sharedProjects = projects.Select(p => p.Id == shared.Id ? converted.Project : p).ToList();
        var engine = new FieldFormulaEngine(converted.Configuration, converted.Data, sharedProjects);
        Check(Number(engine.Calculate(new(shared.Id, "savingUsd", 2026, 3, "actual"))) == 19 && Number(engine.Calculate(new("project-2", "savingUsd", 2026, 3, "actual"))) == 19, "global monthly rules preserve all projects");
        data.FormulaOverrides.RemoveAll(rule => rule.ProjectId == shared.Id && rule.FieldId == "savingUsd" && rule.ColumnId == "actual");
        data.FormulaOverrides.Add(new()
        {
            Id = "shared-annual", ProjectId = shared.Id, FieldId = "savingUsd", ColumnId = "actual",
            Year = shared.Year, Months = Enumerable.Range(1, 12).ToList(),
            Formula = JsonSerializer.SerializeToElement(new { id = "shared-annual", ast = new { kind = "literal", value = 25d } })
        });
        converted = ProjectTemplateConversion.Prepare(original, data, projects, shared, "Annual with global exception", "");
        Check(converted.Data.FormulaOverrides.Single(rule => rule.Id == "shared-annual").Months.SequenceEqual(new[] { 3 }),
            "annual private formula keeps precedence only during the overlapping global month");
        return tests + 14;
    }
}
