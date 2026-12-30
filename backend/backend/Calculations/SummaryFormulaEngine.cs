using System.Text.Json;
using backend.Data;
using backend.Models;
using static backend.Calculations.CalculationResult;
using static backend.Calculations.RuntimeValue;

namespace backend.Calculations;

public sealed partial class FieldFormulaEngine
{
    private FieldDefinition? MetricField(string id)
    {
        var metric = config.MonthlySummaryMetrics.Find(x => x.Id == id);
        return metric == null ? null : new FieldDefinition { Id = id, Label = metric.Label, Scope = "monthly", SemanticType = metric.SemanticType };
    }

    private FieldDefinition? ProjectColumnField(string id)
    {
        var col = config.SummaryProjectColumns.Find(x => x.Id == id);
        return col == null ? null : new FieldDefinition { Id = id, Label = col.Label, Scope = "project", SemanticType = "Number" };
    }

    private FieldDefinition? CalendarField(string id) =>
        config.FieldDefinitions.Find(f => f.Id == id && f.DeletedAt == null && f.Scope == "calendar");

    private FieldDefinition? MappedProjectField(string projectId, string projectColumnId)
    {
        var template = Template(projectId);
        foreach (var field in config.FieldDefinitions)
        {
            if (field.DeletedAt != null || field.Scope != "project") continue;
            if (field.OwnerType == "project" && field.OwnerId != projectId) continue;
            var cfg = config.ProjectFieldConfigs.Find(x => x.ProjectId == projectId && x.FieldId == field.Id);
            var tpl = template?.ProjectFields.Find(x => x.FieldId == field.Id);
            var visible = cfg?.Visible ?? tpl?.Visible ?? (field.OwnerType == "project");
            if (!visible) continue;
            var mappedCol = cfg is { HasSummaryOverride: true }
                ? cfg.SummaryProjectColumnId
                : tpl?.SummaryProjectColumnId;
            if (mappedCol == projectColumnId) return field;
        }
        return null;
    }

    private CalculationResult CalculateSummary(CalculationQuery q)
    {
        var key = Key(q);
        if (cache.TryGetValue(key, out var cached)) return cached;
        if (!active.Add(key)) return Error("CircularDependency");
        try
        {
            if (active.Count > 200) return Error("CircularDependency");
            var metric = MetricField(q.FieldId);
            if (metric == null) return Error("MissingField");
            CalculationResult result;
            if (q.Kind == "metric") result = ResolveMetric(q, JsonSerializer.SerializeToElement(new { kind = "metricReference", metricId = q.FieldId }));
            else
            {
                var target = q.Kind == "summaryColumn" ? "column" : "row";
                if (target == "column" ? config.SummaryColumns.All(x => x.Id != q.SummaryId) : config.SummaryRows.All(x => x.Id != q.SummaryId)) return Error("MissingField");
                if (q.Kind == "summaryIntersection" && config.SummaryColumns.All(x => x.Id != q.SummaryColumnId)) return Error("MissingField");
                var definition = target == "column"
                    ? SummaryFormula.ResolveColumnFormula(config.SummaryFormulas, q.SummaryId!, q.FieldId, q.ColumnId, q.ProjectId)
                    : config.SummaryFormulas.Find(x => x.TargetKind == "row" && x.ProjectId == null && x.SummaryId == q.SummaryId && x.MetricId == q.FieldId && x.ColumnId == q.ColumnId);
                if (definition == null) result = Result(Scalar(null), metric.SemanticType);
                else
                {
                    var context = q;
                    if (q.Kind == "summaryColumn") context = q with { Month = ContextMonth(q.SummaryId) };
                    result = ApplyFormulaOptions(
                        EvaluateSummary(context, definition.Formula.GetProperty("ast")),
                        definition.Formula,
                        metric.SemanticType);
                }
            }
            cache[key] = result;
            return result;
        }
        finally { active.Remove(key); }
    }

    private int ContextMonth(string? summaryId) => config.SummaryColumns.Find(x => x.Id == summaryId)?.Months.DefaultIfEmpty(12).Max() ?? 12;
    public CalculationResult EvaluateSummary(CalculationQuery q, JsonElement ast)
    {
        try
        {
            var allowProjectFields = q.Kind == "summaryColumn" && !string.IsNullOrEmpty(q.ProjectId);
            new AstTypeChecker((kind, id) => kind switch
            {
                "fieldReference" => CalendarField(id) ?? (allowProjectFields ? Field(q.ProjectId, id) : null),
                "projectColumnReference" => ProjectColumnField(id),
                _ => MetricField(id),
            }).Check(ast);
            return new AstEvaluator(reference =>
            {
                var refKind = Text(reference, "kind");
                if (refKind == "fieldReference")
                {
                    var fieldId = Text(reference, "fieldId") ?? "";
                    if (CalendarField(fieldId) != null || allowProjectFields)
                        return ResolveOne(q with { Kind = "field" }, reference, fieldId);
                    return Error("MissingField");
                }
                if (refKind == "projectColumnReference")
                    return ResolveProjectColumn(q, reference);
                return ResolveSummary(q, reference);
            }).Evaluate(ast);
        }
        catch (FormulaTypeException ex) { return Error(ex.Message); }
        catch (Exception ex) when (ex is InvalidOperationException or KeyNotFoundException or FormatException or ArgumentException) { return Error("InvalidFormula"); }
    }

