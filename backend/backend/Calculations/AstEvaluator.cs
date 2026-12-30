using System.Text.Json;
using static backend.Calculations.CalculationResult;
using static backend.Calculations.RuntimeValue;

namespace backend.Calculations;

public sealed class AstEvaluator(Func<JsonElement, CalculationResult> resolve)
{
    public static object? Raw(JsonElement? value)
    {
        if (value == null) return null;
        var node = value.Value;
        if (node.ValueKind == JsonValueKind.Object && node.TryGetProperty("numericValue", out var numeric)) return Raw(numeric);
        return node.ValueKind switch
        {
            JsonValueKind.Number => node.GetDouble(), JsonValueKind.String => node.GetString(),
            JsonValueKind.True => true, JsonValueKind.False => false, JsonValueKind.Object or JsonValueKind.Array => node,
            _ => null,
        };
    }
    private static bool Truth(object? value) => value switch { null => false, bool b => b, double n => n != 0, string s => s.Length > 0, _ => true };
    private static object? At(RuntimeValue value, string? key = null) => value.Kind == "scalar" ? value.Value : key != null && value.Values!.TryGetValue(key, out var item) ? item : null;
    private static string[] Axes(IEnumerable<RuntimeValue> inputs) => inputs.Where(x => x.Kind == "series").Select(x => x.Axis!).Distinct().ToArray();
    private static List<object?> Flatten(IEnumerable<RuntimeValue> inputs) => inputs.SelectMany(x => x.Kind == "scalar" ? (IEnumerable<object?>)new[] { x.Value } : x.Values!.Values).ToList();
    private static RuntimeValue Map(List<RuntimeValue> inputs, Func<List<object?>, object?> callback)
    {
        var axis = Axes(inputs).FirstOrDefault();
        if (axis == null) return Scalar(callback(inputs.Select(x => At(x)).ToList()));
        var keys = inputs.Where(x => x.Kind == "series").SelectMany(x => x.Values!.Keys).Distinct().ToList();
        return Series(axis, keys.ToDictionary(key => key, key => callback(inputs.Select(x => At(x, key)).ToList())));
    }
    public CalculationResult Evaluate(JsonElement ast, int depth = 0)
    {
        if (depth > 100) return Error("InvalidFormula");
        try { return EvaluateNode(ast, depth); }
        catch (Exception ex) when (ex is KeyNotFoundException or InvalidOperationException or FormatException or OverflowException or ArgumentException) { return Error("InvalidFormula"); }
    }
    private CalculationResult EvaluateNode(JsonElement ast, int depth)
    {
        CalculationResult Eval(JsonElement node) => Evaluate(node, depth + 1);
        var kind = ast.GetProperty("kind").GetString();
        if (kind == "literal")
        {
            var value = Raw(ast.GetProperty("value"));
            return Result(Scalar(value), value is bool ? "Boolean" : value is string ? "Text" : "Number");
        }
        if (kind is "fieldReference" or "metricReference" or "summaryReference" or "projectColumnReference") return resolve(ast);
        if (kind == "binary")
        {
            var op = ast.GetProperty("operator").GetString()!;
            var left = Eval(ast.GetProperty("left"));
            if (left.State == "Error") return left;
            if (left.Value.Kind == "scalar" && (op == "AND" && left.Value.Value is false || op == "OR" && left.Value.Value is true)) return Result(Scalar(left.Value.Value), "Boolean", left.Trace);
            var right = Eval(ast.GetProperty("right"));
            if (right.State == "Error") return right;
            var trace = left.Trace.Concat(right.Trace).ToList();
            var inputs = new List<RuntimeValue> { left.Value, right.Value };
            if (Axes(inputs).Length > 1) return Error("IncompatibleSeriesAxis", trace);
            string? error = null;
            var value = Map(inputs, items =>
            {
                var arithmetic = new[] { "+", "-", "*", "/", "^" }.Contains(op);
                // Chia cho ô trống (chưa nhập) tự trả về trống (null) thay vì ép thành 0 gây lỗi #DIV/0!
                if (op == "/" && items[1] == null) return null;
                var a = items[0] ?? (arithmetic ? 0d : null); var b = items[1] ?? (arithmetic ? 0d : null);
                if (a == null || b == null) return null;
                if (arithmetic)
                {
                    if (a is not double x || b is not double y) { error = "InvalidType"; return null; }
                    if (op == "/" && y == 0 || op == "^" && x == 0 && y < 0) { error = "DivideByZero"; return null; }
                    var result = op switch { "+" => x + y, "-" => x - y, "*" => x * y, "/" => x / y, _ => Math.Pow(x, y) };
                    if (!double.IsFinite(result)) { error = "InvalidType"; return null; }
                    return result;
                }
                if (op is "=" or "!=") return op == "=" ? Equals(a, b) : !Equals(a, b);
                if (op == "AND") return Truth(a) && Truth(b);
                if (op == "OR") return Truth(a) || Truth(b);
                int comparison;
                if (a is string sa && b is string sb) comparison = string.CompareOrdinal(sa, sb);
                else if (a is double da && b is double db) comparison = da.CompareTo(db);
                else { error = "InvalidType"; return null; }
                return op switch { ">" => comparison > 0, ">=" => comparison >= 0, "<" => comparison < 0, "<=" => comparison <= 0, _ => throw new ArgumentException() };
            });
            return error == null ? Result(value, new[] { "+", "-", "*", "/", "^" }.Contains(op) ? "Number" : "Boolean", trace) : Error(error, trace);
        }
        if (kind != "function") return Error("InvalidFormula");
        var name = ast.GetProperty("name").GetString()!.ToUpperInvariant();
        if (name == "AVG") name = "AVERAGE";
        var arguments = ast.GetProperty("args").EnumerateArray().ToList();
        var exact = name switch { "IFERROR" or "IFBLANK" => 2, "ABS" or "NOT" or "ISBLANK" or "ISNUMBER" or "ISTEXT" or "LAST" or "CUMSUM" => 1, _ => 0 };
        var validArity = name switch
        {
            "IF" => arguments.Count is 2 or 3,
            "ROUND" or "ROUNDUP" or "ROUNDDOWN" => arguments.Count is 1 or 2,
            _ => arguments.Count > 0 && (exact == 0 || exact == arguments.Count),
        };
        if (!validArity) return Error("InvalidFormula");
        if (name == "IFERROR")
        {
            var primary = Eval(arguments[0]);
            if (primary.State != "Error") return primary;
            var fallback = Eval(arguments[1]);
            return fallback.State == "Error" ? fallback : fallback with { State = "ErrorFallback", OriginalError = primary.ErrorCode, UsedFallback = true, Trace = primary.Trace.Concat(fallback.Trace).ToList() };
        }
        if (name == "IFBLANK")
        {
            var primary = Eval(arguments[0]);
            if (primary.State == "Error") return primary;
            if (primary.Value.Kind == "scalar")
            {
                var isEmpty = primary.Value.Value == null || primary.Value.Value is string s && s.Length == 0;
                if (!isEmpty) return primary;
                var fallback = Eval(arguments[1]);
                return fallback with { Trace = primary.Trace.Concat(fallback.Trace).ToList() };
            }
            var fallbackSeries = Eval(arguments[1]);
            if (fallbackSeries.State == "Error") return fallbackSeries;
            var blankInputs = new List<RuntimeValue> { primary.Value, fallbackSeries.Value };
            if (Axes(blankInputs).Length > 1) return Error("IncompatibleSeriesAxis", primary.Trace.Concat(fallbackSeries.Trace).ToList());
            var blankMapped = Map(blankInputs, items => items[0] == null || items[0] is string s && s.Length == 0 ? items[1] : items[0]);
            return Result(blankMapped, primary.SemanticType == "Null" ? fallbackSeries.SemanticType : primary.SemanticType, primary.Trace.Concat(fallbackSeries.Trace).ToList());
        }
        var args = new List<CalculationResult>();
        if (name == "IF")
        {
            var condition = Eval(arguments[0]);
            if (condition.State == "Error") return condition;
            if (condition.Value.Kind == "scalar")
            {
                // Coi điều kiện trống (null) là false để IF([Thực tế] > 0, [Thực tế], [Kế hoạch]) hoạt động tự nhiên.
                CalculationResult selected;
                if (Truth(condition.Value.Value))
                    selected = Eval(arguments[1]);
                else if (arguments.Count >= 3)
                    selected = Eval(arguments[2]);
                else
                    selected = Result(Scalar(null), "Null");
                return selected with { Trace = condition.Trace.Concat(selected.Trace).ToList(), UsedFallback = condition.UsedFallback || selected.UsedFallback, OriginalError = selected.OriginalError ?? condition.OriginalError, State = condition.State == "ErrorFallback" && selected.State != "Error" ? "ErrorFallback" : selected.State };
            }
            args.Add(condition); args.AddRange(arguments.Skip(1).Select(Eval));
        }
        else args = arguments.Select(Eval).ToList();
        var failed = args.Find(x => x.State == "Error");
        if (failed != null) return failed;
        var traces = args.SelectMany(x => x.Trace).ToList();
        var values = args.Select(x => x.Value).ToList();
        var input = values[0];
        if (new[] { "SUM", "AVERAGE", "MIN", "MAX", "COUNT" }.Contains(name))
        {
            var numbers = Flatten(values).OfType<double>().ToList();
            object? result = name == "COUNT" ? (double)numbers.Count : numbers.Count == 0 ? name == "SUM" ? 0d : null
                : name switch { "SUM" => numbers.Sum(), "AVERAGE" => numbers.Average(), "MIN" => numbers.Min(), _ => numbers.Max() };
            if (result is double d && !double.IsFinite(d)) return Error("InvalidType", traces);
            return Result(Scalar(result), "Number", traces);
        }
        if (name == "SUMPRODUCT")
        {
            if (Axes(values).Length > 1) return Error("IncompatibleSeriesAxis", traces);
            var products = Map(values, items => items.Aggregate(1d, (total, item) => total * (item is double n ? n : 0d)));
            var sum = Flatten([products]).OfType<double>().Sum();
            if (!double.IsFinite(sum)) return Error("InvalidType", traces);
            return Result(Scalar(sum), "Number", traces);
        }
        if (name is "LAST" or "CUMSUM")
        {
            if (input.Kind == "series" && input.Axis != "month") return Error("IncompatibleSeriesAxis", traces);
            if (name == "LAST") return Result(Scalar(input.Kind == "scalar" ? input.Value : input.Values!.OrderBy(x => int.Parse(x.Key[2..])).Select(x => x.Value).LastOrDefault(x => x != null)), args[0].SemanticType, traces);
            if (input.Kind != "series") return Error("InvalidType", traces);
            var total = 0d;
            var cumsum = input.Values!.OrderBy(x => int.Parse(x.Key[2..])).ToDictionary(x => x.Key, x => x.Value is double n ? (object)(total += n) : null);
            if (cumsum.Values.OfType<double>().Any(x => !double.IsFinite(x))) return Error("InvalidType", traces);
            return Result(Series("month", cumsum), "Number", traces);
        }
        var supported = new[] { "IF", "AND", "OR", "NOT", "ISBLANK", "ISNUMBER", "ISTEXT", "ROUND", "ROUNDUP", "ROUNDDOWN", "ABS" };
        if (!supported.Contains(name)) return Error("InvalidFormula", traces);
        if (Axes(values).Length > 1) return Error("IncompatibleSeriesAxis", traces);
        var mapped = Map(values, items =>
        {
            if (name == "IF") return Truth(items[0]) ? items[1] : (items.Count > 2 ? items[2] : null);
            if (name == "AND") return items.All(Truth);
            if (name == "OR") return items.Any(Truth);
            if (name == "NOT") return !Truth(items[0]);
            if (name == "ISBLANK") return items[0] == null;
            if (name == "ISNUMBER") return items[0] is double;
            if (name == "ISTEXT") return items[0] is string;
            if (items[0] is not double n) return null;
            if (name == "ABS") return Math.Abs(n);
            var digits = items.Count > 1 && items[1] is double d ? d : 0d;
            var factor = Math.Pow(10, digits);
            var scaled = Math.Abs(n) * factor;
            return Math.Sign(n) * (name == "ROUND" ? Math.Floor(scaled + 0.5 + 2.220446049250313e-16 * Math.Max(1, scaled)) : name == "ROUNDUP" ? Math.Ceiling(scaled) : Math.Floor(scaled)) / factor;
        });
        if (Flatten([mapped]).OfType<double>().Any(x => !double.IsFinite(x))) return Error("InvalidType", traces);
        var resultType = name == "IF"
            ? (args[1].SemanticType == "Null" ? (args.Count > 2 ? args[2].SemanticType : "Null") : args[1].SemanticType)
            : new[] { "AND", "OR", "NOT", "ISBLANK", "ISNUMBER", "ISTEXT" }.Contains(name) ? "Boolean" : args[0].SemanticType;
        return Result(mapped, resultType, traces);
    }
}
