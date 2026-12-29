using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
using backend.Models;
using ClosedXML.Excel;

namespace backend.Data;

internal sealed record ZipAttachmentEntry(string EntryPath, Guid DocumentId);
internal sealed record ProjectDocumentExportInfo(int Count, string? PrimarySheetName, string? FirstZipPath);

/// <summary>
/// Xây dựng sheet Danh mục tài liệu và các sheet tài liệu phụ (ảnh, Word, copy sheet Excel)
/// trong workbook xuất, đồng thời chuẩn bị danh sách tệp gốc cho chế độ xuất gói .zip.
/// </summary>
internal static class ExcelSupportingDocumentsBuilder
{
    private const int MaxCopiedSheetsPerWorkbook = 8;
    private const int MaxCopiedRowsPerSheet = 2000;
    private const int MaxCopiedColsPerSheet = 60;
    private const double MaxPictureWidthPx = 680;
    private const double MaxPictureHeightPx = 420;
    private const double DefaultRowHeightPt = 18;

    private static readonly Regex ExternalWorkbookRefRegex = new(@"\[[0-9]+\]", RegexOptions.Compiled);
    private static readonly char[] InvalidSheetChars = ['\\', '/', '?', '*', '[', ']', ':'];
    private static readonly char[] InvalidPathChars = Path.GetInvalidFileNameChars().Concat(['/', '\\', ':', '*', '?', '"', '<', '>', '|']).Distinct().ToArray();

