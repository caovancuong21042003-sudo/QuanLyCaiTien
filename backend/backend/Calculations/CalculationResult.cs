using System.Text.Json.Serialization;

namespace backend.Calculations;

public sealed record RuntimeValue
{
    public string Kind { get; init; } = "scalar";
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? Axis { get; init; }
    public object? Value { get; init; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public Dictionary<string, object?>? Values { get; init; }
    private static object? NormalizeScalar(object? value) => value is double d && d == 0d ? 0d : value;
    public static RuntimeValue Scalar(object? value) => new() { Value = NormalizeScalar(value) };
    public static RuntimeValue Series(string axis, Dictionary<string, object?> values) =>
        new() { Kind = "series", Axis = axis, Values = values.ToDictionary(kv => kv.Key, kv => NormalizeScalar(kv.Value)) };
}
public sealed record TraceEntry(string Label, string FieldId, string? ProjectId, int? Month, string? ColumnId, object? Value, string SemanticType, int? ReferenceDepth = null);
public sealed record CalculationResult
{
    public string State { get; init; } = "Value";
    public RuntimeValue Value { get; init; } = RuntimeValue.Scalar(null);
    public string SemanticType { get; init; } = "Number";
    public string? ErrorCode { get; init; }
    public string? OriginalError { get; init; }
    public bool UsedFallback { get; init; }
    public List<TraceEntry> Trace { get; init; } = [];
    public static CalculationResult Result(RuntimeValue value, string semanticType = "Number", List<TraceEntry>? trace = null) => new()
    {
        Value = value, SemanticType = semanticType, Trace = trace ?? [],
        State = value.Kind == "scalar" ? value.Value == null ? "Null" : "Value" : value.Values!.Values.All(x => x == null) ? "Null" : "Value"
    };
    public static CalculationResult Error(string code, List<TraceEntry>? trace = null) => new() { State = "Error", ErrorCode = code, Trace = trace ?? [] };
}
public sealed record CalculationQuery(string ProjectId, string FieldId, int Year, int Month, string ColumnId,
    string Kind = "field", string? SummaryId = null, string? SummaryColumnId = null);
