using System.Text.Json;
using System.Data;
using backend.Calculations;
using backend.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace backend.Controllers;

public sealed class CalculationBatchRequest
{
    public Dictionary<string, string>? ProjectVersions { get; set; }
    public List<string>? FilteredProjectIds { get; set; }
    public string ConfigurationVersion { get; set; } = "";
    public string DataVersion { get; set; } = "";
    public List<CalculationQuery> Queries { get; set; } = [];
}
public sealed class CalculationPreviewRequest
{
    public Dictionary<string, string>? ProjectVersions { get; set; }
    public List<CalculationQuery>? Contexts { get; set; }
    public string? ConfigurationVersion { get; set; }
    public string? DataVersion { get; set; }
    public CalculationQuery Context { get; set; } = new("", "", DateTime.UtcNow.Year, 1, "");
    public JsonElement Ast { get; set; }
    public List<string>? FilteredProjectIds { get; set; }
}
[ApiController]
[Route("api/calculations")]
public sealed class CalculationsController(KkvDbContext db, ConfigurationStore configurations, ProjectDataStore values) : ControllerBase
{
    [HttpPost("batch")]
    [RequestSizeLimit(5_000_000)]
    public async Task<IActionResult> Batch(CalculationBatchRequest request, CancellationToken ct)
    {
        if (request.Queries == null || request.Queries.Count > 10000 || request.FilteredProjectIds?.Count > 10000 || request.Queries.Any(q => q == null || q.Month is < 1 or > 12 || q.Year is < 1900 or > 9999 || !new[] { "field", "metric", "summaryColumn", "summaryRow", "summaryIntersection" }.Contains(q.Kind)))
            return Problem(statusCode: 400, detail: "Danh sách ô tính không hợp lệ hoặc vượt quá 10.000 ô.");
        if (request.Queries.Select(q => q.Year).Distinct().Count() > 1) return Problem(statusCode: 400, detail: "Mỗi batch chỉ tính một năm.");
        try
        {
            await using var snapshot = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
            await WorkspaceWriteLock.AcquireShared(db, ct);
            var year = request.Queries.FirstOrDefault()?.Year ?? DateTime.UtcNow.Year;
            var projects = await db.Projects.AsNoTracking().Where(p => p.Year == year).ToListAsync(ct);
            if (!MatchProjects(request.ProjectVersions, projects)) return Problem(statusCode: 409, detail: "Danh sách hoặc thông tin dự án đã thay đổi. Hãy tải lại trước khi tính.");
            var ids = projects.Select(p => p.Id).ToList();
            var config = await configurations.Read(ct, ids); var data = await values.Read(ct, year, ids);
            if (config == null || data == null) return Problem(statusCode: 503, detail: "Máy chủ chưa khởi tạo dữ liệu.");
            if (config.Version != request.ConfigurationVersion || data.Version != request.DataVersion)
                return Problem(statusCode: 409, detail: "Dữ liệu đã thay đổi. Hãy tải lại trước khi tính.");
            if (request.Queries.Any(q => config.MonthlyColumns.All(c => c.Id != q.ColumnId))) return Problem(statusCode: 400, detail: "Cột tính không tồn tại.");
            await snapshot.CommitAsync(ct);
            var engine = new FieldFormulaEngine(config, data, projects, request.FilteredProjectIds?.ToHashSet());
            var results = new Dictionary<string, CalculationResult>();
            foreach (var query in request.Queries) { ct.ThrowIfCancellationRequested(); results[FieldFormulaEngine.Key(query)] = engine.Calculate(query); }
            return Ok(new { config.Version, dataVersion = data.Version, results });
        }
        catch (ConfigurationConflictException e) { return Problem(statusCode: 409, detail: e.Message); }
        catch (SqlException e) when (e.Number is 1205 or -2) { return Problem(statusCode: 409, detail: "Dữ liệu đang được cập nhật đồng thời. Hãy thử lại."); }
    }
    [HttpPost("evaluate")]
    public async Task<IActionResult> Preview(CalculationPreviewRequest request, CancellationToken ct)
    {
        var contexts = request.Contexts ?? [request.Context];
        if (contexts.Count is 0 or > 1000 || contexts.Any(q => q == null || q.Month is < 1 or > 12 || q.Year is < 1900 or > 9999 || !new[] { "field", "summaryRow", "summaryColumn", "summaryIntersection", "metric" }.Contains(q.Kind)) || contexts.Select(q => q.Year).Distinct().Count() != 1)
            return Problem(statusCode: 400, detail: "Ngữ cảnh xem thử không hợp lệ.");
        request.Context = contexts[0];
        try
        {
            await using var snapshot = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
            await WorkspaceWriteLock.AcquireShared(db, ct);
            var projects = await db.Projects.AsNoTracking().Where(p => p.Year == request.Context.Year).ToListAsync(ct);
            if (!MatchProjects(request.ProjectVersions, projects)) return Problem(statusCode: 409, detail: "Thông tin dự án xem thử đã thay đổi. Hãy tải lại.");
            var ids = projects.Select(p => p.Id).ToList();
            var config = await configurations.Read(ct, ids); var data = await values.Read(ct, request.Context.Year, ids);
            if (config == null || data == null) return Problem(statusCode: 503, detail: "Máy chủ chưa khởi tạo dữ liệu.");
            if (request.ConfigurationVersion != null && request.ConfigurationVersion != config.Version || request.DataVersion != null && request.DataVersion != data.Version)
                return Problem(statusCode: 409, detail: "Dữ liệu xem thử đã thay đổi. Hãy tải lại.");
            if (contexts.Any(q => config.MonthlyColumns.All(x => x.Id != q.ColumnId)))
                return Problem(statusCode: 400, detail: "Ngữ cảnh xem thử không hợp lệ.");
            await snapshot.CommitAsync(ct);
            if (contexts.Any(q => q.Kind == "field" && projects.All(p => p.Id != q.ProjectId))) return NotFound();
            var engine = new FieldFormulaEngine(config, data, projects, request.FilteredProjectIds?.ToHashSet());
            if (request.Contexts != null) return Ok(contexts.Select(q => q.Kind == "field" ? engine.Evaluate(q, request.Ast) : engine.EvaluateSummary(q, request.Ast)).ToArray());
            return Ok(request.Context.Kind == "field" ? engine.Evaluate(request.Context, request.Ast) : engine.EvaluateSummary(request.Context, request.Ast));
        }
        catch (ConfigurationConflictException e) { return Problem(statusCode: 409, detail: e.Message); }
        catch (SqlException e) when (e.Number is 1205 or -2) { return Problem(statusCode: 409, detail: "Dữ liệu đang được cập nhật đồng thời. Hãy thử lại."); }
    }
    private static bool MatchProjects(Dictionary<string, string>? expected, List<backend.Models.Project> projects) => expected == null ||
        expected.Count == projects.Count && projects.All(p => expected.TryGetValue(p.Id, out var version) && version == Convert.ToBase64String(p.Version));
}
