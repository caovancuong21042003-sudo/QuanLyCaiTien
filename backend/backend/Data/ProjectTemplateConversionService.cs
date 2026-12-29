using System.Data;
using backend.Models;
using Microsoft.EntityFrameworkCore;

namespace backend.Data;

public sealed class ProjectTemplateConversionService(KkvDbContext db, ConfigurationStore configuration, ProjectDataStore values)
{
    public async Task<ProjectTemplateConversionResult> Convert(string projectId, ProjectTemplateConversionRequest request, CancellationToken ct)
    {
        await using var owned = db.Database.CurrentTransaction == null
            ? await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct) : null;
        var transaction = db.Database.CurrentTransaction!;
        var savepoint = "ct" + Guid.NewGuid().ToString("N")[..28];
        if (owned == null) await transaction.CreateSavepointAsync(savepoint, ct);
        try
        {
            await WorkspaceWriteLock.Acquire(db, ct);
            // Khóa dòng dự án nguồn trước khi ghi cấu hình/dữ liệu để đồng nhất thứ tự khóa với luồng đọc Serializable.
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT Id FROM Projects WITH (XLOCK, ROWLOCK) WHERE Id = {projectId}", ct);
            var config = await configuration.Read(ct) ?? throw new ConfigurationConflictException("Máy chủ chưa khởi tạo cấu hình.");
            var data = await values.Read(ct) ?? throw new ConfigurationConflictException("Máy chủ chưa khởi tạo dữ liệu.");
            var projects = await db.Projects.AsNoTracking().ToListAsync(ct);
            var source = projects.Find(x => x.Id == projectId) ?? throw new ConfigurationValidationException("Dự án nguồn không còn tồn tại.");
            if (request.ProjectVersion != System.Convert.ToBase64String(source.Version) || request.ConfigurationVersion != config.Version || request.DataVersion != data.Version)
                throw new ConfigurationConflictException("Dự án, cấu hình hoặc dữ liệu đã thay đổi. Hãy tải lại và mở lại Tạo mẫu từ dự án.");
            var result = ProjectTemplateConversion.Prepare(config, data, projects, source, request.Label, request.Description);
            await configuration.Save(result.Configuration, ct, projectWithNewTemplate: result.Project);
            await values.Save(result.Data, ct);
            var project = await db.Projects.SingleAsync(x => x.Id == projectId, ct);
            project.TemplateId = result.Project.TemplateId;
            project.UpdatedAt = result.Project.UpdatedAt;
            var changedFields = result.FieldMappings.Where(item => item.Key != item.Value)
                .ToDictionary(item => item.Key, item => item.Value);
            if (changedFields.Count > 0)
            {
                var ids = changedFields.Keys.ToList();
                var links = await db.ProjectDocumentLinks
                    .Where(link => ids.Contains(link.FieldId) &&
                        db.ProjectDocuments.Any(document => document.Id == link.DocumentId && document.ProjectId == projectId))
                    .ToListAsync(ct);
                foreach (var link in links) link.FieldId = changedFields[link.FieldId];
            }
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateConcurrencyException) { throw new ConfigurationConflictException("Dự án đã được phiên khác sửa. Chưa chuyển sang mẫu mới."); }
            // Các Read đều dùng snapshot của transaction này; trả đủ state để UI thay thế đồng bộ.
            var savedConfig = (await configuration.Read(ct))!;
            var savedData = (await values.Read(ct))!;
            var converted = await db.Projects.AsNoTracking().SingleAsync(x => x.Id == projectId, ct);
            if (owned != null) await owned.CommitAsync(ct);
            return new(converted, savedConfig, savedData, result.FieldMappings);
        }
        catch
        {
            if (owned == null) await transaction.RollbackToSavepointAsync(savepoint, ct);
            db.ChangeTracker.Clear();
            throw;
        }
    }
}