    private CalculationResult ResolveProjectColumn(CalculationQuery q, JsonElement reference, bool currentProject = false)
    {
        var colId = Text(reference, "projectColumnId") ?? "";
        var colField = ProjectColumnField(colId);
        if (colField == null) return Error("MissingField");
        if (!currentProject && Text(reference, "projectScope") is "all" or "filtered")
        {
            var values = new Dictionary<string, object?>();
            var trace = new List<TraceEntry>();
            foreach (var project in ScopedProjects(q, reference))
            {
                var result = ResolveProjectColumn(q with { ProjectId = project.Id }, reference, true);
                if (result.State == "Error") return result;
                trace.AddRange(result.Trace);
                values[$"p:{project.Id}"] = result.Value.Value;
            }
            return Result(Series("project", values), colField.SemanticType, trace);
        }
        var mapped = MappedProjectField(q.ProjectId, colId);
        if (mapped == null) return Result(Scalar(null), colField.SemanticType);
        return ResolveOne(
            q with { Kind = "field" },
            JsonSerializer.SerializeToElement(new { kind = "fieldReference", fieldId = mapped.Id }),
            mapped.Id);
    }

    private IEnumerable<Project> ScopedProjects(CalculationQuery q, JsonElement reference) => projects.Where(p => p.Year == q.Year && (Text(reference, "projectScope") != "filtered" || filteredProjects == null || filteredProjects.Contains(p.Id)));

    private CalculationResult ProjectSeries(CalculationQuery q, JsonElement reference, Func<Project, CalculationResult> calculate, bool wrap = false)
    {
        var values = new Dictionary<string, object?>();
        var trace = new List<TraceEntry>();
        var monthSeries = false;
        var metric = MetricField(Text(reference, "metricId") ?? "");
        if (metric == null) return Error("MissingField");
        foreach (var project in ScopedProjects(q, reference))
        {
            var result = calculate(project);
            if (result.State == "Error") return result;
            if (wrap)
            {
                trace.Add(new(metric.Label, metric.Id, project.Id, null, Text(reference, "columnId") ?? q.ColumnId, result.Value.Value, metric.SemanticType, 0));
                trace.AddRange(result.Trace.Select(x => x with { ReferenceDepth = (x.ReferenceDepth ?? 0) + 1 }));
            }
            else trace.AddRange(result.Trace);
            if (result.Value.Kind == "scalar") values[$"p:{project.Id}"] = result.Value.Value;
            else
            {
                monthSeries = true;
                foreach (var (key, value) in result.Value.Values!) values[$"p:{project.Id}|{key}"] = value;
            }
        }
        return Result(Series(monthSeries ? "projectMonth" : "project", values), metric.SemanticType, trace);
    }

    private readonly Lazy<MonthlySummaryMappings> monthlyMappings = new(() => new MonthlySummaryMappings(config));
    private readonly Dictionary<string, ILookup<string, MonthlySummaryMapping>> monthlyMappingsByProject = [];

    private IEnumerable<MonthlySummaryMapping> MappedFields(string projectId, string metricId)
    {
        if (!monthlyMappingsByProject.TryGetValue(projectId, out var sources))
        {
            sources = monthlyMappings.Value.ForProject(projectId, Template(projectId)?.Id).ToLookup(item => item.MetricId);
            monthlyMappingsByProject[projectId] = sources;
        }
        return sources[metricId];
    }

    private CalculationResult ResolveMetric(CalculationQuery q, JsonElement reference, bool currentProject = false)
    {
        var id = Text(reference, "metricId") ?? "";
        var metric = MetricField(id);
        if (metric == null) return Error("MissingField");
        if (!currentProject && Text(reference, "projectScope") is "all" or "filtered")
            return ProjectSeries(q, reference, p => ResolveMetric(q with { ProjectId = p.Id }, reference, true));
        var sources = MappedFields(q.ProjectId, id).Take(2).ToArray();
        if (sources.Length == 0) return Result(Scalar(null), metric.SemanticType);
        if (sources.Length > 1) return Error("AmbiguousMetricMapping");
        var field = sources[0].Field;
        var properties = new Dictionary<string, object?> { ["kind"] = "fieldReference", ["fieldId"] = field.Id };
        if (reference.TryGetProperty("period", out var period)) properties["period"] = period;
        if (Text(reference, "columnId") is string column) properties["columnId"] = column;
        return ResolveOne(q with { Kind = "field" }, JsonSerializer.SerializeToElement(properties), field.Id);
    }

