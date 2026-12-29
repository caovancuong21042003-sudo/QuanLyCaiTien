using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Drawing;
using DocumentFormat.OpenXml.Packaging;
using Word = DocumentFormat.OpenXml.Wordprocessing;

namespace backend.Data;

public sealed record WordPreviewRun(string? Text = null, bool Bold = false, bool Italic = false, string? ImageId = null);
public sealed record WordPreviewBlock(string Kind, WordPreviewRun[]? Runs = null, WordPreviewBlock[][][]? Rows = null);

public static partial class ProjectDocumentPreviews
{
    public static WordPreviewBlock[] ReadWord(Stream stream)
    {
        using var package = WordprocessingDocument.Open(stream, false);
        var body = package.MainDocumentPart?.Document.Body
            ?? throw new InvalidDataException("Không tìm thấy nội dung tài liệu.");
        return ReadBlocks(body.ChildElements).ToArray();
    }

    public static (byte[] Bytes, string ContentType)? ReadWordImage(Stream stream, string id)
    {
        using var package = WordprocessingDocument.Open(stream, false);
        var image = package.MainDocumentPart?.Parts.FirstOrDefault(item => item.RelationshipId == id).OpenXmlPart as ImagePart;
        var extension = image?.ContentType switch
        {
            "image/png" => ".png", "image/jpeg" => ".jpg", "image/gif" => ".gif", "image/webp" => ".webp", _ => null
        };
        if (image == null || extension == null) return null;
        using var input = image.GetStream();
        // Giới hạn ảnh riêng trong tài liệu để không trả một response quá lớn.
        const int maxImageSize = 8 * 1024 * 1024;
        using var bytes = new MemoryStream();
        var buffer = new byte[65536];
        int read;
        while ((read = input.Read(buffer)) > 0)
        {
            if (bytes.Length + read > maxImageSize) return null;
            bytes.Write(buffer, 0, read);
        }
        bytes.Position = 0;
        return (bytes.ToArray(), ProjectDocumentStorage.Inspect(bytes, "embedded" + extension));
    }

    private static IEnumerable<WordPreviewBlock> ReadBlocks(IEnumerable<OpenXmlElement> elements)
    {
        foreach (var element in elements)
        {
            switch (element)
            {
                case Word.Paragraph paragraph:
                    var style = paragraph.ParagraphProperties?.ParagraphStyleId?.Val?.Value;
                    var kind = style is "Title" or "Heading1" ? "heading"
                        : style?.StartsWith("Heading", StringComparison.OrdinalIgnoreCase) == true ? "subheading" : "paragraph";
                    yield return new(kind, paragraph.Descendants<Word.Run>().SelectMany(ReadRun).ToArray());
                    break;
                case Word.Table table:
                    yield return new("table", Rows: table.Elements<Word.TableRow>().Select(row =>
                        row.Elements<Word.TableCell>().Select(cell => ReadBlocks(cell.ChildElements).ToArray()).ToArray()).ToArray());
                    break;
                case Word.SdtBlock block when block.SdtContentBlock != null:
                    foreach (var child in ReadBlocks(block.SdtContentBlock.ChildElements)) yield return child;
                    break;
            }
        }
    }

    private static IEnumerable<WordPreviewRun> ReadRun(Word.Run run)
    {
        var bold = run.RunProperties?.Bold is { } b && (b.Val?.Value ?? true);
        var italic = run.RunProperties?.Italic is { } i && (i.Val?.Value ?? true);
        foreach (var element in run.ChildElements)
        {
            switch (element)
            {
                case Word.Text text:
                    yield return new(text.Text, bold, italic);
                    break;
                case Word.Break or Word.CarriageReturn:
                    yield return new("\n");
                    break;
                case Word.TabChar:
                    yield return new("\t");
                    break;
                case Word.Drawing drawing:
                    foreach (var blip in drawing.Descendants<Blip>())
                        if (blip.Embed?.Value is { } imageId) yield return new(ImageId: imageId);
                    break;
            }
        }
    }
}
