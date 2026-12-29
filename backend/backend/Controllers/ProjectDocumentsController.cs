using System.Xml;
using backend.Data;
using backend.Models;
using DocumentFormat.OpenXml.Packaging;
using Microsoft.AspNetCore.Mvc;

namespace backend.Controllers;

[ApiController]
[Route("api/projects/{projectId}/documents")]
public sealed class ProjectDocumentsController(ProjectDocumentStore documents, ProjectDocumentStorage storage) : ControllerBase
{
    [HttpGet]
    public Task<IActionResult> List(string projectId, CancellationToken ct) =>
        Run(async () => Ok(await documents.List(projectId, ct)));

    [HttpPost]
    [RequestSizeLimit(ProjectDocumentStorage.MaxRequestSize)]
    [RequestFormLimits(MultipartBodyLengthLimit = ProjectDocumentStorage.MaxRequestSize)]
    public Task<IActionResult> Upload(
        string projectId, IFormFile file, [FromForm] string? fieldId, [FromForm] int? month,
        [FromForm] string? columnId, CancellationToken ct) =>
        Run(async () =>
        {
            if (fieldId == null && (month != null || columnId != null))
                throw new ConfigurationValidationException("Chọn trường cần đính kèm.");
            var target = fieldId == null ? null : new ProjectDocumentTarget(fieldId, month, columnId);
            return StatusCode(StatusCodes.Status201Created, await documents.Upload(projectId, file, target, ct));
        });

    [HttpPost("{documentId:guid}/links")]
    public Task<IActionResult> Attach(string projectId, Guid documentId, ProjectDocumentTarget target, CancellationToken ct) =>
        Run(async () => Ok(await documents.Attach(projectId, documentId, target, ct)));

    [HttpDelete("{documentId:guid}/links/{linkId:guid}")]
    public Task<IActionResult> Detach(string projectId, Guid documentId, Guid linkId, CancellationToken ct) =>
        Run(async () => Ok(await documents.Detach(projectId, documentId, linkId, ct)));

    [HttpDelete("{documentId:guid}")]
    public Task<IActionResult> Delete(string projectId, Guid documentId, CancellationToken ct) =>
        Run(async () =>
        {
            await documents.Delete(projectId, documentId, ct);
            return NoContent();
        });

    [HttpGet("{documentId:guid}/content")]
    public Task<IActionResult> Content(string projectId, Guid documentId, [FromQuery] bool download, CancellationToken ct) =>
        Run(async () =>
        {
            var document = await documents.Get(projectId, documentId, ct);
            var inline = !download && (document.ContentType == "application/pdf" || document.ContentType.StartsWith("image/", StringComparison.Ordinal));
            var stream = storage.Open(document.Id);
            PrivateContent();
            return inline
                ? File(stream, document.ContentType, enableRangeProcessing: true)
                : File(stream, ProjectDocumentStorage.DownloadType, document.FileName, enableRangeProcessing: true);
        });

    [HttpGet("{documentId:guid}/workbook")]
    public Task<IActionResult> Workbook(string projectId, Guid documentId, [FromQuery] string? sheet,
        [FromQuery] int row = 1, [FromQuery] int column = 1, CancellationToken ct = default) =>
        Run(async () =>
        {
            var document = await documents.Get(projectId, documentId, ct);
            if (document.ContentType != ProjectDocumentStorage.ExcelType)
                return Problem(statusCode: 415, detail: "Tệp này không phải Excel dạng .xlsx.");
            await using var stream = storage.Open(document.Id);
            PrivateContent();
            return Ok(ProjectDocumentPreviews.ReadWorkbook(stream, sheet, row, column));
        });

    [HttpGet("{documentId:guid}/word")]
    public Task<IActionResult> Word(string projectId, Guid documentId, CancellationToken ct) =>
        Run(async () =>
        {
            var document = await documents.Get(projectId, documentId, ct);
            if (document.ContentType != ProjectDocumentStorage.WordType)
                return Problem(statusCode: 415, detail: "Tệp này không phải Word dạng .docx.");
            await using var stream = storage.Open(document.Id);
            PrivateContent();
            return Ok(ProjectDocumentPreviews.ReadWord(stream));
        });

    [HttpGet("{documentId:guid}/word-images/{imageId}")]
    public Task<IActionResult> WordImage(string projectId, Guid documentId, string imageId, CancellationToken ct) =>
        Run(async () =>
        {
            var document = await documents.Get(projectId, documentId, ct);
            if (document.ContentType != ProjectDocumentStorage.WordType) return NotFound();
            await using var stream = storage.Open(document.Id);
            var image = ProjectDocumentPreviews.ReadWordImage(stream, imageId);
            PrivateContent();
            return image is { } value ? File(value.Bytes, value.ContentType) : NotFound();
        });

    private void PrivateContent()
    {
        Response.Headers.CacheControl = "private, no-store";
        Response.Headers.XContentTypeOptions = "nosniff";
    }

    private async Task<IActionResult> Run(Func<Task<IActionResult>> action)
    {
        try { return await action(); }
        catch (ProjectDocumentNotFoundException error) { return Problem(statusCode: 404, detail: error.Message); }
        catch (FileNotFoundException) { return Problem(statusCode: 404, detail: "Tệp gốc không còn trên máy chủ."); }
        catch (DirectoryNotFoundException) { return Problem(statusCode: 404, detail: "Không tìm thấy thư mục tài liệu trên máy chủ."); }
        catch (ConfigurationValidationException error) { return Problem(statusCode: 400, detail: error.Message); }
        catch (ConfigurationConflictException error) { return Problem(statusCode: 409, detail: error.Message); }
        catch (Exception error) when (error is InvalidDataException or OpenXmlPackageException or XmlException)
        {
            return Problem(statusCode: 422, detail: "Không đọc được nội dung để xem trước. Có thể tải tệp gốc xuống.");
        }
    }
}