    public static Dictionary<string, ProjectDocumentExportInfo> Build(
        XLWorkbook workbook,
        string mainSheetName,
        IReadOnlyDictionary<string, int> projectFirstRowMap,
        ConfigurationDocument config,
        List<Project> exportedProjects,
        IReadOnlyList<ProjectDocument> documents,
        Func<Guid, Stream?> openDocumentStream,
        bool includeZipLinks,
        List<ZipAttachmentEntry> zipEntries,
        ExcelUiLabels? uiLabels = null,
        KkvTextResolver? textResolver = null)
    {
        var result = new Dictionary<string, ProjectDocumentExportInfo>();
        if (documents.Count == 0) return result;
        uiLabels ??= ExcelUiLabels.For("vi", DateTime.UtcNow.Year);
        textResolver ??= new KkvTextResolver("vi", null);

        var docsByProject = documents
            .GroupBy(d => d.ProjectId)
            .ToDictionary(g => g.Key, g => g.OrderBy(d => d.CreatedAt).ThenBy(d => d.FileName).ToList());

        var projectsWithDocs = exportedProjects
            .Where(p => docsByProject.ContainsKey(p.Id))
            .ToList();
        if (projectsWithDocs.Count == 0) return result;

        var indexSheet = workbook.AddWorksheet(MakeUniqueSheetName(workbook, uiLabels.DocIndexSheetName));
        indexSheet.Style.Font.FontName = "Arial";
        indexSheet.Style.Font.FontSize = 10;

        // Tiêu đề sheet Danh mục tài liệu
        var totalIndexCols = includeZipLinks ? 9 : 8;
        indexSheet.Range(1, 1, 1, totalIndexCols).Merge();
        indexSheet.Cell(1, 1).Value = uiLabels.DocIndexTitle;
        indexSheet.Cell(1, 1).Style.Font.Bold = true;
        indexSheet.Cell(1, 1).Style.Font.FontSize = 13;
        indexSheet.Cell(1, 1).Style.Font.FontColor = XLColor.FromHtml("#0F3D44");
        indexSheet.Row(1).Height = 26;

        indexSheet.Cell(2, 1).Value = uiLabels.BackToSummary;
        indexSheet.Cell(2, 1).SetHyperlink(new XLHyperlink($"{ExcelCellRegistry.QuoteSheetName(mainSheetName)}!A1"));
        indexSheet.Cell(2, 1).Style.Font.FontColor = XLColor.FromHtml("#0B6E75");
        indexSheet.Cell(2, 1).Style.Font.Underline = XLFontUnderlineValues.Single;
        indexSheet.Row(2).Height = 20;

        var headers = includeZipLinks ? uiLabels.DocIndexHeadersZip : uiLabels.DocIndexHeadersXlsx;
        var widths = includeZipLinks
            ? new double[] { 6, 34, 16, 30, 12, 12, 32, 24, 24 }
            : new double[] { 6, 34, 16, 30, 12, 12, 32, 24 };

        for (var c = 0; c < headers.Length; c++)
        {
            indexSheet.Cell(4, c + 1).Value = headers[c];
            indexSheet.Column(c + 1).Width = widths[c];
        }
        var headerRange = indexSheet.Range(4, 1, 4, totalIndexCols);
        headerRange.Style.Font.Bold = true;
        headerRange.Style.Fill.BackgroundColor = XLColor.FromHtml("#D8EAEB");
        headerRange.Style.Font.FontColor = XLColor.FromHtml("#153A40");
        headerRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        headerRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        indexSheet.Row(4).Height = 24;

        var indexRow = 5;
        var docSeq = 1;
        var projectSeq = 1;

        foreach (var project in projectsWithDocs)
        {
            var projectDocs = docsByProject[project.Id];
            var folderSlug = $"{projectSeq:D2}_{SanitizeFileName(project.Name, 36)}";
            var usedZipNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            // Tạo sheet tài liệu phụ chính cho dự án nếu có ít nhất 1 tệp không phải Excel thuần
            // (hoặc luôn tạo 1 sheet tóm tắt minh chứng nếu có ảnh/Word/PDF/khác)
            var nonExcelDocs = projectDocs.Where(d => !IsExcelDoc(d)).ToList();
            var excelDocs = projectDocs.Where(IsExcelDoc).ToList();

            IXLWorksheet? projectSheet = null;
            var projectSheetRow = 1;
            string? firstSheetName = null;
            string? firstZipPath = null;

            if (nonExcelDocs.Count > 0)
            {
                var sheetPrefix = textResolver.LanguageMode == "ja" ? "資料" : "TL";
                var sheetName = MakeUniqueSheetName(workbook, $"{sheetPrefix}{projectSeq} {project.Name}");
                projectSheet = workbook.AddWorksheet(sheetName);
                firstSheetName = sheetName;
                InitProjectDocSheet(projectSheet, project, mainSheetName, projectFirstRowMap.GetValueOrDefault(project.Id, 1), textResolver);
                projectSheetRow = 5;
            }

            foreach (var doc in projectDocs)
            {
                var linkSummary = FormatLinks(doc, config, uiLabels, textResolver);
                var zipFileName = DeduplicateName(usedZipNames, SanitizeFileName(doc.FileName, 100));
                var zipRelPath = $"Tai-lieu/{folderSlug}/{zipFileName}";
                if (includeZipLinks)
                {
                    zipEntries.Add(new(zipRelPath, doc.Id));
                    firstZipPath ??= zipRelPath;
                }

                string? targetSheetName = null;
                var targetRow = 1;
                string viewLabel = "—";

                if (IsExcelDoc(doc))
                {
                    var copiedSheets = CopyExcelAttachment(workbook, doc, projectSeq, openDocumentStream, textResolver.LanguageMode);
                    if (copiedSheets.Count > 0)
                    {
                        targetSheetName = copiedSheets[0];
                        firstSheetName ??= targetSheetName;
                        viewLabel = copiedSheets.Count == 1
                            ? $"{L(textResolver.LanguageMode, "Sheet", "シート", "Sheet")}: {copiedSheets[0]}"
                            : $"{copiedSheets.Count} {L(textResolver.LanguageMode, "sheet", "シート", "sheet")} ({copiedSheets[0]}...)";
                    }
                    else
                    {
                        viewLabel = L(textResolver.LanguageMode, "Không đọc được tệp .xlsx", ".xlsxファイルを読み込めません", "Không đọc được / 読込不可");
                    }
                }
                else if (projectSheet != null)
                {
                    targetSheetName = projectSheet.Name;
                    targetRow = projectSheetRow;
                    if (IsEmbeddableImage(doc))
                    {
                        projectSheetRow = AppendImageSection(projectSheet, projectSheetRow, doc, linkSummary, includeZipLinks ? $"Tai-lieu/{folderSlug}/" : null, openDocumentStream, textResolver.LanguageMode);
                        viewLabel = $"{L(textResolver.LanguageMode, "Ảnh", "画像", "Ảnh/画像")} ({projectSheet.Name})";
                    }
                    else if (IsWordDoc(doc))
                    {
                        projectSheetRow = AppendWordSection(projectSheet, projectSheetRow, doc, linkSummary, includeZipLinks ? zipRelPath : null, openDocumentStream, textResolver.LanguageMode);
                        viewLabel = $"{L(textResolver.LanguageMode, "Nội dung Word", "Word内容", "Word")} ({projectSheet.Name})";
                    }
                    else
                    {
                        projectSheetRow = AppendGenericFileSection(projectSheet, projectSheetRow, doc, linkSummary, includeZipLinks ? zipRelPath : null, textResolver.LanguageMode);
                        viewLabel = includeZipLinks
                            ? L(textResolver.LanguageMode, "Xem danh sách & mở ZIP", "一覧表示・ZIPを開く", "Xem / ZIP")
                            : L(textResolver.LanguageMode, "Chỉ liệt kê (tải ZIP để xem)", "一覧のみ（ZIPで閲覧）", "Chỉ liệt kê / 一覧のみ");
                    }
                }

                // Ghi dòng vào sheet Danh mục tài liệu
                indexSheet.Cell(indexRow, 1).Value = docSeq;
                indexSheet.Cell(indexRow, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                indexSheet.Cell(indexRow, 2).Value = project.Name;
                if (projectFirstRowMap.TryGetValue(project.Id, out var projRow))
                {
                    indexSheet.Cell(indexRow, 2).SetHyperlink(new XLHyperlink($"{ExcelCellRegistry.QuoteSheetName(mainSheetName)}!A{projRow}"));
                    indexSheet.Cell(indexRow, 2).Style.Font.FontColor = XLColor.FromHtml("#0B6E75");
                }
                indexSheet.Cell(indexRow, 3).Value = project.Department != null
                    ? textResolver.Resolve("ProjectCatalogItem", project.Department.Id, "label", project.Department.Label, bilingualInline: true)
                    : "";
                indexSheet.Cell(indexRow, 4).Value = doc.FileName;
                indexSheet.Cell(indexRow, 5).Value = FriendlyFormat(doc, textResolver.LanguageMode);
                indexSheet.Cell(indexRow, 5).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                indexSheet.Cell(indexRow, 6).Value = FormatFileSize(doc.Size);
                indexSheet.Cell(indexRow, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
                indexSheet.Cell(indexRow, 7).Value = linkSummary;
                indexSheet.Cell(indexRow, 7).Style.Alignment.WrapText = true;

                indexSheet.Cell(indexRow, 8).Value = viewLabel;
                if (targetSheetName != null)
                {
                    indexSheet.Cell(indexRow, 8).SetHyperlink(new XLHyperlink($"{ExcelCellRegistry.QuoteSheetName(targetSheetName)}!A{targetRow}"));
                    indexSheet.Cell(indexRow, 8).Style.Font.FontColor = XLColor.FromHtml("#0B6E75");
                    indexSheet.Cell(indexRow, 8).Style.Font.Underline = XLFontUnderlineValues.Single;
                }

                var zipFolderRelPath = $"Tai-lieu/{folderSlug}/";
                var isImageDoc = doc.ContentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase);
                var openLinkPath = isImageDoc ? zipFolderRelPath : zipRelPath;
                if (includeZipLinks)
                {
                    indexSheet.Cell(indexRow, 9).Value = isImageDoc
                        ? L(textResolver.LanguageMode, "Mở thư mục ảnh", "画像フォルダを開く", "Mở thư mục ảnh / フォルダ")
                        : L(textResolver.LanguageMode, "Mở tệp gốc", "元ファイルを開く", "Mở tệp gốc / 開く");
                    indexSheet.Cell(indexRow, 9).SetHyperlink(new XLHyperlink(new Uri(openLinkPath, UriKind.Relative)));
                    indexSheet.Cell(indexRow, 9).Style.Font.FontColor = XLColor.FromHtml("#1D4ED8");
                    indexSheet.Cell(indexRow, 9).Style.Font.Underline = XLFontUnderlineValues.Single;
                }

                indexRow++;
                docSeq++;
            }

            result[project.Id] = new(projectDocs.Count, firstSheetName, firstZipPath);
            projectSeq++;
        }

        if (indexRow > 5)
        {
            var tableRange = indexSheet.Range(4, 1, indexRow - 1, totalIndexCols);
            tableRange.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
            tableRange.Style.Border.InsideBorder = XLBorderStyleValues.Thin;
            tableRange.Style.Border.OutsideBorderColor = XLColor.FromHtml("#CBD5E1");
            tableRange.Style.Border.InsideBorderColor = XLColor.FromHtml("#CBD5E1");
            tableRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        }
        indexSheet.SheetView.Freeze(4, 0);

        return result;
    }

    public static byte[] PackageZip(
        string workbookFileName,
        byte[] workbookBytes,
        IReadOnlyList<ZipAttachmentEntry> zipEntries,
        Func<Guid, Stream?> openDocumentStream)
    {
        using var zipStream = new MemoryStream();
        using (var archive = new ZipArchive(zipStream, ZipArchiveMode.Create, leaveOpen: true))
        {
            var wbEntry = archive.CreateEntry(workbookFileName, CompressionLevel.Optimal);
            using (var entryStream = wbEntry.Open())
                entryStream.Write(workbookBytes, 0, workbookBytes.Length);

            foreach (var item in zipEntries)
            {
                using var source = openDocumentStream(item.DocumentId);
                if (source == null) continue;
                var fileEntry = archive.CreateEntry(item.EntryPath, CompressionLevel.Optimal);
                using var target = fileEntry.Open();
                source.CopyTo(target);
            }
        }
        return zipStream.ToArray();
    }

    private static string L(string lang, string vi, string ja, string? viJa = null) => lang switch
    {
        "ja" => ja,
        "vi-ja" => viJa ?? $"{vi} / {ja}",
        _ => vi
    };

    private static void InitProjectDocSheet(IXLWorksheet ws, Project project, string mainSheetName, int projectRow, KkvTextResolver textResolver)
    {
        var lang = textResolver.LanguageMode;
        ws.Style.Font.FontName = "Arial";
        ws.Style.Font.FontSize = 10;
        ws.Column(1).Width = 4;
        ws.Column(2).Width = 28;
        ws.Column(3).Width = 28;
        ws.Column(4).Width = 28;
        ws.Column(5).Width = 28;
        ws.Column(6).Width = 28;

        ws.Range(1, 1, 1, 6).Merge();
        ws.Cell(1, 1).Value = $"{L(lang, "TÀI LIỆU MINH CHỨNG", "添付資料・エビデンス", "TÀI LIỆU MINH CHỨNG / 添付資料")}: {project.Name}";
        ws.Cell(1, 1).Style.Font.Bold = true;
        ws.Cell(1, 1).Style.Font.FontSize = 13;
        ws.Cell(1, 1).Style.Font.FontColor = XLColor.FromHtml("#0F3D44");
        ws.Row(1).Height = 26;

        var deptLabel = project.Department != null
            ? textResolver.Resolve("ProjectCatalogItem", project.Department.Id, "label", project.Department.Label, bilingualInline: true)
            : "—";
        ws.Range(2, 1, 2, 6).Merge();
        ws.Cell(2, 1).Value = $"{L(lang, "Bộ phận", "部署")}: {deptLabel}  |  {L(lang, "Sản phẩm/Thiết bị", "実施する製品/設備等")}: {project.TargetName}";
        ws.Cell(2, 1).Style.Font.FontColor = XLColor.FromHtml("#475569");
        ws.Row(2).Height = 20;

        ws.Cell(3, 1).Value = L(lang, "← Quay lại dự án trong Bảng tổng hợp", "← 集計表のプロジェクトへ戻る");
        ws.Cell(3, 1).SetHyperlink(new XLHyperlink($"{ExcelCellRegistry.QuoteSheetName(mainSheetName)}!A{projectRow}"));
        ws.Cell(3, 1).Style.Font.FontColor = XLColor.FromHtml("#0B6E75");
        ws.Cell(3, 1).Style.Font.Underline = XLFontUnderlineValues.Single;
        ws.Row(3).Height = 20;
    }

    private static int AppendImageSection(
        IXLWorksheet ws,
        int startRow,
        ProjectDocument doc,
        string linkSummary,
        string? zipRelPath,
        Func<Guid, Stream?> openDocumentStream,
        string lang)
    {
        var row = WriteDocBanner(ws, startRow, $"[{L(lang, "Ảnh", "画像", "Ảnh/画像")}] {doc.FileName}", linkSummary, FormatFileSize(doc.Size), zipRelPath, lang);
        try
        {
            using var rawStream = openDocumentStream(doc.Id);
            if (rawStream == null)
            {
                ws.Cell(row, 2).Value = L(lang, "(Không tìm thấy tệp ảnh trên máy chủ)", "（サーバー上に画像ファイルが見つかりません）");
                return row + 2;
            }
            using var mem = new MemoryStream();
            rawStream.CopyTo(mem);
            mem.Position = 0;

            var pic = ws.AddPicture(mem).MoveTo(ws.Cell(row, 2));
            var scaleW = pic.OriginalWidth > 0 ? MaxPictureWidthPx / pic.OriginalWidth : 1.0;
            var scaleH = pic.OriginalHeight > 0 ? MaxPictureHeightPx / pic.OriginalHeight : 1.0;
            var scale = Math.Min(1.0, Math.Min(scaleW, scaleH));
            if (scale < 1.0 && scale > 0.05) pic.Scale(scale);

            var displayHeightPx = Math.Max(80, pic.Height);
            var rowsSpanned = (int)Math.Ceiling(displayHeightPx / (DefaultRowHeightPt * 96.0 / 72.0)) + 2;
            return row + rowsSpanned;
        }
        catch
        {
            ws.Cell(row, 2).Value = L(lang, "(Không thể nhúng trực tiếp định dạng ảnh này vào Excel)", "（この画像形式はExcelへ直接埋め込めません）");
            return row + 2;
        }
    }

    private static int AppendWordSection(
        IXLWorksheet ws,
        int startRow,
        ProjectDocument doc,
        string linkSummary,
        string? zipRelPath,
        Func<Guid, Stream?> openDocumentStream,
        string lang)
    {
        var row = WriteDocBanner(ws, startRow, $"[Word] {doc.FileName}", linkSummary, FormatFileSize(doc.Size), zipRelPath, lang);
        try
        {
            using var rawStream = openDocumentStream(doc.Id);
            if (rawStream == null)
            {
                ws.Cell(row, 2).Value = L(lang, "(Không tìm thấy tệp Word trên máy chủ)", "（サーバー上にWordファイルが見つかりません）");
                return row + 2;
            }
            using var mem = new MemoryStream();
            rawStream.CopyTo(mem);
            mem.Position = 0;

            var blocks = ProjectDocumentPreviews.ReadWord(mem);
            var lineCount = 0;
            foreach (var block in blocks)
            {
                if (lineCount > 300)
                {
                    ws.Cell(row, 2).Value = L(lang, "... (Nội dung còn tiếp — mở tệp Word gốc để xem đầy đủ)", "...（以降省略 — 元のWordファイルを開いてご確認ください）");
                    ws.Cell(row, 2).Style.Font.Italic = true;
                    row++;
                    break;
                }
                if (block.Kind == "table" && block.Rows != null)
                {
                    foreach (var tRow in block.Rows)
                    {
                        var colIdx = 2;
                        foreach (var tCell in tRow)
                        {
                            var text = string.Join("\n", tCell.Select(FlattenBlockText).Where(s => !string.IsNullOrWhiteSpace(s)));
                            var cell = ws.Cell(row, colIdx);
                            cell.Value = text;
                            cell.Style.Alignment.WrapText = true;
                            cell.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
                            cell.Style.Border.OutsideBorderColor = XLColor.FromHtml("#CBD5E1");
                            colIdx++;
                        }
                        row++;
                        lineCount++;
                    }
                    row++;
                    continue;
                }

                var paraText = FlattenBlockText(block);
                if (!string.IsNullOrWhiteSpace(paraText))
                {
                    ws.Range(row, 2, row, 6).Merge();
                    var cell = ws.Cell(row, 2);
                    cell.Value = paraText;
                    cell.Style.Alignment.WrapText = true;
                    if (block.Kind is "heading" or "subheading")
                    {
                        cell.Style.Font.Bold = true;
                        if (block.Kind == "heading") cell.Style.Font.FontSize = 11;
                    }
                    row++;
                    lineCount++;
                }

                // Nhúng ảnh nằm trong tài liệu Word
                foreach (var imgId in (block.Runs ?? []).Select(r => r.ImageId).Where(id => !string.IsNullOrEmpty(id)))
                {
                    mem.Position = 0;
                    var img = ProjectDocumentPreviews.ReadWordImage(mem, imgId!);
                    if (img == null || img.Value.ContentType == "image/webp") continue;
                    try
                    {
                        using var imgStream = new MemoryStream(img.Value.Bytes);
                        var pic = ws.AddPicture(imgStream).MoveTo(ws.Cell(row, 2));
                        var scaleW = pic.OriginalWidth > 0 ? MaxPictureWidthPx / pic.OriginalWidth : 1.0;
                        var scaleH = pic.OriginalHeight > 0 ? MaxPictureHeightPx / pic.OriginalHeight : 1.0;
                        var scale = Math.Min(1.0, Math.Min(scaleW, scaleH));
                        if (scale < 1.0 && scale > 0.05) pic.Scale(scale);
                        var rowsSpanned = (int)Math.Ceiling(Math.Max(80, pic.Height) / (DefaultRowHeightPt * 96.0 / 72.0)) + 1;
                        row += rowsSpanned;
                    }
                    catch { /* Bỏ qua ảnh lỗi trong Word để không gián đoạn xuất */ }
                }
            }
            return row + 1;
        }
        catch
        {
            ws.Cell(row, 2).Value = L(lang, "(Không đọc được nội dung tệp Word — vui lòng mở tệp gốc)", "（Wordファイルの内容を読み込めませんでした — 元ファイルを開いてください）");
            return row + 2;
        }
    }

    private static int AppendGenericFileSection(
        IXLWorksheet ws,
        int startRow,
        ProjectDocument doc,
        string linkSummary,
        string? zipRelPath,
        string lang)
    {
        var row = WriteDocBanner(ws, startRow, $"[{FriendlyFormat(doc, lang)}] {doc.FileName}", linkSummary, FormatFileSize(doc.Size), zipRelPath, lang);
        ws.Range(row, 2, row, 6).Merge();
        if (zipRelPath != null)
        {
            ws.Cell(row, 2).Value = L(lang,
                $"Tệp gốc được đính kèm trong gói ZIP tại: {zipRelPath} (bấm vào liên kết trên tiêu đề để mở)",
                $"元ファイルはZIPパッケージ内に同梱されています: {zipRelPath}（右上のリンクから開けます）");
            ws.Cell(row, 2).Style.Font.FontColor = XLColor.FromHtml("#1E40AF");
        }
        else
        {
            ws.Cell(row, 2).Value = L(lang,
                "Định dạng tệp này không thể hiển thị trực tiếp bên trong trang tính Excel. Hãy xuất chế độ “Gói đầy đủ (.zip)” để tải kèm tệp gốc.",
                "このファイル形式はExcelシート内に直接表示できません。「完全パッケージ (.zip)」で出力して元ファイルをご確認ください。");
            ws.Cell(row, 2).Style.Font.Italic = true;
            ws.Cell(row, 2).Style.Font.FontColor = XLColor.FromHtml("#64748B");
        }
        return row + 2;
    }

    private static int WriteDocBanner(IXLWorksheet ws, int row, string title, string linkSummary, string sizeText, string? zipRelPath, string lang)
    {
        ws.Range(row, 2, row, 5).Merge();
        ws.Cell(row, 2).Value = $"{title}  ({sizeText})";
        ws.Cell(row, 2).Style.Font.Bold = true;
        ws.Cell(row, 2).Style.Fill.BackgroundColor = XLColor.FromHtml("#EAF3F4");
        ws.Cell(row, 2).Style.Font.FontColor = XLColor.FromHtml("#153A40");
        if (zipRelPath != null)
        {
            var isFolder = zipRelPath.EndsWith("/", StringComparison.Ordinal);
            ws.Cell(row, 6).Value = isFolder
                ? L(lang, "Mở thư mục ảnh ↗", "画像フォルダを開く ↗", "Mở thư mục / フォルダ ↗")
                : L(lang, "Mở tệp gốc ↗", "元ファイルを開く ↗", "Mở tệp gốc / 開く ↗");
            ws.Cell(row, 6).SetHyperlink(new XLHyperlink(new Uri(zipRelPath, UriKind.Relative)));
            ws.Cell(row, 6).Style.Font.Bold = true;
            ws.Cell(row, 6).Style.Font.FontColor = XLColor.FromHtml("#1D4ED8");
            ws.Cell(row, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 6).Style.Fill.BackgroundColor = XLColor.FromHtml("#EAF3F4");
        }
        else
        {
            ws.Cell(row, 6).Style.Fill.BackgroundColor = XLColor.FromHtml("#EAF3F4");
        }
        ws.Row(row).Height = 22;

        ws.Range(row + 1, 2, row + 1, 6).Merge();
        ws.Cell(row + 1, 2).Value = $"{L(lang, "Vị trí gắn", "添付箇所")}: {linkSummary}";
        ws.Cell(row + 1, 2).Style.Font.FontSize = 9;
        ws.Cell(row + 1, 2).Style.Font.FontColor = XLColor.FromHtml("#475569");
        ws.Row(row + 1).Height = 18;
        return row + 2;
    }

    private static List<string> CopyExcelAttachment(
        XLWorkbook targetWorkbook,
        ProjectDocument doc,
        int projectSeq,
        Func<Guid, Stream?> openDocumentStream,
        string lang)
    {
        var addedSheets = new List<string>();
        try
        {
            using var rawStream = openDocumentStream(doc.Id);
            if (rawStream == null) return addedSheets;
            using var mem = new MemoryStream();
            rawStream.CopyTo(mem);
            mem.Position = 0;

            using var srcWb = new XLWorkbook(mem);
            var visibleSheets = srcWb.Worksheets
                .Where(s => s.Visibility == XLWorksheetVisibility.Visible)
                .Take(MaxCopiedSheetsPerWorkbook)
                .ToList();

            var sheetPrefix = lang == "ja" ? "資料" : "TL";
            foreach (var srcSheet in visibleSheets)
            {
                var preferred = $"{sheetPrefix}{projectSeq} {srcSheet.Name}";
                var newName = MakeUniqueSheetName(targetWorkbook, preferred);
                var dstSheet = targetWorkbook.AddWorksheet(newName);

                var lastRow = Math.Min(MaxCopiedRowsPerSheet, srcSheet.LastRowUsed(XLCellsUsedOptions.Contents)?.RowNumber() ?? 1);
                var lastCol = Math.Min(MaxCopiedColsPerSheet, srcSheet.LastColumnUsed(XLCellsUsedOptions.Contents)?.ColumnNumber() ?? 1);

                for (var c = 1; c <= lastCol; c++)
                {
                    var w = srcSheet.Column(c).Width;
                    if (w > 0) dstSheet.Column(c).Width = Math.Clamp(w, 2, 80);
                    if (srcSheet.Column(c).IsHidden) dstSheet.Column(c).Hide();
                }

                for (var r = 1; r <= lastRow; r++)
                {
                    var srcRow = srcSheet.Row(r);
                    if (srcRow.Height > 0) dstSheet.Row(r).Height = Math.Clamp(srcRow.Height, 8, 250);
                    if (srcRow.IsHidden) dstSheet.Row(r).Hide();
                }

                foreach (var srcCell in srcSheet.CellsUsed(XLCellsUsedOptions.AllContents))
                {
                    var r = srcCell.Address.RowNumber;
                    var c = srcCell.Address.ColumnNumber;
                    if (r > lastRow || c > lastCol) continue;
                    var dstCell = dstSheet.Cell(r, c);

                    if (srcCell.HasFormula)
                    {
                        var formula = srcCell.FormulaA1;
                        // Tránh lỗi #REF! / #VALUE! do công thức trỏ ra file Excel ngoài ([1]Sheet!A1)
                        // hoặc tham chiếu tới tên sheet cũ không đổi tên an toàn
                        if (string.IsNullOrWhiteSpace(formula) || ExternalWorkbookRefRegex.IsMatch(formula) || formula.Contains('!'))
                            dstCell.Value = srcCell.CachedValue;
                        else
                            dstCell.FormulaA1 = formula;
                    }
                    else
                    {
                        dstCell.Value = srcCell.Value;
                    }

                    CopyBasicStyle(srcCell.Style, dstCell.Style);
                }

                foreach (var merge in srcSheet.MergedRanges)
                {
                    var first = merge.RangeAddress.FirstAddress;
                    var last = merge.RangeAddress.LastAddress;
                    if (last.RowNumber <= lastRow && last.ColumnNumber <= lastCol)
                        dstSheet.Range(first.RowNumber, first.ColumnNumber, last.RowNumber, last.ColumnNumber).Merge();
                }

                // Sao chép ảnh đính kèm bên trong sheet Excel nguồn (nếu có)
                foreach (var pic in srcSheet.Pictures.Take(40))
                {
                    try
                    {
                        using var pStream = new MemoryStream();
                        pic.ImageStream.Position = 0;
                        pic.ImageStream.CopyTo(pStream);
                        pStream.Position = 0;
                        var anchorRow = Math.Clamp(pic.TopLeftCell?.Address.RowNumber ?? 1, 1, MaxCopiedRowsPerSheet);
                        var anchorCol = Math.Clamp(pic.TopLeftCell?.Address.ColumnNumber ?? 1, 1, MaxCopiedColsPerSheet);
                        var added = dstSheet.AddPicture(pStream).MoveTo(dstSheet.Cell(anchorRow, anchorCol));
                        if (pic.Width > 0 && pic.Height > 0) added.WithSize(pic.Width, pic.Height);
                    }
                    catch { /* Bỏ qua ảnh không tương thích (VD: EMF/WDP) để không làm lỗi workbook */ }
                }

                addedSheets.Add(newName);
            }
        }
        catch { /* Bỏ qua tệp Excel nguồn hỏng để không chặn xuất toàn báo cáo */ }

        return addedSheets;
    }

    private static void CopyBasicStyle(IXLStyle src, IXLStyle dst)
    {
        try
        {
            dst.Font.Bold = src.Font.Bold;
            dst.Font.Italic = src.Font.Italic;
            dst.Font.FontSize = src.Font.FontSize > 0 ? src.Font.FontSize : 10;
            if (!string.IsNullOrWhiteSpace(src.Font.FontName)) dst.Font.FontName = src.Font.FontName;
            if (src.Font.FontColor.ColorType == XLColorType.Color) dst.Font.FontColor = src.Font.FontColor;
            if (src.Fill.PatternType == XLFillPatternValues.Solid && src.Fill.BackgroundColor.ColorType == XLColorType.Color)
                dst.Fill.BackgroundColor = src.Fill.BackgroundColor;
            dst.Alignment.Horizontal = src.Alignment.Horizontal;
            dst.Alignment.Vertical = src.Alignment.Vertical;
            dst.Alignment.WrapText = src.Alignment.WrapText;
            if (!string.IsNullOrWhiteSpace(src.NumberFormat.Format))
                dst.NumberFormat.Format = src.NumberFormat.Format;
            dst.Border.TopBorder = src.Border.TopBorder;
            dst.Border.BottomBorder = src.Border.BottomBorder;
            dst.Border.LeftBorder = src.Border.LeftBorder;
            dst.Border.RightBorder = src.Border.RightBorder;
        }
        catch { /* Bỏ qua style đặc thù nếu không copy được */ }
    }

    private static string FlattenBlockText(WordPreviewBlock block) =>
        string.Concat((block.Runs ?? []).Select(r => r.Text ?? "")).Trim();

    private static string FormatLinks(ProjectDocument doc, ConfigurationDocument config, ExcelUiLabels uiLabels, KkvTextResolver textResolver)
    {
        if (doc.Links.Count == 0)
            return textResolver.LanguageMode == "ja" ? "プロジェクト共通資料" : textResolver.LanguageMode == "vi-ja" ? "Tài liệu chung / 共通資料" : "Tài liệu chung dự án";
        var fieldLabels = config.FieldDefinitions.ToDictionary(
            f => f.Id,
            f => textResolver.Resolve("FieldDefinition", f.Id, "label", f.Label, bilingualInline: true));
        var colLabels = config.MonthlyColumns.ToDictionary(
            c => c.Id,
            c => textResolver.Resolve("MonthlyColumn", c.Id, "label", c.Label, bilingualInline: true));
        var parts = doc.Links.Select(link =>
        {
            var fName = fieldLabels.GetValueOrDefault(link.FieldId, link.FieldId);
            if (link.Month == null) return fName;
            var cName = link.ColumnId != null ? colLabels.GetValueOrDefault(link.ColumnId, link.ColumnId) : null;
            var mText = uiLabels.FormatMonth(link.Month.Value);
            return cName != null ? $"{fName} · {mText} · {cName}" : $"{fName} · {mText}";
        });
        return string.Join("; ", parts);
    }

    private static bool IsExcelDoc(ProjectDocument doc) =>
        doc.ContentType == ProjectDocumentStorage.ExcelType ||
        doc.FileName.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase);

