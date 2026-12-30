using System.Text.Json;
using backend.Models;
using static backend.Calculations.CalculationResult;
using static backend.Calculations.RuntimeValue;

namespace backend.Calculations;

public sealed partial class FieldFormulaEngine(ConfigurationDocument config, ProjectDataDocument data, List<Project> projects, IReadOnlySet<string>? filteredProjects = null)
{
    private readonly Dictionary<string, CalculationResult> cache = [];
    private readonly HashSet<string> active = [];
    public static string Key(CalculationQuery q) => q.Kind switch
    {
        "metric" => $"metric|{q.ProjectId}|{q.FieldId}|{q.Year}|{q.Month}|{q.ColumnId}",
        "summaryColumn" => $"summary-column|{q.ProjectId}|{q.SummaryId}|{q.FieldId}|{q.Year}|{q.ColumnId}",
        "summaryRow" => $"summary-row-month|{q.SummaryId}|{q.FieldId}|{q.Year}|{q.Month}|{q.ColumnId}",
        "summaryIntersection" => $"summary-row-column|{q.SummaryId}|{q.SummaryColumnId}|{q.FieldId}|{q.Year}|{q.ColumnId}",
        _ => $"{q.ProjectId}|{q.FieldId}|{q.Year}|{q.Month}|{q.ColumnId}"
    };
    private FieldDefinition? Field(string projectId, string fieldId) => config.FieldDefinitions.Find(f => f.Id == fieldId && f.DeletedAt == null && (f.OwnerType != "project" || f.OwnerId == projectId));
    private FieldTemplate? Template(string projectId) => config.ProjectFieldTemplates.Find(t => t.Id == projects.Find(p => p.Id == projectId)?.TemplateId);
    private bool Allowed(CalculationQuery q)
    {
        var ids = config.ProjectMonthlyFieldConfigs.Find(x => x.ProjectId == q.ProjectId && x.FieldId == q.FieldId)?.AllowedColumnIds
            ?? Template(q.ProjectId)?.Fields.Find(x => x.FieldId == q.FieldId)?.AllowedColumnIds;
        return ids == null || ids.Contains(q.ColumnId);
    }
    private JsonElement? Formula(CalculationQuery q, FieldDefinition field)
    {
        if (field.Scope == "project")
        {
            var formula = data.ProjectFormulaOverrides.Find(x => x.ProjectId == q.ProjectId && x.FieldId == q.FieldId)?.Formula;
            if (formula != null) return formula;
        }
        if (field.Scope == "monthly")
        {
            var overrides = data.FormulaOverrides.Where(x => x.FieldId == q.FieldId && x.Year == q.Year && x.ColumnId == q.ColumnId && x.Months.Contains(q.Month));
            var found = overrides.FirstOrDefault(x => x.ProjectId == q.ProjectId) ?? overrides.FirstOrDefault(x => x.ProjectId == null);
            if (found != null) return found.Formula;
        }
        if (field.Scope != "calendar")
        {
            var template = Template(q.ProjectId);
            if (template?.DisabledFormulaKeys.Contains($"{q.FieldId}|{(field.Scope == "monthly" ? q.ColumnId : "")}") == true) return null;
            var found = template?.Formulas.Find(x => x.FieldId == q.FieldId && (field.Scope == "monthly" ? (x.ColumnId ?? Text(x.Formula, "columnId")) == q.ColumnId : x.ColumnId == null));
            if (found != null) return found.Formula;
        }
        if (field.Formula is { ValueKind: JsonValueKind.Object } single)
        {
            var column = Text(single, "columnId");
            return field.Scope != "monthly" || column == null || column == q.ColumnId ? single : null;
        }
        if (field.Scope == "monthly" && field.ColumnFormulas is { ValueKind: JsonValueKind.Array } list)
            foreach (var formula in list.EnumerateArray()) if (Text(formula, "columnId") == q.ColumnId) return formula;
        return null;
    }
    public JsonElement? EffectiveFormula(CalculationQuery query)
    {
        var field = Field(query.ProjectId, query.FieldId);
        return field == null ? null : Formula(query, field);
    }
    public CalculationResult Calculate(CalculationQuery q)
    {
        if (q.Kind != "field") return CalculateSummary(q);
        var key = Key(q);
        if (cache.TryGetValue(key, out var cached)) return cached;
        if (!active.Add(key)) return Error("CircularDependency");
        try
        {
            if (active.Count > 200) return Error("CircularDependency");
            var field = Field(q.ProjectId, q.FieldId);
            if (field == null) return Error("MissingField");
            var project = projects.Find(x => x.Id == q.ProjectId);
            if (field.Scope != "calendar" && project?.Year != q.Year || field.Scope == "monthly" && !Allowed(q)) return Result(Scalar(null), field.SemanticType);
            var formula = Formula(q, field);
            CalculationResult result;
            if (formula is { ValueKind: JsonValueKind.Object } f)
            {
                var onlyFromStart = field.Scope == "monthly" && project != null
                    && f.TryGetProperty("onlyFromStartMonth", out var onlyStartProp)
                    && onlyStartProp.ValueKind == JsonValueKind.True;
                if (onlyFromStart && q.Month < project!.StartMonth)
                    result = Result(Scalar(null), field.SemanticType);
                else
                    result = ApplyFormulaOptions(Evaluate(q, f.GetProperty("ast")), f, field.SemanticType);
            }
            else
            {
                JsonElement? stored = field.InputMode == "fixed" ? field.FixedValue : field.Scope switch
                {
                    "project" => data.FieldValues.Find(x => x.ProjectId == q.ProjectId && x.FieldId == q.FieldId)?.Value,
                    "calendar" => data.CalendarValues.Find(x => x.FieldId == q.FieldId && x.Year == q.Year && x.Month == q.Month)?.Value,
                    _ => data.MonthlyValues.Find(x => x.ProjectId == q.ProjectId && x.FieldId == q.FieldId && x.Year == q.Year && x.Month == q.Month && x.ColumnId == q.ColumnId)?.Value,
                };
                var value = AstEvaluator.Raw(stored);
                result = Result(Scalar(value), field.SemanticType, [new(field.Label, field.Id, q.ProjectId, field.Scope == "project" ? null : q.Month, field.Scope == "monthly" ? q.ColumnId : null, value, field.SemanticType)]);
            }
            if (result.State == "Error" && field.ErrorPolicy is { ValueKind: JsonValueKind.Object } policy && policy.TryGetProperty("useDefaultValue", out var use) && use.ValueKind == JsonValueKind.True)
                result = Result(Scalar(policy.TryGetProperty("defaultValue", out var value) ? AstEvaluator.Raw(value) : null), field.SemanticType, result.Trace) with { State = "ErrorFallback", OriginalError = result.ErrorCode, UsedFallback = true };
            cache[key] = result;
            return result;
        }
        finally { active.Remove(key); }
    }

