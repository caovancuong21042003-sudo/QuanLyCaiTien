using System.Data;
using backend.Models;
using Microsoft.EntityFrameworkCore;

namespace backend.Data;

internal sealed class ProjectDocumentNotFoundException(string message) : Exception(message);

public sealed class ProjectDocumentStore(KkvDbContext db, ProjectDocumentStorage storage)
{
    public async Task<List<ProjectDocument>> List(string projectId, CancellationToken ct)
    {
        await GetProject(projectId, ct);
        return await Documents(projectId).AsNoTracking()
            .OrderByDescending(document => document.CreatedAt).ThenBy(document => document.Id).ToListAsync(ct);
    }

    public async Task<ProjectDocument> Get(string projectId, Guid documentId, CancellationToken ct) =>
        await Documents(projectId).AsNoTracking().SingleOrDefaultAsync(document => document.Id == documentId, ct)
        ?? throw new ProjectDocumentNotFoundException("Không tìm thấy tài liệu trong dự án.");

    public async Task<ProjectDocument> Upload(string projectId, IFormFile file, ProjectDocumentTarget? target, CancellationToken ct)
    {
        var document = new ProjectDocument
        {
            Id = Guid.NewGuid(), ProjectId = projectId, FileName = ProjectDocumentStorage.GetFileName(file.FileName),
            Size = file.Length, CreatedAt = DateTimeOffset.UtcNow
        };
        var published = false;
        var committing = false;
        try
        {
            document.ContentType = await storage.Stage(document.Id, file, document.FileName, ct);
            await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
            await WorkspaceWriteLock.Acquire(db, ct);
            var project = await GetProject(projectId, ct);
            if (target != null)
            {
                await ValidateTarget(project, target, ct);
                document.Links.Add(CreateLink(document.Id, target));
            }
            storage.Publish(document.Id);
            published = true;
            db.ProjectDocuments.Add(document);
            await db.SaveChangesAsync(ct);
            // Khi xác nhận commit bị gián đoạn, giữ tệp để bản ghi có thể đã lưu vẫn mở được.
            committing = true;
            await transaction.CommitAsync(ct);
            return document;
        }
        catch
        {
            if (published && !committing) storage.CleanUp(document.Id, staging: false);
            throw;
        }
        finally
        {
            if (!published) storage.CleanUp(document.Id, staging: true);
        }
    }

    public Task<ProjectDocument> Attach(string projectId, Guid documentId, ProjectDocumentTarget target, CancellationToken ct) =>
        ChangeDocument(projectId, documentId, async document =>
        {
            if (document.Links.Any(link => link.FieldId == target.FieldId && link.Month == target.Month && link.ColumnId == target.ColumnId))
                return;
            var project = await GetProject(projectId, ct);
            await ValidateTarget(project, target, ct);
            var link = CreateLink(documentId, target);
            document.Links.Add(link);
            db.ProjectDocumentLinks.Add(link);
        }, ct);

    public Task<ProjectDocument> Detach(string projectId, Guid documentId, Guid linkId, CancellationToken ct) =>
        ChangeDocument(projectId, documentId, document =>
        {
            var link = document.Links.Find(item => item.Id == linkId)
                ?? throw new ProjectDocumentNotFoundException("Không tìm thấy liên kết tài liệu.");
            document.Links.Remove(link);
            db.ProjectDocumentLinks.Remove(link);
            return Task.CompletedTask;
        }, ct);

    public Task<ProjectDocument> Delete(string projectId, Guid documentId, CancellationToken ct) =>
        ChangeDocument(projectId, documentId, document =>
        {
            if (document.Links.Count != 0)
                throw new ConfigurationConflictException("Tài liệu đang được đính kèm. Hãy gỡ các liên kết trước khi xóa.");
            document.DeletedAt = DateTimeOffset.UtcNow;
            return Task.CompletedTask;
        }, ct);

