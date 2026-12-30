using System.Globalization;
using System.Text.Json;
using backend.Calculations;
using backend.Models;

namespace backend.Data;

/// <summary>Lưu tọa độ ô Excel của toàn bộ trường lịch, dự án, hàng tháng và tổng hợp để biên dịch công thức sống.</summary>
internal sealed class ExcelCellRegistry
{
    public sealed record CellRef(string SheetName, int Row, int Column, bool AbsoluteRow = false, bool AbsoluteCol = false)
    {
        public string ColumnLetter => ToColumnLetter(Column);
        public string LocalAddress => $"{(AbsoluteCol ? "$" : "")}{ColumnLetter}{(AbsoluteRow ? "$" : "")}{Row}";

        public string FormatFor(string currentSheet) =>
            string.Equals(SheetName, currentSheet, StringComparison.Ordinal)
                ? LocalAddress
                : $"{QuoteSheetName(SheetName)}!{LocalAddress}";
    }

    private readonly Dictionary<string, CellRef> cells = [];

    public static string CalendarKey(string fieldId, int month) => $"cal|{fieldId}|{month}";
    public static string ProjectFieldKey(string projectId, string fieldId) => $"pf|{projectId}|{fieldId}";
    public static string MonthlyFieldKey(string projectId, string fieldId, int month, string columnId) =>
        $"mf|{projectId}|{fieldId}|{month}|{columnId}";
    public static string SummaryColumnKey(string projectId, string summaryColId, string metricId, string columnId) =>
        $"sc|{projectId}|{summaryColId}|{metricId}|{columnId}";
    public static string SummaryRowKey(string summaryRowId, string metricId, int month, string columnId) =>
        $"sr|{summaryRowId}|{metricId}|{month}|{columnId}";
    public static string SummaryIntersectionKey(string summaryRowId, string summaryColId, string metricId, string columnId) =>
        $"si|{summaryRowId}|{summaryColId}|{metricId}|{columnId}";

    public void Register(string key, CellRef cellRef) => cells[key] = cellRef;
    public bool Contains(string key) => cells.ContainsKey(key);
    public bool TryGet(string key, out CellRef cellRef) => cells.TryGetValue(key, out cellRef!);

    public static string QuoteSheetName(string name) => $"'{name.Replace("'", "''")}'";

    public static string ToColumnLetter(int columnNumber)
    {
        var dividend = columnNumber;
        var name = string.Empty;
        while (dividend > 0)
        {
            var modulo = (dividend - 1) % 26;
            name = Convert.ToChar('A' + modulo) + name;
            dividend = (dividend - modulo) / 26;
        }
        return name;
    }
}

/// <summary>Biên dịch công thức AST của KKV sang chuỗi công thức Excel chuẩn tương thích mọi phiên bản Excel/Sheets.</summary>
internal sealed class ExcelFormulaCompiler
{
    private const int MaxExcelFormulaLength = 8000;
    private const int MaxSubtotalArgs = 200;

    private readonly ConfigurationDocument config;
    private readonly List<Project> allYearProjects;
    private readonly List<Project> exportedProjects;
    private readonly IReadOnlySet<string>? filteredProjectIds;
    private readonly ExcelCellRegistry registry;
    private readonly MonthlySummaryMappings summaryMappings;
    private readonly string mainSheetName;

    public ExcelFormulaCompiler(
        ConfigurationDocument config,
        List<Project> allYearProjects,
        List<Project> exportedProjects,
        IReadOnlySet<string>? filteredProjectIds,
        ExcelCellRegistry registry,
        string mainSheetName)
    {
        this.config = config;
        this.allYearProjects = allYearProjects;
        this.exportedProjects = exportedProjects;
        this.filteredProjectIds = filteredProjectIds;
        this.registry = registry;
        summaryMappings = new MonthlySummaryMappings(config);
        this.mainSheetName = mainSheetName;
    }

    public sealed record MissingReference(string Scope, string ProjectId, string FieldId, int? Month, string? ColumnId);

    private abstract record CompiledValue;
    private sealed record ScalarValue(
        string Expr,
        int Precedence = 100,
        bool IsNull = false,
        ExcelCellRegistry.CellRef? PureCell = null) : CompiledValue;
    private sealed record SeriesValue(string Axis, List<(string Key, ScalarValue Value)> Items) : CompiledValue;

    /// <summary>Thu thập tất cả tham chiếu chưa có tọa độ trên sheet chính (trường ẩn, chưa ánh xạ, hoặc ngoài bộ lọc).</summary>
    public List<MissingReference> CollectMissingReferences(CalculationQuery context, JsonElement ast)
    {
        var missing = new List<MissingReference>();
        var seen = new HashSet<string>();
        CollectFromAst(context, ast, missing, seen, 0);
        return missing;
    }