    public static CalculationResult ApplyFormulaOptions(CalculationResult result, JsonElement formulaObj, string semanticType)
    {
        if (formulaObj.ValueKind != JsonValueKind.Object) return result;
        if (result.State != "Error"
            && formulaObj.TryGetProperty("blankWhenInputsEmpty", out var blankProp)
            && blankProp.ValueKind == JsonValueKind.True)
        {
            var monthlyInputs = result.Trace.Where(t => t.Month != null && !string.IsNullOrEmpty(t.ProjectId)).ToList();
            if (monthlyInputs.Count > 0 && monthlyInputs.All(t => t.Value == null))
                return Result(Scalar(null), semanticType, result.Trace);
        }
        if (result.State == "Error"
            && formulaObj.TryGetProperty("onError", out var onErrorProp)
            && onErrorProp.ValueKind == JsonValueKind.String)
        {
            var mode = onErrorProp.GetString();
            if (mode == "null")
                return Result(Scalar(null), semanticType, result.Trace) with { State = "ErrorFallback", OriginalError = result.ErrorCode, UsedFallback = true };
            if (mode == "zero")
                return Result(Scalar(0d), semanticType, result.Trace) with { State = "ErrorFallback", OriginalError = result.ErrorCode, UsedFallback = true };
        }
        return result;
    }

