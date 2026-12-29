using System.Data;
using backend.Data;
using backend.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace backend.Controllers;

[ApiController]
[Route("api/workspaces")]
public sealed class WorkspacesController(
    KkvDbContext db,
    WorkspaceStore store,
    ProjectTemplateConversionService templates,
    ProjectDocumentStorage documentStorage) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get([FromQuery] int year, [FromQuery] string view = "list", [FromQuery] string? projectId = null, CancellationToken ct = default)
    {
        try { return new JsonResult(await store.Read(new(year, view, projectId), ct), WorkspaceStore.Json); }
        catch (ConfigurationValidationException e) { return Problem(statusCode: 400, detail: e.Message); }
        catch (ConfigurationConflictException e) { return Problem(statusCode: 409, detail: e.Message); }
        catch (SqlException e) when (e.Number is 1205 or -2) { return Problem(statusCode: 409, detail: "Dữ liệu đang được cập nhật đồng thời. Hãy thử tải lại."); }
    }
    [HttpGet("template-formula-impact")]
    public async Task<IActionResult> GetTemplateFormulaImpact(string templateId, string fieldId, string? columnId, CancellationToken ct)
    {
        var projectCount = await store.CountTemplateFormulaProjects(templateId, fieldId, columnId, ct);
        return projectCount is int count
            ? Ok(new { projectCount = count })
            : Problem(statusCode: 404, detail: "Không tìm thấy công thức mẫu cho trường và cột đã chọn.");
    }

    [HttpPatch]
    [RequestSizeLimit(10_000_000)]
    public async Task<IActionResult> Save(WorkspacePatch patch, CancellationToken ct)
    {
        try { return new JsonResult(await store.Save(patch, ct), WorkspaceStore.Json); }
        catch (ConfigurationValidationException e) { return Problem(statusCode: 400, detail: e.Message); }
        catch (ConfigurationConflictException e) { return Problem(statusCode: 409, detail: e.Message); }
        catch (SqlException e) when (e.Number is 1205 or -2) { return Problem(statusCode: 409, detail: "Máy chủ đang lưu thay đổi khác. Bản nháp được giữ; hãy thử lưu lại."); }
    }
    [HttpPost("export-table")]
    public async Task<IActionResult> ExportTable(WorkspaceTableExportRequest request, CancellationToken ct)
    {
        try
        {
            var result = await store.ExportSummaryTable(request, documentStorage, ct);
            return File(result.Bytes, result.ContentType, result.FileName);
        }
        catch (ConfigurationValidationException e) { return Problem(statusCode: 400, detail: e.Message); }
        catch (ConfigurationConflictException e) { return Problem(statusCode: 409, detail: e.Message); }
        catch (SqlException e) when (e.Number is 1205 or -2) { return Problem(statusCode: 409, detail: "Dữ liệu đang được cập nhật đồng thời. Hãy thử xuất lại."); }
    }
    [HttpPost("template")]
    public async Task<IActionResult> Convert(WorkspaceTemplateRequest request, CancellationToken ct)
    {
        try
        {
            WorkspaceStore.ValidateScope(request.Scope);
            if (request.Scope.ProjectId != request.ProjectId || request.Scope.View != "project")
                throw new ConfigurationValidationException("Mở dự án nguồn trước khi tạo mẫu.");
            await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
            await templates.Convert(request.ProjectId, request.Request, ct);
            var document = await store.Read(request.Scope, ct);
            await transaction.CommitAsync(ct);
            return new JsonResult(document, WorkspaceStore.Json);
        }
        catch (ConfigurationValidationException e) { return Problem(statusCode: 400, detail: e.Message); }
        catch (ConfigurationConflictException e) { return Problem(statusCode: 409, detail: e.Message); }
        catch (SqlException e) when (e.Number is 1205 or -2) { return Problem(statusCode: 409, detail: "Máy chủ đang lưu thay đổi khác. Hãy thử lại thao tác tạo mẫu."); }
    }
}