    /// <summary>Biên dịch AST sang công thức Excel (không kèm dấu '=' đầu). Trả về null nếu vượt giới hạn hoặc không biên dịch được.</summary>
    public string? TryCompile(
        CalculationQuery context,
        JsonElement ast,
        string currentSheet,
        JsonElement? errorPolicy = null,
        string? onError = null)
    {
        try
        {
            var preferSubtotal = context.Kind is "summaryRow" or "summaryIntersection";
            var compiled = CompileNode(context, ast, currentSheet, preferSubtotal, 0);
            if (compiled == null) return null;

            string expr;
            if (compiled is ScalarValue scalar)
            {
                if (scalar.IsNull) return null;
                expr = scalar.Expr;
            }
            else if (compiled is SeriesValue series && series.Axis == "month")
            {
                var found = series.Items.FirstOrDefault(item => item.Key == $"m:{context.Month}").Value;
                if (found == null || found.IsNull) return null;
                expr = found.Expr;
            }
            else
            {
                return null;
            }

            if (onError == "null")
                expr = $"IFERROR({expr},\"\")";
            else if (onError == "zero")
                expr = $"IFERROR({expr},0)";
            else if (errorPolicy is { ValueKind: JsonValueKind.Object } policy &&
                policy.TryGetProperty("useDefaultValue", out var use) &&
                use.ValueKind == JsonValueKind.True)
            {
                var defaultVal = policy.TryGetProperty("defaultValue", out var dv)
                    ? FormatLiteral(AstEvaluator.Raw(dv))
                    : "0";
                expr = $"IFERROR({expr},{defaultVal})";
            }

            return expr.Length is > 0 and <= MaxExcelFormulaLength ? expr : null;
        }
        catch
        {
            return null;
        }
    }

    private void CollectFromAst(
        CalculationQuery q,
        JsonElement ast,
        List<MissingReference> missing,
        HashSet<string> seen,
        int depth)
    {
        if (depth > 80 || ast.ValueKind != JsonValueKind.Object) return;
        var kind = Text(ast, "kind");
        if (kind == "binary")
        {
            CollectFromAst(q, ast.GetProperty("left"), missing, seen, depth + 1);
            CollectFromAst(q, ast.GetProperty("right"), missing, seen, depth + 1);
            return;
        }
        if (kind == "function")
        {
            foreach (var arg in ast.GetProperty("args").EnumerateArray())
                CollectFromAst(q, arg, missing, seen, depth + 1);
            return;
        }
        if (kind == "fieldReference")
        {
            var fieldId = Text(ast, "fieldId") ?? "";
            var scope = Text(ast, "projectScope");
            IEnumerable<Project> targets = scope is "all" or "filtered"
                ? ScopedProjects(q.Year, scope)
                : allYearProjects.Where(p => p.Id == q.ProjectId);

            foreach (var project in targets)
            {
                var field = FindField(project.Id, fieldId);
                if (field == null) continue;
                if (field.Scope == "calendar") continue;
                if (field.Scope == "project")
                {
                    var key = ExcelCellRegistry.ProjectFieldKey(project.Id, field.Id);
                    if (!registry.Contains(key) && seen.Add(key))
                        missing.Add(new("project", project.Id, field.Id, null, null));
                    continue;
                }
                if (field.Scope == "monthly")
                {
                    var months = ResolveFieldMonths(ast, q.Month, out _);
                    if (months == null) continue;
                    var colId = Text(ast, "columnId") ?? q.ColumnId;
                    foreach (var m in months.Where(x => x is >= 1 and <= 12))
                    {
                        if (!IsMonthlyColumnAllowed(project, field.Id, colId)) continue;
                        var key = ExcelCellRegistry.MonthlyFieldKey(project.Id, field.Id, m, colId);
                        if (!registry.Contains(key) && seen.Add(key))
                            missing.Add(new("monthly", project.Id, field.Id, m, colId));
                    }
                }
            }
            return;
        }
        if (kind == "projectColumnReference")
        {
            var colId = Text(ast, "projectColumnId") ?? "";
            var scope = Text(ast, "projectScope");
            IEnumerable<Project> targets = scope is "all" or "filtered"
                ? ScopedProjects(q.Year, scope)
                : allYearProjects.Where(p => p.Id == q.ProjectId);
            foreach (var project in targets)
            {
                var mapped = MappedProjectField(project, colId);
                if (mapped == null) continue;
                var key = ExcelCellRegistry.ProjectFieldKey(project.Id, mapped.Id);
                if (!registry.Contains(key) && seen.Add(key))
                    missing.Add(new("project", project.Id, mapped.Id, null, null));
            }
            return;
        }
        if (kind == "metricReference")
        {
            if (q.Kind == "summaryIntersection") return;
            var metricId = Text(ast, "metricId") ?? "";
            var scope = Text(ast, "projectScope");
            IEnumerable<Project> targets = scope is "all" or "filtered"
                ? ScopedProjects(q.Year, scope)
                : allYearProjects.Where(p => p.Id == q.ProjectId);
            var months = ResolveFieldMonths(ast, q.Month, out _);
            if (months == null) return;
            var colId = Text(ast, "columnId") ?? q.ColumnId;
            foreach (var project in targets)
            {
                var mapped = summaryMappings.ForProject(project.Id, project.TemplateId)
                    .Where(m => m.MetricId == metricId).Take(2).ToArray();
                if (mapped.Length != 1) continue;
                var field = mapped[0].Field;
                foreach (var m in months.Where(x => x is >= 1 and <= 12))
                {
                    if (!IsMonthlyColumnAllowed(project, field.Id, colId)) continue;
                    var key = ExcelCellRegistry.MonthlyFieldKey(project.Id, field.Id, m, colId);
                    if (!registry.Contains(key) && seen.Add(key))
                        missing.Add(new("monthly", project.Id, field.Id, m, colId));
                }
            }
        }
    }