    public CalculationResult EvaluatePreview(CalculationQuery q, JsonElement ast, JsonElement? formulaOptions)
    {
        if (q.Kind == "field")
        {
            var field = Field(q.ProjectId, q.FieldId);
            var project = projects.Find(x => x.Id == q.ProjectId);
            var semanticType = field?.SemanticType ?? "Number";
            if (formulaOptions is { ValueKind: JsonValueKind.Object } opts)
            {
                if (field?.Scope == "monthly" && project != null
                    && opts.TryGetProperty("onlyFromStartMonth", out var onlyStartProp)
                    && onlyStartProp.ValueKind == JsonValueKind.True
                    && q.Month < project.StartMonth)
                    return Result(Scalar(null), semanticType);
                return ApplyFormulaOptions(Evaluate(q, ast), opts, semanticType);
            }
            return Evaluate(q, ast);
        }

        var summaryResult = EvaluateSummary(q, ast);
        if (formulaOptions is { ValueKind: JsonValueKind.Object } summaryOpts)
        {
            var semanticType = MetricField(q.FieldId)?.SemanticType ?? "Number";
            return ApplyFormulaOptions(summaryResult, summaryOpts, semanticType);
        }
        return summaryResult;
    }

    public CalculationResult Evaluate(CalculationQuery q, JsonElement ast)
    {
        try
        {
            new AstTypeChecker(id => Field(q.ProjectId, id) ?? MetricField(id)).Check(ast);
            return new AstEvaluator(reference => Resolve(q, reference)).Evaluate(ast);
        }
        catch (FormulaTypeException ex) { return Error(ex.Message); }
        catch (Exception ex) when (ex is InvalidOperationException or KeyNotFoundException or FormatException or ArgumentException) { return Error("InvalidFormula"); }
    }
    private CalculationResult Resolve(CalculationQuery q, JsonElement reference)
    {
        if (Text(reference, "kind") is "metricReference" or "summaryReference") return ResolveSummary(q, reference);
        if (Text(reference, "kind") != "fieldReference") return Error("MissingField");
        var id = Text(reference, "fieldId") ?? "";
        var scope = Text(reference, "projectScope");
        if (scope is "all" or "filtered")
        {
            var values = new Dictionary<string, object?>();
            var traces = new List<TraceEntry>();
            var hasMonths = false;
            foreach (var project in projects.Where(x => x.Year == q.Year && (scope != "filtered" || filteredProjects == null || filteredProjects.Contains(x.Id))))
            {
                var result = ResolveOne(q with { ProjectId = project.Id }, reference, id);
                if (result.State == "Error") return result;
                traces.AddRange(result.Trace);
                if (result.Value.Kind == "scalar") values[$"p:{project.Id}"] = result.Value.Value;
                else { hasMonths = true; foreach (var (key, value) in result.Value.Values!) values[$"p:{project.Id}|{key}"] = value; }
            }
            return Result(Series(hasMonths ? "projectMonth" : "project", values), trace: traces);
        }
        return ResolveOne(q, reference, id);
    }
    private CalculationResult ResolveOne(CalculationQuery q, JsonElement reference, string id)
    {
        var field = Field(q.ProjectId, id);
        if (field == null) return Error("MissingField");
        CalculationResult Wrap(CalculationResult result, int? month, string? column)
        {
            var root = new TraceEntry(field.Label, field.Id, q.ProjectId, month, column, result.Value.Kind == "scalar" ? result.Value.Value : null, field.SemanticType, 0);
            var nested = result.Trace.Where(x => !(x.FieldId == root.FieldId && x.ProjectId == root.ProjectId && x.Month == root.Month && x.ColumnId == root.ColumnId && (x.ReferenceDepth ?? 0) == 0))
                .Select(x => x with { ReferenceDepth = (x.ReferenceDepth ?? 0) + 1 });
            return result with { Trace = new[] { root }.Concat(nested).ToList() };
        }
        if (field.Scope == "project") return Wrap(Calculate(q with { FieldId = id }), null, null);
        var period = reference.TryGetProperty("period", out var p) ? p : default;
        var kind = Text(period, "kind") ?? "current";
        int Get(string key, int fallback = 0) => period.ValueKind == JsonValueKind.Object && period.TryGetProperty(key, out var value) ? value.GetInt32() : fallback;
        if (kind == "range" && (Get("to") - (long)Get("from") is > 12 or < 0)) return Error("InvalidFormula");
        var months = kind switch
        {
            "previous" => new[] { q.Month - 1 }, "next" => [q.Month + 1], "offset" => [q.Month + Get("amount")], "specific" => [Get("month")],
            "range" => Enumerable.Range(Get("from"), Math.Max(0, Get("to") - Get("from") + 1)).ToArray(),
            "selected" => period.GetProperty("months").EnumerateArray().Select(x => x.GetInt32()).ToArray(),
            "even" => [2, 4, 6, 8, 10, 12], "odd" => [1, 3, 5, 7, 9, 11], "ytd" => Enumerable.Range(1, q.Month).ToArray(), _ => [q.Month],
        };
        if (months.Length == 0 || months.Length > 12) return Error("InvalidFormula");
        if (months.Any(x => x is < 1 or > 12)) return Result(Scalar(field.SemanticType == "Number" ? 0d : null), field.SemanticType);
        var column = Text(reference, "columnId") ?? q.ColumnId;
        var results = months.Select(month => (month, result: Calculate(q with { FieldId = id, Month = month, ColumnId = column }))).ToList();
        var failure = results.Find(x => x.result.State == "Error");
        if (failure.result != null) return failure.result;
        var wrapped = results.Select(x => (x.month, result: Wrap(x.result, x.month, column))).ToList();
        if (months.Length == 1 && !new[] { "range", "selected", "even", "odd", "ytd" }.Contains(kind)) return wrapped[0].result;
        return Result(Series("month", wrapped.ToDictionary(x => $"m:{x.month}", x => x.result.Value.Value)), field.SemanticType, wrapped.SelectMany(x => x.result.Trace).ToList());
    }
    internal static string? Text(JsonElement value, string key) => value.ValueKind == JsonValueKind.Object && value.TryGetProperty(key, out var property) && property.ValueKind == JsonValueKind.String ? property.GetString() : null;
}