    private async Task<ProjectDocument> ChangeDocument(
        string projectId, Guid documentId, Func<ProjectDocument, Task> change, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await WorkspaceWriteLock.Acquire(db, ct);
        var document = await Documents(projectId).SingleOrDefaultAsync(item => item.Id == documentId, ct)
            ?? throw new ProjectDocumentNotFoundException("Không tìm thấy tài liệu trong dự án.");
        await change(document);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return document;
    }

    private IQueryable<ProjectDocument> Documents(string projectId) =>
        db.ProjectDocuments.Where(document => document.ProjectId == projectId && document.DeletedAt == null &&
            db.Projects.Any(project => project.Id == document.ProjectId)).Include(document => document.Links);

    private async Task<Project> GetProject(string projectId, CancellationToken ct) =>
        await db.Projects.AsNoTracking().SingleOrDefaultAsync(project => project.Id == projectId, ct)
        ?? throw new ProjectDocumentNotFoundException("Không tìm thấy dự án.");

    private static ProjectDocumentLink CreateLink(Guid documentId, ProjectDocumentTarget target) =>
        new() { Id = Guid.NewGuid(), DocumentId = documentId, FieldId = target.FieldId, Month = target.Month, ColumnId = target.ColumnId };

    private async Task ValidateTarget(Project project, ProjectDocumentTarget target, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(target.FieldId) || target.FieldId.Length > 100 || target.ColumnId?.Length > 100)
            throw new ConfigurationValidationException("Trường đính kèm không hợp lệ.");
        var field = await db.FieldDefinitions.AsNoTracking().SingleOrDefaultAsync(item =>
            item.Id == target.FieldId && item.DeletedAt == null &&
            (item.OwnerType == "library" || item.OwnerType == "project" && item.OwnerId == project.Id), ct)
            ?? throw new ConfigurationValidationException("Chỉ tiêu không còn thuộc dự án.");
        var owned = field.OwnerType == "project";
        if (field.Scope == "project")
        {
            if (target.Month != null || target.ColumnId != null)
                throw new ConfigurationValidationException("Chỉ tiêu dự án không nhận tháng hoặc cột dữ liệu.");
            var inherited = await db.Set<TemplateProjectField>().AsNoTracking().SingleOrDefaultAsync(item =>
                item.TemplateId == project.TemplateId && item.FieldId == field.Id, ct);
            var configured = await db.ProjectFieldConfigs.AsNoTracking().SingleOrDefaultAsync(item =>
                item.ProjectId == project.Id && item.FieldId == field.Id, ct);
            if (configured?.Visible ?? (owned || inherited != null && inherited.Visible != false)) return;
            throw new ConfigurationValidationException("Chỉ tiêu đang bị ẩn hoặc chưa được áp dụng cho dự án.");
        }

        if (field.Scope != "monthly" || target.Month is null or < 1 or > 12 || string.IsNullOrWhiteSpace(target.ColumnId))
            throw new ConfigurationValidationException("Chọn tháng và cột dữ liệu hợp lệ để đính kèm.");
        var monthlyTemplate = await db.Set<TemplateMonthlyField>().AsNoTracking().SingleOrDefaultAsync(item =>
            item.TemplateId == project.TemplateId && item.FieldId == field.Id, ct);
        var monthlyConfig = await db.ProjectMonthlyFieldConfigs.AsNoTracking().SingleOrDefaultAsync(item =>
            item.ProjectId == project.Id && item.FieldId == field.Id, ct);
        var allowedColumns = monthlyConfig?.AllowedColumnIds ?? monthlyTemplate?.AllowedColumnIds;
        if (!(monthlyConfig?.Visible ?? (owned || monthlyTemplate != null && monthlyTemplate.Visible != false)) ||
            (allowedColumns != null && !allowedColumns.Contains(target.ColumnId)) ||
            !await db.MonthlyColumns.AnyAsync(column => column.Id == target.ColumnId, ct))
            throw new ConfigurationValidationException("Ô dữ liệu đang bị ẩn hoặc chưa được áp dụng cho dự án.");
    }
}