    private CompiledValue? CompileNode(
        CalculationQuery q,
        JsonElement ast,
        string currentSheet,
        bool preferSubtotal,
        int depth)
    {
        if (depth > 80 || ast.ValueKind != JsonValueKind.Object) return null;
        var kind = Text(ast, "kind");
        if (kind == "literal")
        {
            var raw = AstEvaluator.Raw(ast.GetProperty("value"));
            return raw == null
                ? new ScalarValue("\"\"", 100, IsNull: true)
                : new ScalarValue(FormatLiteral(raw), 100);
        }
        if (kind == "fieldReference") return CompileFieldRef(q, ast, currentSheet);
        if (kind == "projectColumnReference") return CompileProjectColumnRef(q, ast, currentSheet);
        if (kind == "metricReference") return CompileMetricRef(q, ast, currentSheet);
        if (kind == "summaryReference") return CompileSummaryRef(q, ast, currentSheet);
        if (kind == "binary") return CompileBinary(q, ast, currentSheet, preferSubtotal, depth);
        if (kind == "function") return CompileFunction(q, ast, currentSheet, preferSubtotal, depth);
        return null;
    }

    private CompiledValue? CompileFieldRef(CalculationQuery q, JsonElement ast, string currentSheet)
    {
        var fieldId = Text(ast, "fieldId") ?? "";
        var scope = Text(ast, "projectScope");
        if (scope is "all" or "filtered")
        {
            var items = new List<(string Key, ScalarValue Value)>();
            var hasMonths = false;
            foreach (var project in ScopedProjects(q.Year, scope))
            {
                var sub = CompileFieldRefOne(q with { ProjectId = project.Id }, ast, fieldId, currentSheet);
                if (sub == null) return null;
                if (sub is ScalarValue sv)
                {
                    if (!sv.IsNull) items.Add(($"p:{project.Id}", sv));
                }
                else if (sub is SeriesValue ser)
                {
                    hasMonths = true;
                    foreach (var (k, v) in ser.Items)
                        if (!v.IsNull) items.Add(($"p:{project.Id}|{k}", v));
                }
            }
            return new SeriesValue(hasMonths ? "projectMonth" : "project", items);
        }
        return CompileFieldRefOne(q, ast, fieldId, currentSheet);
    }

    private CompiledValue? CompileFieldRefOne(CalculationQuery q, JsonElement ast, string fieldId, string currentSheet)
    {
        var field = FindField(q.ProjectId, fieldId);
        if (field == null) return null;

        if (field.Scope == "project")
        {
            var key = ExcelCellRegistry.ProjectFieldKey(q.ProjectId, field.Id);
            if (!registry.TryGet(key, out var cell)) return null;
            return new ScalarValue(cell.FormatFor(currentSheet), 100, PureCell: cell);
        }

        var months = ResolveFieldMonths(ast, q.Month, out var isMulti);
        if (months == null || months.Length == 0) return null;

        if (months.Any(m => m is < 1 or > 12))
        {
            return field.SemanticType == "Number"
                ? new ScalarValue("0", 100)
                : new ScalarValue("\"\"", 100, IsNull: true);
        }

        var colId = Text(ast, "columnId") ?? q.ColumnId;
        var project = allYearProjects.Find(p => p.Id == q.ProjectId);

        ScalarValue? ResolveMonth(int month)
        {
            if (field.Scope == "calendar")
            {
                var cKey = ExcelCellRegistry.CalendarKey(field.Id, month);
                return registry.TryGet(cKey, out var cRef)
                    ? new ScalarValue(cRef.FormatFor(currentSheet), 100, PureCell: cRef)
                    : new ScalarValue("0", 100);
            }
            if (project == null || !IsMonthlyColumnAllowed(project, field.Id, colId))
                return new ScalarValue("\"\"", 100, IsNull: true);
            var mKey = ExcelCellRegistry.MonthlyFieldKey(q.ProjectId, field.Id, month, colId);
            return registry.TryGet(mKey, out var mRef)
                ? new ScalarValue(mRef.FormatFor(currentSheet), 100, PureCell: mRef)
                : null;
        }

        if (!isMulti && months.Length == 1)
            return ResolveMonth(months[0]);

        var list = new List<(string Key, ScalarValue Value)>();
        foreach (var m in months)
        {
            var sv = ResolveMonth(m);
            if (sv == null) return null;
            list.Add(($"m:{m}", sv));
        }
        return new SeriesValue("month", list);
    }