    private static bool IsWordDoc(ProjectDocument doc) =>
        doc.ContentType == ProjectDocumentStorage.WordType ||
        doc.FileName.EndsWith(".docx", StringComparison.OrdinalIgnoreCase);

    private static bool IsEmbeddableImage(ProjectDocument doc) =>
        doc.ContentType is "image/png" or "image/jpeg" or "image/gif";

    private static string FriendlyFormat(ProjectDocument doc, string lang) => doc.ContentType switch
    {
        ProjectDocumentStorage.ExcelType => "Excel",
        ProjectDocumentStorage.WordType => "Word",
        "application/pdf" => "PDF",
        "image/png" or "image/jpeg" or "image/gif" or "image/webp" => L(lang, "Ảnh", "画像", "Ảnh/画像"),
        _ => Path.GetExtension(doc.FileName).TrimStart('.').ToUpperInvariant() is { Length: > 0 } ext ? ext : L(lang, "Tệp", "ファイル", "Tệp/ファイル")
    };

    private static string FormatFileSize(long bytes) => bytes switch
    {
        < 1024 => $"{bytes} B",
        < 1024 * 1024 => $"{bytes / 1024.0:0.0} KB",
        _ => $"{bytes / (1024.0 * 1024.0):0.00} MB"
    };

    public static string MakeUniqueSheetName(XLWorkbook workbook, string preferred)
    {
        var cleaned = new string(preferred.Select(ch => InvalidSheetChars.Contains(ch) ? ' ' : ch).ToArray()).Trim().Trim('\'');
        cleaned = Regex.Replace(cleaned, @"\s+", " ");
        if (string.IsNullOrWhiteSpace(cleaned)) cleaned = "Sheet";
        if (cleaned.Length > 31) cleaned = cleaned[..31].TrimEnd().TrimEnd('\'');

        var existing = workbook.Worksheets.Select(w => w.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        if (!existing.Contains(cleaned)) return cleaned;

        for (var i = 2; i < 1000; i++)
        {
            var suffix = $" ({i})";
            var maxBase = Math.Max(1, 31 - suffix.Length);
            var candidate = (cleaned.Length > maxBase ? cleaned[..maxBase].TrimEnd().TrimEnd('\'') : cleaned) + suffix;
            if (!existing.Contains(candidate)) return candidate;
        }
        return "Sheet" + Guid.NewGuid().ToString("N")[..6];
    }

    private static string SanitizeFileName(string name, int maxLength)
    {
        // Chuẩn hóa tên tệp/thư mục trong ZIP về ASCII thuần (loại bỏ dấu tiếng Việt, khoảng trắng,
        // ký tự '#', '%', '?', '&'...) để Excel & Windows Photos mở hyperlink tương đối ổn định 100%.
        var decomposed = (name ?? "")
            .Replace('đ', 'd')
            .Replace('Đ', 'D')
            .Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(decomposed.Length);
        foreach (var ch in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) == UnicodeCategory.NonSpacingMark) continue;
            var safe = (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch is '.' or '-' or '_';
            sb.Append(safe ? ch : '_');
        }
        var cleaned = Regex.Replace(sb.ToString(), @"_+", "_").Trim('_', '.', ' ');
        if (string.IsNullOrWhiteSpace(cleaned)) cleaned = "file";
        if (cleaned.Length <= maxLength) return cleaned;
        var ext = Path.GetExtension(cleaned);
        var stem = Path.GetFileNameWithoutExtension(cleaned);
        var keep = Math.Max(1, maxLength - ext.Length);
        return (stem.Length > keep ? stem[..keep].TrimEnd('_', ' ') : stem) + ext;
    }

    private static string DeduplicateName(HashSet<string> used, string fileName)
    {
        if (used.Add(fileName)) return fileName;
        var ext = Path.GetExtension(fileName);
        var stem = Path.GetFileNameWithoutExtension(fileName);
        for (var i = 2; i < 1000; i++)
        {
            var candidate = $"{stem}_{i}{ext}";
            if (used.Add(candidate)) return candidate;
        }
        return $"{stem}_{Guid.NewGuid():N}{ext}";
    }
}
