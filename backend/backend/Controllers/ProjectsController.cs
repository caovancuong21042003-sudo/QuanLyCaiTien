using System.ComponentModel.DataAnnotations;
using System.Data;
using System.Text.Json;
using backend.Data;
using backend.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace backend.Controllers;

public sealed class SaveProjectRequest
{
    public Dictionary<string, string>? CatalogDrafts { get; set; }
    [Range(1900, 9999)] public int Year { get; set; }
    [Required, MaxLength(1000)] public string Name { get; set; } = "";
    [MaxLength(100)] public string? CategoryId { get; set; }
    [MaxLength(100)] public string? StrategicMeasureId { get; set; }
    [MaxLength(100)] public string? ImprovementItemId { get; set; }
    [MaxLength(100)] public string? DepartmentId { get; set; }
    [MaxLength(300)] public string Owner { get; set; } = "";
    [MaxLength(4000)] public string TargetName { get; set; } = "";
    [MaxLength(300)] public string TargetCode { get; set; } = "";
    public JsonElement Description { get; set; }
    [Range(1, 12)] public int StartMonth { get; set; }
    [MaxLength(100)] public string? TemplateId { get; set; }
    public string? Version { get; set; }
}

[ApiController]
[Route("api/projects")]
public sealed class ProjectsController(KkvDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] int? year, CancellationToken ct)
    {
        var query = db.Projects.AsNoTracking().WithInformation();
        if (year.HasValue) query = query.Where(p => p.Year == year.Value);
        var projects = await query.OrderBy(p => p.Year).ThenBy(p => p.Name).ToListAsync(ct);
        return Ok(projects.Select(ToDto));
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> Get(string id, CancellationToken ct)
    {
        var project = await db.Projects.AsNoTracking().WithInformation().SingleOrDefaultAsync(p => p.Id == id, ct);
        return project == null ? NotFound() : Ok(ToDto(project));
    }

    [HttpPost]
    public async Task<IActionResult> Create(SaveProjectRequest request, CancellationToken ct)
    {
        await using var transaction = db.Database.CurrentTransaction == null ? await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct) : null;
        try { await WorkspaceWriteLock.Acquire(db, ct); }
        catch (ConfigurationConflictException e) { return Problem(statusCode: 409, detail: e.Message); }
        List<ProjectCatalogItem> newCatalogs;
        try { newCatalogs = await ProjectInformationRules.ValidateProject(db, request, null, ct); }
        catch (ConfigurationValidationException e) { return Problem(statusCode: 400, detail: e.Message); }
        if (request.TemplateId != null)
        {
            var template = await db.FieldTemplates.AsNoTracking().Include(x => x.Fields)
                .SingleOrDefaultAsync(x => x.Id == request.TemplateId, ct);
            if (template == null)
                return Problem(statusCode: 400, detail: "Mẫu cấu hình không tồn tại. Hãy tải lại danh sách mẫu.");
            var mappedFields = template.Fields.Where(x => x.SummaryMetricId != null).Select(x => x.FieldId).ToList();
            var definitions = await db.FieldDefinitions.AsNoTracking().Where(x => mappedFields.Contains(x.Id)).ToListAsync(ct);
            var conflict = new MonthlySummaryMappings(definitions, [template], []).Conflicts([]).FirstOrDefault();
            if (conflict != null)
            {
                var metric = await db.SummaryMetrics.AsNoTracking().Where(x => x.Id == conflict.MetricId).ToListAsync(ct);
                return Problem(statusCode: 400, detail: MonthlySummaryMappings.ConflictMessage(conflict, metric));
            }
        }
        var project = new Project();
        try { await ProjectInformationRules.StageCatalogs(db, newCatalogs, ct); }
        catch (ConfigurationConflictException e) { return Problem(statusCode: 409, detail: e.Message); }
        Apply(project, request);
        db.Projects.Add(project);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 547 })
        { return Problem(statusCode: 409, detail: "Mẫu đã bị thay đổi hoặc xóa. Hãy tải lại cấu hình."); }
        var result = ToDto(await db.Projects.AsNoTracking().WithInformation().SingleAsync(p => p.Id == project.Id, ct));
        if (transaction != null) await transaction.CommitAsync(ct);
        return CreatedAtAction(nameof(Get), new { id = project.Id }, result);
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(string id, SaveProjectRequest request, CancellationToken ct)
    {
        await using var transaction = db.Database.CurrentTransaction == null ? await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct) : null;
        try { await WorkspaceWriteLock.Acquire(db, ct); }
        catch (ConfigurationConflictException e) { return Problem(statusCode: 409, detail: e.Message); }
        var project = await db.Projects.SingleOrDefaultAsync(p => p.Id == id, ct);
        if (project == null) return NotFound();
        List<ProjectCatalogItem> newCatalogs;
        try { newCatalogs = await ProjectInformationRules.ValidateProject(db, request, project, ct); }
        catch (ConfigurationValidationException e) { return Problem(statusCode: 400, detail: e.Message); }
        if (request.Year != project.Year || request.TemplateId != project.TemplateId)
            return Problem(statusCode: 400, detail: "Không thể đổi năm hoặc mẫu bằng thao tác sửa thông tin dự án.");
        if (request.Version != Convert.ToBase64String(project.Version)) return StaleVersion();
        try { await ProjectInformationRules.StageCatalogs(db, newCatalogs, ct); }
        catch (ConfigurationConflictException e) { return Problem(statusCode: 409, detail: e.Message); }
        Apply(project, request);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return StaleVersion(); }
        var result = ToDto(await db.Projects.AsNoTracking().WithInformation().SingleAsync(p => p.Id == id, ct));
        if (transaction != null) await transaction.CommitAsync(ct);
        return Ok(result);
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id, [FromHeader(Name = "If-Match")] string? version, CancellationToken ct)
    {
        await using var transaction = db.Database.CurrentTransaction == null ? await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct) : null;
        try { await WorkspaceWriteLock.Acquire(db, ct); }
        catch (ConfigurationConflictException e) { return Problem(statusCode: 409, detail: e.Message); }
        var project = await db.Projects.SingleOrDefaultAsync(p => p.Id == id, ct);
        if (project == null) return NotFound();
        if (version?.Trim('"') != Convert.ToBase64String(project.Version)) return StaleVersion();
        project.DeletedAt = project.UpdatedAt = DateTimeOffset.UtcNow;
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return StaleVersion(); }
        if (transaction != null) await transaction.CommitAsync(ct);
        return NoContent();
    }

    internal static void Apply(Project project, SaveProjectRequest request)
    {
        project.Year = request.Year;
        project.Name = request.Name.Trim();
        project.CategoryId = request.CategoryId;
        project.StrategicMeasureId = request.StrategicMeasureId;
        project.ImprovementItemId = request.ImprovementItemId;
        project.DepartmentId = request.DepartmentId;
        project.Owner = (request.Owner ?? "").Trim();
        project.TargetName = (request.TargetName ?? "").Trim();
        project.TargetCode = (request.TargetCode ?? "").Trim();
        project.DescriptionJson = request.Description.GetRawText();
        project.StartMonth = request.StartMonth;
        project.TemplateId = request.TemplateId;
        project.UpdatedAt = DateTimeOffset.UtcNow;
    }

    internal static object ToDto(Project project) => new
    {
        project.Id,
        project.Year,
        project.Name,
        project.CategoryId,
        project.StrategicMeasureId,
        project.ImprovementItemId,
        project.DepartmentId,
        category = project.Category?.Label ?? "",
        strategicMeasure = project.StrategicMeasure?.Label ?? "",
        improvementItem = project.ImprovementItem?.Label ?? "",
        department = project.Department?.Label ?? "",
        project.Owner,
        project.TargetName,
        project.TargetCode,
        description = JsonSerializer.Deserialize<JsonElement>(project.DescriptionJson),
        project.StartMonth,
        project.TemplateId,
        version = Convert.ToBase64String(project.Version)
    };

    private ObjectResult StaleVersion() => Problem(statusCode: 409, detail: "Dự án đã được thay đổi ở nơi khác. Hãy tải lại dữ liệu trước khi lưu.");
}