    private FieldDefinition? MappedProjectField(Project project, string projectColumnId)
    {
        var template = config.ProjectFieldTemplates.Find(t => t.Id == project.TemplateId);
        foreach (var field in config.FieldDefinitions)
        {
            if (field.DeletedAt != null || field.Scope != "project") continue;
            if (field.OwnerType == "project" && field.OwnerId != project.Id) continue;
            var cfg = config.ProjectFieldConfigs.Find(x => x.ProjectId == project.Id && x.FieldId == field.Id);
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

    private CompiledValue? CompileProjectColumnRef(CalculationQuery q, JsonElement ast, string currentSheet)
    {
        var colId = Text(ast, "projectColumnId") ?? "";
        var scope = Text(ast, "projectScope");
        ScalarValue? ForProject(Project project)
        {
            var mapped = MappedProjectField(project, colId);
            if (mapped == null) return new ScalarValue("\"\"", 100, IsNull: true);
            var key = ExcelCellRegistry.ProjectFieldKey(project.Id, mapped.Id);
            return registry.TryGet(key, out var cell)
                ? new ScalarValue(cell.FormatFor(currentSheet), 100, PureCell: cell)
                : null;
        }
        if (scope is "all" or "filtered")
        {
            var items = new List<(string Key, ScalarValue Value)>();
            foreach (var p in ScopedProjects(q.Year, scope))
            {
                var sv = ForProject(p);
                if (sv == null) return null;
                if (!sv.IsNull) items.Add(($"p:{p.Id}", sv));
            }
            return new SeriesValue("project", items);
        }
        var current = allYearProjects.Find(p => p.Id == q.ProjectId);
        return current == null ? new ScalarValue("\"\"", 100, IsNull: true) : ForProject(current);
    }

    private CompiledValue? CompileMetricRef(CalculationQuery q, JsonElement ast, string currentSheet)
    {
        var metricId = Text(ast, "metricId") ?? "";
        var colId = Text(ast, "columnId");
        if (string.IsNullOrEmpty(colId)) colId = q.ColumnId;
        var scope = Text(ast, "projectScope");
        var across = scope is "all" or "filtered";

        if (q.Kind == "summaryIntersection")
        {
            ScalarValue? ForOne(string projectId)
            {
                var key = ExcelCellRegistry.SummaryColumnKey(projectId, q.SummaryColumnId ?? "", metricId, colId);
                return registry.TryGet(key, out var cell)
                    ? new ScalarValue(cell.FormatFor(currentSheet), 100, PureCell: cell)
                    : new ScalarValue("\"\"", 100, IsNull: true);
            }
            if (!across) return ForOne(q.ProjectId);
            var list = new List<(string Key, ScalarValue Value)>();
            foreach (var p in ScopedProjects(q.Year, scope!))
            {
                var sv = ForOne(p.Id);
                if (sv != null && !sv.IsNull) list.Add(($"p:{p.Id}", sv));
            }
            return new SeriesValue("project", list);
        }

        CompiledValue? ForProject(Project project)
        {
            var mapped = summaryMappings.ForProject(project.Id, project.TemplateId)
                .Where(m => m.MetricId == metricId).Take(2).ToArray();
            if (mapped.Length == 0) return new ScalarValue("\"\"", 100, IsNull: true);
            if (mapped.Length > 1) return null;
            return CompileFieldRefOne(q with { ProjectId = project.Id, ColumnId = colId }, ast, mapped[0].Field.Id, currentSheet);
        }

        if (!across)
        {
            var project = allYearProjects.Find(p => p.Id == q.ProjectId);
            return project == null ? null : ForProject(project);
        }

        var items = new List<(string Key, ScalarValue Value)>();
        var hasMonths = false;
        foreach (var project in ScopedProjects(q.Year, scope!))
        {
            var res = ForProject(project);
            if (res == null) return null;
            if (res is ScalarValue sv)
            {
                if (!sv.IsNull) items.Add(($"p:{project.Id}", sv));
            }
            else if (res is SeriesValue ser)
            {
                hasMonths = true;
                foreach (var (k, v) in ser.Items)
                    if (!v.IsNull) items.Add(($"p:{project.Id}|{k}", v));
            }
        }
        return new SeriesValue(hasMonths ? "projectMonth" : "project", items);
    }

    private CompiledValue? CompileSummaryRef(CalculationQuery q, JsonElement ast, string currentSheet)
    {
        var summaryKind = Text(ast, "summaryKind");
        var summaryId = Text(ast, "summaryId") ?? "";
        var metricId = Text(ast, "metricId") ?? "";
        var colId = Text(ast, "columnId");
        if (string.IsNullOrEmpty(colId)) colId = q.ColumnId;
        var scope = Text(ast, "projectScope");
        var across = scope is "all" or "filtered";

        if (summaryKind == "column")
        {
            ScalarValue ForOne(string projectId)
            {
                var key = ExcelCellRegistry.SummaryColumnKey(projectId, summaryId, metricId, colId);
                return registry.TryGet(key, out var cell)
                    ? new ScalarValue(cell.FormatFor(currentSheet), 100, PureCell: cell)
                    : new ScalarValue("\"\"", 100, IsNull: true);
            }
            if (!across) return ForOne(q.ProjectId);
            var list = new List<(string Key, ScalarValue Value)>();
            foreach (var p in ScopedProjects(q.Year, scope!))
            {
                var sv = ForOne(p.Id);
                if (!sv.IsNull) list.Add(($"p:{p.Id}", sv));
            }
            return new SeriesValue("project", list);
        }

        if (q.Kind == "summaryIntersection" && !ast.TryGetProperty("period", out _))
        {
            var iKey = ExcelCellRegistry.SummaryIntersectionKey(summaryId, q.SummaryColumnId ?? "", metricId, colId);
            return registry.TryGet(iKey, out var iCell)
                ? new ScalarValue(iCell.FormatFor(currentSheet), 100, PureCell: iCell)
                : null;
        }

        var contextMonth = q.Kind == "summaryIntersection"
            ? (config.SummaryColumns.Find(x => x.Id == q.SummaryColumnId)?.Months.DefaultIfEmpty(12).Max() ?? 12)
            : q.Month;
        var months = ResolveSummaryMonths(ast, contextMonth, out var isMulti);
        if (months == null || months.Length == 0) return null;

        var metric = config.MonthlySummaryMetrics.Find(m => m.Id == metricId);
        var defaultOutOfBounds = metric?.SemanticType == "Number"
            ? new ScalarValue("0", 100)
            : new ScalarValue("\"\"", 100, IsNull: true);

        ScalarValue? ResolveRowMonth(int m)
        {
            if (m is < 1 or > 12) return defaultOutOfBounds;
            var rKey = ExcelCellRegistry.SummaryRowKey(summaryId, metricId, m, colId);
            return registry.TryGet(rKey, out var rCell)
                ? new ScalarValue(rCell.FormatFor(currentSheet), 100, PureCell: rCell)
                : null;
        }

        if (!isMulti && months.Length == 1)
            return ResolveRowMonth(months[0]);

        var series = new List<(string Key, ScalarValue Value)>();
        foreach (var m in months)
        {
            var sv = ResolveRowMonth(m);
            if (sv == null) return null;
            series.Add(($"m:{m}", sv));
        }
        return new SeriesValue("month", series);
    }

    private CompiledValue? CompileBinary(
        CalculationQuery q,
        JsonElement ast,
        string currentSheet,
        bool preferSubtotal,
        int depth)
    {
        var op = Text(ast, "operator") ?? "";
        var left = CompileNode(q, ast.GetProperty("left"), currentSheet, preferSubtotal, depth + 1);
        var right = CompileNode(q, ast.GetProperty("right"), currentSheet, preferSubtotal, depth + 1);
        if (left == null || right == null) return null;
        return MapValues([left, right], items => CombineBinary(op, items[0], items[1]));
    }

    private static ScalarValue CombineBinary(string op, ScalarValue left, ScalarValue right)
    {
        if (op == "AND") return new ScalarValue($"AND({left.Expr},{right.Expr})", 100);
        if (op == "OR") return new ScalarValue($"OR({left.Expr},{right.Expr})", 100);

        var excelOp = op == "!=" ? "<>" : op;
        var prec = BinaryPrecedence(excelOp);
        var isArithmetic = excelOp is "+" or "-" or "*" or "/" or "^";
        if (excelOp == "/")
        {
            if (right.IsNull) return new ScalarValue("\"\"", 100, IsNull: true);
            var numExpr = left.IsNull ? "0" : Wrap(left, prec, isRightOperand: false, excelOp);
            var denExpr = Wrap(right, prec, isRightOperand: true, excelOp);
            if (right.PureCell != null)
                return new ScalarValue($"IF({right.Expr}=\"\",\"\",{numExpr}/{denExpr})", 100);
            return new ScalarValue($"{numExpr}/{denExpr}", prec);
        }
        var lExpr = left.IsNull && isArithmetic ? "0" : Wrap(left, prec, isRightOperand: false, excelOp);
        var rExpr = right.IsNull && isArithmetic ? "0" : Wrap(right, prec, isRightOperand: true, excelOp);
        return new ScalarValue($"{lExpr}{excelOp}{rExpr}", prec);
    }

    private static int BinaryPrecedence(string op) => op switch
    {
        "^" => 50,
        "*" or "/" => 40,
        "+" or "-" => 30,
        "=" or "<>" or "<" or "<=" or ">" or ">=" => 20,
        _ => 10
    };

    private static string Wrap(ScalarValue val, int parentPrec, bool isRightOperand, string op)
    {
        if (val.Precedence > parentPrec) return val.Expr;
        if (val.Precedence == parentPrec && !isRightOperand && op is "+" or "*") return val.Expr;
        return $"({val.Expr})";
    }

    private CompiledValue? CompileFunction(
        CalculationQuery q,
        JsonElement ast,
        string currentSheet,
        bool preferSubtotal,
        int depth)
    {
        var name = (Text(ast, "name") ?? "").ToUpperInvariant();
        if (name == "AVG") name = "AVERAGE";

        var rawArgs = ast.GetProperty("args").EnumerateArray().ToList();
        if (rawArgs.Count == 0) return null;

        var compiledArgs = new List<CompiledValue>();
        foreach (var raw in rawArgs)
        {
            var c = CompileNode(q, raw, currentSheet, preferSubtotal, depth + 1);
            if (c == null) return null;
            compiledArgs.Add(c);
        }

        if (name is "SUM" or "AVERAGE" or "MIN" or "MAX" or "COUNT")
        {
            var flat = Flatten(compiledArgs);
            if (flat.Count == 0)
            {
                return name is "SUM" or "COUNT"
                    ? new ScalarValue("0", 100)
                    : new ScalarValue("\"\"", 100, IsNull: true);
            }

            // Dùng SUBTOTAL khi tổng hợp theo dự án trên Sheet chính để tương thích AutoFilter giống file mẫu!
            var allPureMainCells = preferSubtotal
                && compiledArgs.All(a => a is SeriesValue { Axis: "project" })
                && flat.All(item => item.PureCell != null &&
                    string.Equals(item.PureCell.SheetName, mainSheetName, StringComparison.Ordinal));

            if (allPureMainCells)
            {
                var subtotalExpr = BuildSubtotalExpression(name, flat);
                if (subtotalExpr != null) return new ScalarValue(subtotalExpr, 100);
            }

            return new ScalarValue(BuildAggregateExpression(name, flat), 100);
        }

        if (name == "SUMPRODUCT")
        {
            var zipped = MapValues(compiledArgs, items =>
            {
                var prod = string.Join("*", items.Select(i => i.IsNull ? "0" : Wrap(i, 40, false, "*")));
                return new ScalarValue(prod, 40);
            });
            if (zipped == null) return null;
            var terms = Flatten([zipped]);
            if (terms.Count == 0) return new ScalarValue("0", 100);
            return new ScalarValue(BuildAggregateExpression("SUM", terms), 100);
        }

        if (name == "LAST")
        {
            var first = compiledArgs[0];
            if (first is ScalarValue sv) return sv;
            if (first is not SeriesValue ser || ser.Axis != "month") return null;
            var ordered = ser.Items
                .OrderBy(item => int.TryParse(item.Key.AsSpan(2), out var m) ? m : 0)
                .Select(item => item.Value)
                .Where(v => !v.IsNull)
                .ToList();
            if (ordered.Count == 0) return new ScalarValue("\"\"", 100, IsNull: true);
            var expr = "\"\"";
            for (var i = 0; i < ordered.Count; i++)
            {
                var itemExpr = ordered[i].Expr;
                expr = $"IF({itemExpr}<>\"\",{itemExpr},{expr})";
            }
            return new ScalarValue(expr, 100);
        }

        if (name == "CUMSUM")
        {
            if (compiledArgs[0] is not SeriesValue ser || ser.Axis != "month") return null;
            var ordered = ser.Items
                .OrderBy(item => int.TryParse(item.Key.AsSpan(2), out var m) ? m : 0)
                .ToList();
            var running = new List<ScalarValue>();
            var output = new List<(string Key, ScalarValue Value)>();
            foreach (var (key, val) in ordered)
            {
                if (!val.IsNull) running.Add(val);
                var sumExpr = running.Count == 0
                    ? "0"
                    : running.Count == 1 ? running[0].Expr : BuildAggregateExpression("SUM", running);
                output.Add((key, new ScalarValue(sumExpr, 100)));
            }
            return new SeriesValue("month", output);
        }

        if (name == "IFBLANK")
        {
            return MapValues(compiledArgs, items =>
            {
                if (items.Count < 2) return new ScalarValue("\"\"", 100, IsNull: true);
                if (items[0].IsNull) return items[1];
                return new ScalarValue($"IF({items[0].Expr}=\"\",{items[1].Expr},{items[0].Expr})", 100);
            });
        }

        if (name == "IF")
        {
            return MapValues(compiledArgs, items =>
            {
                var argList = items.Select(i => i.Expr).ToList();
                if (argList.Count == 2) argList.Add("\"\"");
                return new ScalarValue($"IF({string.Join(",", argList)})", 100);
            });
        }

        if (name is "ROUND" or "ROUNDUP" or "ROUNDDOWN")
        {
            return MapValues(compiledArgs, items =>
            {
                var argList = items.Select(i => i.Expr).ToList();
                if (argList.Count == 1) argList.Add("0");
                return new ScalarValue($"{name}({string.Join(",", argList)})", 100);
            });
        }

        if (name is "IFERROR" or "AND" or "OR" or "NOT" or "ISBLANK" or "ISNUMBER" or "ISTEXT" or "ABS")
        {
            return MapValues(compiledArgs, items =>
                new ScalarValue($"{name}({string.Join(",", items.Select(i => i.Expr))})", 100));
        }

        return null;
    }

    private static string? BuildSubtotalExpression(string aggregateName, List<ScalarValue> items)
    {
        var funcNum = aggregateName switch
        {
            "SUM" => 9,
            "AVERAGE" => 1,
            "COUNT" => 2,
            "MAX" => 4,
            "MIN" => 5,
            _ => 0
        };
        if (funcNum == 0) return null;

        if (aggregateName == "SUM")
        {
            if (items.Count <= MaxSubtotalArgs)
                return $"SUBTOTAL(9,{string.Join(",", items.Select(i => i.Expr))})";
            var chunks = items.Chunk(MaxSubtotalArgs)
                .Select(batch => $"SUBTOTAL(9,{string.Join(",", batch.Select(i => i.Expr))})");
            return string.Join("+", chunks);
        }

        if (items.Count > MaxSubtotalArgs) return null;
        var args = string.Join(",", items.Select(i => i.Expr));
        return aggregateName == "AVERAGE"
            ? $"IFERROR(SUBTOTAL(1,{args}),\"\")"
            : $"SUBTOTAL({funcNum},{args})";
    }

    private static string BuildAggregateExpression(string aggregateName, List<ScalarValue> items)
    {
        if (items.Count <= MaxSubtotalArgs)
        {
            var expr = $"{aggregateName}({string.Join(",", items.Select(i => i.Expr))})";
            return aggregateName == "AVERAGE" ? $"IFERROR({expr},\"\")" : expr;
        }

        if (aggregateName == "SUM")
        {
            var chunks = items.Chunk(MaxSubtotalArgs)
                .Select(batch => $"SUM({string.Join(",", batch.Select(i => i.Expr))})");
            return string.Join("+", chunks);
        }
        if (aggregateName is "MIN" or "MAX")
        {
            var chunks = items.Chunk(MaxSubtotalArgs)
                .Select(batch => $"{aggregateName}({string.Join(",", batch.Select(i => i.Expr))})");
            return $"{aggregateName}({string.Join(",", chunks)})";
        }
        if (aggregateName == "COUNT")
        {
            var chunks = items.Chunk(MaxSubtotalArgs)
                .Select(batch => $"COUNT({string.Join(",", batch.Select(i => i.Expr))})");
            return string.Join("+", chunks);
        }
        // AVERAGE trên > 200 ô không liền kề: SUM / COUNT an toàn
        var sumExpr = BuildAggregateExpression("SUM", items);
        var countExpr = BuildAggregateExpression("COUNT", items);
        return $"IFERROR(({sumExpr})/({countExpr}),\"\")";
    }

    private static List<ScalarValue> Flatten(List<CompiledValue> values)
    {
        var result = new List<ScalarValue>();
        foreach (var v in values)
        {
            if (v is ScalarValue sv)
            {
                if (!sv.IsNull) result.Add(sv);
            }
            else if (v is SeriesValue ser)
            {
                foreach (var (_, item) in ser.Items)
                    if (!item.IsNull) result.Add(item);
            }
        }
        return result;
    }

    private static CompiledValue? MapValues(List<CompiledValue> inputs, Func<List<ScalarValue>, ScalarValue> combine)
    {
        var axes = inputs.OfType<SeriesValue>().Select(s => s.Axis).Distinct().ToList();
        if (axes.Count > 1) return null;
        if (axes.Count == 0) return combine(inputs.Cast<ScalarValue>().ToList());

        var axis = axes[0];
        var keys = inputs.OfType<SeriesValue>().SelectMany(s => s.Items.Select(i => i.Key)).Distinct().ToList();
        var dicts = inputs.Select(inp =>
            inp is SeriesValue ser ? ser.Items.ToDictionary(x => x.Key, x => x.Value) : null).ToList();

        var mapped = new List<(string Key, ScalarValue Value)>();
        foreach (var key in keys)
        {
            var args = new List<ScalarValue>();
            for (var i = 0; i < inputs.Count; i++)
            {
                if (inputs[i] is ScalarValue sv) args.Add(sv);
                else args.Add(dicts[i]!.TryGetValue(key, out var item) ? item : new ScalarValue("\"\"", 100, IsNull: true));
            }
            mapped.Add((key, combine(args)));
        }
        return new SeriesValue(axis, mapped);
    }

    private IEnumerable<Project> ScopedProjects(int year, string scope) =>
        scope == "filtered"
            ? exportedProjects.Where(p => p.Year == year)
            : allYearProjects.Where(p => p.Year == year);

    private FieldDefinition? FindField(string projectId, string fieldId) =>
        config.FieldDefinitions.Find(f =>
            f.Id == fieldId && f.DeletedAt == null && (f.OwnerType != "project" || f.OwnerId == projectId));

    private bool IsMonthlyColumnAllowed(Project project, string fieldId, string columnId)
    {
        var template = config.ProjectFieldTemplates.Find(t => t.Id == project.TemplateId);
        var ids = config.ProjectMonthlyFieldConfigs.Find(x => x.ProjectId == project.Id && x.FieldId == fieldId)?.AllowedColumnIds
            ?? template?.Fields.Find(x => x.FieldId == fieldId)?.AllowedColumnIds;
        return ids == null || ids.Contains(columnId);
    }

    private static int[]? ResolveFieldMonths(JsonElement reference, int currentMonth, out bool isMulti)
    {
        var period = reference.TryGetProperty("period", out var p) ? p : default;
        var kind = Text(period, "kind") ?? "current";
        isMulti = kind is "range" or "selected" or "even" or "odd" or "ytd";
        int Get(string key, int fallback = 0) =>
            period.ValueKind == JsonValueKind.Object && period.TryGetProperty(key, out var v) ? v.GetInt32() : fallback;
        if (kind == "range" && (Get("to") - (long)Get("from") is > 12 or < 0)) return null;
        var months = kind switch
        {
            "previous" => [currentMonth - 1],
            "next" => [currentMonth + 1],
            "offset" => [currentMonth + Get("amount")],
            "specific" => [Get("month")],
            "range" => Enumerable.Range(Get("from"), Math.Max(0, Get("to") - Get("from") + 1)).ToArray(),
            "selected" => period.GetProperty("months").EnumerateArray().Select(x => x.GetInt32()).ToArray(),
            "even" => [2, 4, 6, 8, 10, 12],
            "odd" => [1, 3, 5, 7, 9, 11],
            "ytd" => Enumerable.Range(1, currentMonth).ToArray(),
            _ => new[] { currentMonth }
        };
        return months.Length is > 0 and <= 12 ? months : null;
    }

    private static int[]? ResolveSummaryMonths(JsonElement reference, int currentMonth, out bool isMulti)
    {
        var raw = ResolveFieldMonths(reference, currentMonth, out isMulti);
        return raw?.Distinct().Order().ToArray();
    }

    private static string FormatLiteral(object? raw) => raw switch
    {
        null => "\"\"",
        bool b => b ? "TRUE" : "FALSE",
        double d when double.IsFinite(d) => d.ToString("G15", CultureInfo.InvariantCulture),
        string s => $"\"{s.Replace("\"", "\"\"")}\"",
        _ => $"\"{raw.ToString()!.Replace("\"", "\"\"")}\""
    };

    private static string? Text(JsonElement value, string key) =>
        value.ValueKind == JsonValueKind.Object &&
        value.TryGetProperty(key, out var prop) &&
        prop.ValueKind == JsonValueKind.String
            ? prop.GetString()
            : null;
}
