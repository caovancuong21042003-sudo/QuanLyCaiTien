using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using backend.Calculations;
using backend.Models;

namespace backend.Data;

/// <summary>Chuẩn bị mẫu và chuyển nguồn trên bản sao; không thay đổi snapshot đầu vào.</summary>
public static class ProjectTemplateConversion
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static T Copy<T>(T value) => JsonSerializer.Deserialize<T>(JsonSerializer.Serialize(value, Json), Json)!;
    private static string NewId(string prefix) => prefix + "-" + Guid.NewGuid().ToString("N");

    public static ProjectTemplateConversionResult Prepare(ConfigurationDocument original, ProjectDataDocument originalData,
        List<Project> projects, Project source, string label, string description)
    {
        if (string.IsNullOrWhiteSpace(label) || label.Length > 1000 || description.Length > 4000)
            throw new ConfigurationValidationException("Tên hoặc mô tả mẫu không hợp lệ.");
        var config = Copy(original);
        var data = Copy(originalData);
        var project = Copy(source);
        var oldTemplate = original.ProjectFieldTemplates.Find(t => t.Id == source.TemplateId);
        var all = original.FieldDefinitions.Where(f => f.DeletedAt == null && f.Scope != "calendar" &&
            (f.OwnerType == "library" || f.OwnerType == "project" && f.OwnerId == source.Id)).ToDictionary(f => f.Id);
        var columnIds = original.MonthlyColumns.OrderBy(c => c.SortOrder).Select(c => c.Id).ToList();
        ProjectFieldConfig? InfoConfig(string id) => original.ProjectFieldConfigs.Find(x => x.ProjectId == source.Id && x.FieldId == id);
        ProjectMonthlyFieldConfig? MonthConfig(string id) => original.ProjectMonthlyFieldConfigs.Find(x => x.ProjectId == source.Id && x.FieldId == id);
        List<string> Allowed(string id) => MonthConfig(id)?.AllowedColumnIds ?? oldTemplate?.Fields.Find(x => x.FieldId == id)?.AllowedColumnIds ?? columnIds;
        bool Visible(FieldDefinition f)
        {
            if (f.Scope == "project")
            {
                var item = oldTemplate?.ProjectFields.Find(x => x.FieldId == f.Id);
                return (f.OwnerType == "project" || item != null || InfoConfig(f.Id)?.Visible == true) && (InfoConfig(f.Id)?.Visible ?? item?.Visible ?? true);
            }
            var monthly = oldTemplate?.Fields.Find(x => x.FieldId == f.Id);
            return (f.OwnerType == "project" || monthly != null || MonthConfig(f.Id)?.Visible == true) && (MonthConfig(f.Id)?.Visible ?? monthly?.Visible ?? true) && Allowed(f.Id).Count > 0;
        }
        var visible = all.Values.Where(Visible).Select(f => f.Id).ToHashSet();
        var baseData = Copy(originalData);
        baseData.FormulaOverrides.Clear();
        var baseEngine = new FieldFormulaEngine(original, baseData, projects);
        var annualRules = originalData.FormulaOverrides
            .Where(rule => rule.ProjectId == source.Id && rule.Year == source.Year &&
                Enumerable.Range(1, 12).All(rule.Months.Contains))
            .ToDictionary(rule => (rule.FieldId, rule.ColumnId));
        var promotedRuleIds = new HashSet<string>();
        var formulas = new Dictionary<string, List<(string? Column, JsonElement Formula)>>();
        List<(string? Column, JsonElement Formula)> Formulas(FieldDefinition f)
        {
            if (formulas.TryGetValue(f.Id, out var found)) return found;
            var result = new List<(string?, JsonElement)>();
            foreach (var col in f.Scope == "project" ? columnIds.Take(1) : Allowed(f.Id))
            {
                if (f.Scope == "monthly" && annualRules.TryGetValue((f.Id, col), out var annualRule))
                {
                    result.Add((col, annualRule.Formula));
                    promotedRuleIds.Add(annualRule.Id);
                    continue;
                }
                var formula = baseEngine.EffectiveFormula(new(source.Id, f.Id, source.Year, 1, col));
                if (formula is { ValueKind: JsonValueKind.Object } value) result.Add((f.Scope == "project" ? null : col, value));
            }
            formulas[f.Id] = result;
            return result;
        }
        var selected = new HashSet<string>(visible);
        void Visit(string id)
        {
            var f = all[id];
            var references = Formulas(f).Select(x => x.Formula).Concat(originalData.FormulaOverrides
                .Where(x => x.FieldId == id && x.Year == source.Year && (x.ProjectId == null || x.ProjectId == source.Id)).Select(x => x.Formula));
            foreach (var formula in references)
                foreach (var dependency in FieldReferences(formula.GetProperty("ast")))
                {
                    if (original.FieldDefinitions.Any(x => x.Id == dependency && x.Scope == "calendar" && x.DeletedAt == null)) continue;
                    if (!all.ContainsKey(dependency)) throw new ConfigurationValidationException("Công thức tham chiếu trường đã xóa hoặc thuộc dự án khác.");
                    if (selected.Add(dependency)) Visit(dependency);
                }
        }
        foreach (var id in visible) Visit(id);
        var map = selected.ToDictionary(id => id, id => all[id].OwnerType == "library" ? id : NewId("field"));
        var template = new FieldTemplate { Id = NewId("template"), Label = label.Trim(), Description = description.Trim() };
        var sourceLayout = original.ProjectMonthlyLayouts.Find(x => x.ProjectId == source.Id) ?? oldTemplate?.MonthlyLayout;
        template.MonthlyLayout.Rows = sourceLayout == null ? [] : Copy(sourceLayout.Rows);
        if (selected.Any(id => all[id].Scope == "monthly") && template.MonthlyLayout.Rows.Count == 0)
            template.MonthlyLayout.Rows.Add(new() { Id = NewId("row"), SortOrder = 10 });
        foreach (var id in selected)
        {
            var f = all[id]; var targetId = map[id];
            if (id != targetId)
            {
                var target = Copy(f);
                target.Id = targetId; target.Code = targetId; target.OwnerType = "library"; target.OwnerId = null;
                target.Formula = null; target.ColumnFormulas = null;
                config.FieldDefinitions.Add(target);
                // Giữ bản gốc và giá trị cũ để lưu vết; không còn hiển thị như field hoạt động.
                config.FieldDefinitions.Single(x => x.Id == id).DeletedAt = DateTimeOffset.UtcNow;
            }
            var fieldFormulas = Formulas(f);
            foreach (var (column, formula) in fieldFormulas)
            {
                var copied = JsonNode.Parse(RemapFormula(formula, map, NewId("formula")).GetRawText())!.AsObject();
                if (column == null) copied.Remove("columnId"); else copied["columnId"] = column;
                template.Formulas.Add(new() { FieldId = targetId, ColumnId = column, Formula = JsonSerializer.SerializeToElement(copied, Json) });
            }
            foreach (var column in f.Scope == "project" ? new string?[] { null } : Allowed(id).Cast<string?>())
                if (fieldFormulas.All(x => x.Column != column)) template.DisabledFormulaKeys.Add($"{targetId}|{column ?? ""}");
            if (f.Scope == "project")
            {
                var custom = InfoConfig(id); var item = oldTemplate?.ProjectFields.Find(x => x.FieldId == id);
                template.ProjectFields.Add(new() { FieldId = targetId, Visible = visible.Contains(id),
                    SortOrder = custom?.SortOrder ?? item?.SortOrder ?? f.SortOrder,
                    DisplayLabel = First(custom?.DisplayLabel, item?.DisplayLabel, f.Label),
                    DisplaySuffix = First(ProjectValueSuffix(originalData, source.Id, f), custom?.DisplaySuffix, item?.DisplaySuffix, f.Suffix),
                    SummaryProjectColumnId = custom?.HasSummaryOverride == true ? custom.SummaryProjectColumnId : item?.SummaryProjectColumnId });
            }
            else
            {
                var custom = MonthConfig(id); var item = oldTemplate?.Fields.Find(x => x.FieldId == id);
                template.Fields.Add(new() { FieldId = targetId, Visible = visible.Contains(id), AllowedColumnIds = [.. Allowed(id)],
                    DisplayLabel = First(custom?.DisplayLabel, item?.DisplayLabel, f.Label), DisplaySuffix = First(custom?.DisplaySuffix, item?.DisplaySuffix, f.Suffix),
                    SummaryMetricId = custom?.HasSummaryOverride == true ? custom.SummaryMetricId : item?.SummaryMetricId });
                var placement = sourceLayout?.Placements.Find(x => x.FieldId == id);
                template.MonthlyLayout.Placements.Add(new() { FieldId = targetId,
                    RowId = placement?.RowId ?? template.MonthlyLayout.Rows.OrderBy(x => Math.Abs(x.SortOrder - f.RowIndex * 10)).First().Id,
                    SortOrder = placement?.SortOrder ?? f.SortOrder });
            }
        }
        config.ProjectFieldTemplates.Add(template);
        config.ProjectMonthlyLayouts.RemoveAll(x => x.ProjectId == source.Id);
        config.ProjectFieldConfigs.RemoveAll(x => x.ProjectId == source.Id && selected.Contains(x.FieldId));
        config.ProjectMonthlyFieldConfigs.RemoveAll(x => x.ProjectId == source.Id && selected.Contains(x.FieldId));
        foreach (var value in originalData.FieldValues.Where(x => x.ProjectId == source.Id && map.TryGetValue(x.FieldId, out var target) && target != x.FieldId))
            data.FieldValues.Add(new() { ProjectId = source.Id, FieldId = map[value.FieldId], Value = value.Value });
        foreach (var value in originalData.MonthlyValues.Where(x => x.ProjectId == source.Id && map.TryGetValue(x.FieldId, out var target) && target != x.FieldId))
            data.MonthlyValues.Add(new() { ProjectId = source.Id, FieldId = map[value.FieldId], Year = value.Year, Month = value.Month, ColumnId = value.ColumnId, Value = value.Value });
        // Ghi đè thông tin đã trở thành công thức mẫu; bản gốc của field riêng đã lưu vết được giữ.
        data.ProjectFormulaOverrides.RemoveAll(x => x.ProjectId == source.Id && map.TryGetValue(x.FieldId, out var target) && target == x.FieldId);
        foreach (var item in data.ProjectFormulaOverrides.Where(x => x.ProjectId == source.Id && !map.ContainsKey(x.FieldId)))
            item.Formula = RemapFormula(item.Formula, map);
        foreach (var field in config.FieldDefinitions.Where(x => x.OwnerId == source.Id && x.DeletedAt == null && !map.ContainsKey(x.Id)))
        {
            if (field.Formula is { ValueKind: JsonValueKind.Object } formula) field.Formula = RemapFormula(formula, map);
            if (field.ColumnFormulas is { ValueKind: JsonValueKind.Array } list)
                field.ColumnFormulas = JsonSerializer.SerializeToElement(list.EnumerateArray().Select(f => RemapFormula(f, map)), Json);
        }
        foreach (var item in data.FormulaOverrides.Where(x => x.ProjectId == source.Id).ToList())
        {
            var target = map.GetValueOrDefault(item.FieldId, item.FieldId);
            var months = item.Months;
            if (promotedRuleIds.Contains(item.Id))
            {
                // Công thức chung theo năm ưu tiên hơn mẫu. Giữ ghi đè tại các tháng đó
                // để khi chuyển mẫu, dự án nguồn vẫn giữ đúng kết quả đã tính trước đó.
                var globalMonths = originalData.FormulaOverrides
                    .Where(rule => rule.ProjectId == null && rule.FieldId == target &&
                        rule.Year == item.Year && rule.ColumnId == item.ColumnId)
                    .SelectMany(rule => rule.Months).ToHashSet();
                months = item.Months.Where(globalMonths.Contains).ToList();
                if (months.Count == 0)
                {
                    if (target == item.FieldId) data.FormulaOverrides.Remove(item);
                    continue;
                }
            }
            var formula = RemapFormula(item.Formula, map);
            if (target == item.FieldId)
            {
                item.Formula = formula;
                item.Months = months;
            }
            else data.FormulaOverrides.Add(new() { Id = NewId("override"), ProjectId = source.Id, FieldId = target, Year = item.Year, ColumnId = item.ColumnId, Months = [.. months], Formula = formula });
        }
        foreach (var chart in config.ChartDefinitions)
            foreach (var series in chart.Series)
                if (series.FieldId != null) series.FieldId = map.GetValueOrDefault(series.FieldId, series.FieldId);
        project.TemplateId = template.Id;
        project.UpdatedAt = DateTimeOffset.UtcNow;
        VerifyResults(original, originalData, config, data, projects, project, map);
        return new(project, config, data, map);
    }

    private static string? First(params string?[] values) => values.FirstOrDefault(x => !string.IsNullOrWhiteSpace(x))?.Trim();
    private static string? ProjectValueSuffix(ProjectDataDocument data, string projectId, FieldDefinition field)
    {
        if (field.SemanticType != "Number") return null;
        var value = data.FieldValues.Find(item => item.ProjectId == projectId && item.FieldId == field.Id)?.Value;
        return value is { ValueKind: JsonValueKind.Object } stored &&
            stored.TryGetProperty("numericValue", out _) && stored.TryGetProperty("rightNote", out var note) &&
            note.ValueKind == JsonValueKind.String ? note.GetString() : null;
    }

    private static IEnumerable<string> FieldReferences(JsonElement node)
    {
        if (node.ValueKind != JsonValueKind.Object) yield break;
        if (node.TryGetProperty("kind", out var kind) && kind.GetString() == "fieldReference") yield return node.GetProperty("fieldId").GetString()!;
        foreach (var property in node.EnumerateObject())
        {
            if (property.Value.ValueKind == JsonValueKind.Object)
                foreach (var id in FieldReferences(property.Value)) yield return id;
            else if (property.Value.ValueKind == JsonValueKind.Array)
                foreach (var child in property.Value.EnumerateArray()) foreach (var id in FieldReferences(child)) yield return id;
        }
    }
    private static JsonElement RemapFormula(JsonElement formula, Dictionary<string, string> map, string? newId = null)
    {
        var node = JsonNode.Parse(formula.GetRawText())!;
        void Visit(JsonNode? current)
        {
            if (current is JsonObject obj)
            {
                if (obj["kind"]?.GetValue<string>() == "fieldReference" && obj["fieldId"] is JsonValue id && map.TryGetValue(id.GetValue<string>(), out var target)) obj["fieldId"] = target;
                foreach (var child in obj.ToList()) Visit(child.Value);
            }
            else if (current is JsonArray array) foreach (var child in array) Visit(child);
        }
        Visit(node);
        if (newId != null) node["id"] = newId;
        // Giữ ngoặc người dùng trong biểu thức nội bộ; không sửa token nằm trong chuỗi literal.
        if (node["internalExpression"] is JsonValue text && text.TryGetValue<string>(out var expression))
            node["internalExpression"] = Regex.Replace(expression, "\"(?:\\\\.|[^\"\\\\])*\"|\\[ref:([^|\\]]+)([^\\]]*)\\]",
                match => match.Groups[1].Success && map.TryGetValue(match.Groups[1].Value, out var target)
                    ? "[ref:" + target + match.Groups[2].Value + "]" : match.Value);
        return JsonSerializer.SerializeToElement(node, Json);
    }
    private static void VerifyResults(ConfigurationDocument original, ProjectDataDocument oldData, ConfigurationDocument config,
        ProjectDataDocument data, List<Project> projects, Project target, Dictionary<string, string> map)
    {
        var before = new FieldFormulaEngine(original, oldData, projects);
        var after = new FieldFormulaEngine(config, data, projects.Select(x => x.Id == target.Id ? target : x).ToList());
        void RequireSame(CalculationResult old, CalculationResult current)
        {
            if (old.State != current.State || old.ErrorCode != current.ErrorCode || old.OriginalError != current.OriginalError || old.UsedFallback != current.UsedFallback || old.SemanticType != current.SemanticType ||
                !JsonNode.DeepEquals(JsonSerializer.SerializeToNode(old.Value, Json), JsonSerializer.SerializeToNode(current.Value, Json)))
                throw new ConfigurationValidationException("Chưa chuyển mẫu vì kết quả tính của một trường hoặc chỉ tiêu tổng hợp thay đổi. Dự án và dữ liệu gốc được giữ nguyên.");
        }
        foreach (var (oldId, newId) in map)
            foreach (var col in config.MonthlyColumns)
                for (var month = 1; month <= 12; month++)
                {
                    var old = before.Calculate(new(target.Id, oldId, target.Year, month, col.Id));
                    var current = after.Calculate(new(target.Id, newId, target.Year, month, col.Id));
                    RequireSame(old, current);
                }
        foreach (var metric in config.MonthlySummaryMetrics)
            foreach (var column in config.MonthlyColumns)
                for (var month = 1; month <= 12; month++)
                {
                    var query = new CalculationQuery(target.Id, metric.Id, target.Year, month, column.Id, "metric");
                    RequireSame(before.Calculate(query), after.Calculate(query));
                }
    }
}