public sealed class FormulaTypeException(string code) : Exception(code);
internal sealed class AstTypeChecker(Func<string, string, FieldDefinition?> fieldByKind)
{
    public AstTypeChecker(Func<string, FieldDefinition?> field) : this((_, id) => field(id)) { }
    private sealed record TypeInfo(string Semantic, string? Axis = null);
    private static void Require(bool value, string error = "InvalidType") { if (!value) throw new FormulaTypeException(error); }
    private static string? Common(IEnumerable<TypeInfo> types)
    {
        var axes = types.Where(x => x.Axis != null).Select(x => x.Axis).Distinct().ToList();
        Require(axes.Count <= 1, "IncompatibleSeriesAxis"); return axes.FirstOrDefault();
    }
    public void Check(JsonElement ast) => Infer(ast, 0);
    private TypeInfo Infer(JsonElement ast, int depth)
    {
        Require(depth <= 100, "InvalidFormula");
        var kind = FieldFormulaEngine.Text(ast, "kind");
        if (kind == "literal") return new(ast.GetProperty("value").ValueKind switch { JsonValueKind.Null => "Null", JsonValueKind.Number => "Number", JsonValueKind.True or JsonValueKind.False => "Boolean", _ => "Text" });
        if (kind is "fieldReference" or "metricReference" or "summaryReference" or "projectColumnReference")
        {
            var refIdProp = kind switch
            {
                "fieldReference" => "fieldId",
                "projectColumnReference" => "projectColumnId",
                _ => "metricId",
            };
            var definition = fieldByKind(kind, ast.GetProperty(refIdProp).GetString()!) ?? throw new FormulaTypeException("MissingField");
            var project = FieldFormulaEngine.Text(ast, "projectScope") is "all" or "filtered";
            var month = definition.Scope != "project" && ast.TryGetProperty("period", out var period) && FieldFormulaEngine.Text(period, "kind") is "range" or "selected" or "even" or "odd" or "ytd";
            if (kind == "summaryReference") return new(definition.SemanticType, FieldFormulaEngine.Text(ast, "summaryKind") == "column" ? project ? "project" : null : month ? "month" : null);
            return new(definition.SemanticType, project && month ? "projectMonth" : project ? "project" : month ? "month" : null);
        }
        TypeInfo Visit(JsonElement node) => Infer(node, depth + 1);
        if (kind == "binary")
        {
            var left = Visit(ast.GetProperty("left")); var right = Visit(ast.GetProperty("right"));
            var axis = Common([left, right]); var op = FieldFormulaEngine.Text(ast, "operator");
            if (op is "AND" or "OR") { Require(new[] { left, right }.All(x => x.Semantic is "Boolean" or "Null")); return new("Boolean", axis); }
            if (op is ">" or ">=" or "<" or "<=" or "=" or "!=") return new("Boolean", axis);
            Require(left.Semantic == "Null" || right.Semantic == "Null" || left.Semantic == "Number" && right.Semantic == "Number");
            return new("Number", axis);
        }
        Require(kind == "function", "InvalidFormula");
        var name = FieldFormulaEngine.Text(ast, "name")!.ToUpperInvariant();
        if (name == "AVG") name = "AVERAGE";
        var args = ast.GetProperty("args").EnumerateArray().Select(Visit).ToList();
        var exact = name switch { "IFERROR" or "IFBLANK" => 2, "ABS" or "NOT" or "ISBLANK" or "ISNUMBER" or "ISTEXT" or "LAST" or "CUMSUM" => 1, _ => 0 };
        var validArity = name switch
        {
            "IF" => args.Count is 2 or 3,
            "ROUND" or "ROUNDUP" or "ROUNDDOWN" => args.Count is 1 or 2,
            _ => args.Count > 0 && (exact == 0 || exact == args.Count),
        };
        Require(validArity, "InvalidFormula");
        var input = args[0];
        void Numbers() => Require(args.All(x => x.Semantic is "Number" or "Null"));
        if (name is "SUM" or "AVERAGE" or "MIN" or "MAX" or "SUMPRODUCT") { Numbers(); if (name == "SUMPRODUCT") Common(args); return new("Number"); }
        if (name == "COUNT") return new("Number");
        if (name == "LAST") { Require(input.Axis is null or "month", "IncompatibleSeriesAxis"); return new(input.Semantic); }
        if (name == "CUMSUM") { Require(input.Axis == "month", input.Axis == null ? "InvalidType" : "IncompatibleSeriesAxis"); Numbers(); return new("Number", "month"); }
        if (name == "IF") { Require(input.Semantic is "Boolean" or "Null"); return new(args[1].Semantic == "Null" ? (args.Count > 2 ? args[2].Semantic : "Null") : args[1].Semantic, Common(args)); }
        if (name is "IFERROR" or "IFBLANK") return new(args.Find(x => x.Semantic != "Null")?.Semantic ?? "Null", Common(args));
        if (name is "AND" or "OR" or "NOT") { Require(args.All(x => x.Semantic is "Boolean" or "Null")); return new("Boolean", Common(args)); }
        if (name is "ISBLANK" or "ISNUMBER" or "ISTEXT") return new("Boolean", input.Axis);
        Require(new[] { "ROUND", "ROUNDUP", "ROUNDDOWN", "ABS" }.Contains(name), "InvalidFormula"); Numbers(); return new("Number", Common(args));
    }
}