    private CalculationResult ResolveSummary(CalculationQuery q, JsonElement reference)
    {
        var kind = Text(reference, "kind");
        var column = Text(reference, "columnId");
        if (string.IsNullOrEmpty(column)) column = q.ColumnId;
        var metricId = Text(reference, "metricId") ?? "";
        var id = Text(reference, "summaryId");
        var across = Text(reference, "projectScope") is "all" or "filtered";
        if (kind == "metricReference")
        {
            if (q.Kind != "summaryIntersection") return ResolveMetric(q, reference);
            CalculationResult One(Project? p) => Calculate(q with { Kind = "summaryColumn", ProjectId = p?.Id ?? q.ProjectId, FieldId = metricId, SummaryId = q.SummaryColumnId, ColumnId = column });
            return across ? ProjectSeries(q, reference, p => One(p), true) : One(null);
        }
        if (kind != "summaryReference") return Error("MissingField");
        if (Text(reference, "summaryKind") == "column")
        {
            CalculationResult One(Project? p) => Calculate(q with { Kind = "summaryColumn", ProjectId = p?.Id ?? q.ProjectId, FieldId = metricId, SummaryId = id, ColumnId = column });
            return across ? ProjectSeries(q, reference, p => One(p)) : One(null);
        }
        if (q.Kind == "summaryIntersection" && !reference.TryGetProperty("period", out _))
            return Calculate(q with { SummaryId = id, FieldId = metricId, ColumnId = column });
        var metric = MetricField(metricId);
        if (metric == null) return Error("MissingField");
        var contextMonth = q.Kind == "summaryIntersection" ? ContextMonth(q.SummaryColumnId) : q.Month;
        var months = ResolveMonths(reference, contextMonth, out var multi);
        if (months == null) return Error("InvalidFormula");
        var trace = new List<TraceEntry>();
        var values = new Dictionary<string, object?>();
        foreach (var month in months)
        {
            var result = month is < 1 or > 12 ? Result(Scalar(metric.SemanticType == "Number" ? 0d : null), metric.SemanticType)
                : Calculate(q with { Kind = "summaryRow", SummaryId = id, FieldId = metricId, Month = month, ColumnId = column });
            var label = $"{config.SummaryRows.Find(x => x.Id == id)?.Label ?? id} · {metric.Label}";
            var root = new TraceEntry(label, metricId, null, month, column, result.Value.Value, metric.SemanticType, 0);
            trace.Add(root);
            trace.AddRange(result.Trace.Where(x => !(x.FieldId == root.FieldId && x.ProjectId == null && x.Month == month && x.ColumnId == column && (x.ReferenceDepth ?? 0) == 0)).Select(x => x with { ReferenceDepth = (x.ReferenceDepth ?? 0) + 1 }));
            if (result.State == "Error") return result with { Trace = trace };
            values[$"m:{month}"] = result.Value.Value;
        }
        return Result(multi ? Series("month", values) : Scalar(values.Values.FirstOrDefault()), metric.SemanticType, trace);
    }

    private static int[]? ResolveMonths(JsonElement reference, int month, out bool multi)
    {
        var period = reference.TryGetProperty("period", out var p) ? p : default;
        var kind = Text(period, "kind") ?? "current";
        multi = kind is "range" or "selected" or "even" or "odd" or "ytd";
        int Number(string key) => period.GetProperty(key).GetInt32();
        if (kind == "range" && (Number("from") < 1 || Number("to") > 12 || Number("to") < Number("from"))) return null;
        var result = kind switch
        {
            "previous" => [month - 1], "next" => [month + 1], "offset" => [month + Number("amount")], "specific" => [Number("month")],
            "range" => Enumerable.Range(Number("from"), Number("to") - Number("from") + 1).ToArray(),
            "selected" => period.GetProperty("months").EnumerateArray().Select(x => x.GetInt32()).ToArray(),
            "even" => [2, 4, 6, 8, 10, 12], "odd" => [1, 3, 5, 7, 9, 11], "ytd" => Enumerable.Range(1, month).ToArray(), _ => new[] { month }
        };
        return result.Length is > 0 and <= 12 ? result.Distinct().Order().ToArray() : null;
    }
}
