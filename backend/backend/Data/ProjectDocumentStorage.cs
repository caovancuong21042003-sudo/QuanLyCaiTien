using System.IO.Compression;

namespace backend.Data;

public sealed class ProjectDocumentStorage(IWebHostEnvironment environment, IConfiguration configuration, ILogger<ProjectDocumentStorage> logger)
{
    public const long MaxFileSize = 20 * 1024 * 1024;
    public const long MaxRequestSize = MaxFileSize + 1024 * 1024;
    public const string DownloadType = "application/octet-stream";
    public const string ExcelType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    public const string WordType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    private readonly string root = Path.GetFullPath(
        configuration["Attachments:StoragePath"] ?? Path.Combine("App_Data", "project-documents"),
        environment.ContentRootPath);

    private string PathFor(Guid id, bool staging = false) => Path.Combine(root, id.ToString("N") + (staging ? ".upload" : ".data"));

    public async Task<string> Stage(Guid id, IFormFile file, string fileName, CancellationToken ct)
    {
        if (file.Length is <= 0 or > MaxFileSize)
            throw new ConfigurationValidationException("Tệp phải có nội dung và dung lượng tối đa 20 MB.");

        Directory.CreateDirectory(root);
        await using var stream = new FileStream(PathFor(id, staging: true), FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None, 65536, useAsync: true);
        await file.CopyToAsync(stream, ct);
        stream.Position = 0;
        return Inspect(stream, fileName);
    }

    public void Publish(Guid id) => File.Move(PathFor(id, staging: true), PathFor(id));

    public FileStream Open(Guid id) => new(PathFor(id), FileMode.Open, FileAccess.Read, FileShare.Read, 65536, useAsync: true);

    public void CleanUp(Guid id, bool staging)
    {
        try { File.Delete(PathFor(id, staging)); }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            logger.LogWarning(error, "Không thể dọn tệp dự án {DocumentId}.", id);
        }
    }

    public static string GetFileName(string uploadedName)
    {
        var name = Path.GetFileName(uploadedName.Replace('\\', '/')).Trim();
        if (name.Length is 0 or > 255 || name.Any(char.IsControl) || name is "." or "..")
            throw new ConfigurationValidationException("Tên tệp không hợp lệ.");
        return name;
    }

    public static string Inspect(Stream stream, string fileName)
    {
        var extension = Path.GetExtension(fileName).ToLowerInvariant();
        switch (extension)
        {
            case ".xlsx":
                CheckOfficePackage(stream, "xl/workbook.xml");
                return ExcelType;
            case ".docx":
                CheckOfficePackage(stream, "word/document.xml");
                return WordType;
            case ".pdf":
            case ".png":
            case ".jpg":
            case ".jpeg":
            case ".gif":
            case ".webp":
                return CheckSignature(stream, extension);
            default:
                return DownloadType;
        }
    }

    private static string CheckSignature(Stream stream, string extension)
    {
        Span<byte> header = stackalloc byte[12];
        var length = stream.ReadAtLeast(header, header.Length, throwOnEndOfStream: false);
        var signature = header[..length];
        return extension switch
        {
            ".pdf" when signature.StartsWith("%PDF-"u8) => "application/pdf",
            ".png" when signature.StartsWith(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }) => "image/png",
            ".jpg" or ".jpeg" when signature.StartsWith(new byte[] { 255, 216, 255 }) => "image/jpeg",
            ".gif" when signature.StartsWith("GIF87a"u8) || signature.StartsWith("GIF89a"u8) => "image/gif",
            ".webp" when length == 12 && header[..4].SequenceEqual("RIFF"u8) && header[8..].SequenceEqual("WEBP"u8) => "image/webp",
            _ => throw new ConfigurationValidationException("Nội dung tệp không khớp định dạng " + extension + ".")
        };
    }

    private static void CheckOfficePackage(Stream stream, string requiredEntry)
    {
        try
        {
            using var package = new ZipArchive(stream, ZipArchiveMode.Read, leaveOpen: true);
            if (package.GetEntry("[Content_Types].xml") == null || package.GetEntry(requiredEntry) == null)
                throw new InvalidDataException();
            if (package.Entries.Count > 4096 || package.Entries.Sum(entry => (decimal)entry.Length) > 96 * 1024 * 1024)
                throw new ConfigurationValidationException("Tài liệu Office quá lớn để xem trước.");
        }
        catch (InvalidDataException)
        {
            throw new ConfigurationValidationException("Tài liệu Office không hợp lệ hoặc đang được bảo vệ bằng mật khẩu.");
        }
    }
}
