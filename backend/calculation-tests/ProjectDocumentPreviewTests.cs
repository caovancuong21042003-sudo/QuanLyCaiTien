using System.Text;
using backend.Data;
using ClosedXML.Excel;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using Word = DocumentFormat.OpenXml.Wordprocessing;

internal static class ProjectDocumentPreviewTests
{
    public static int Run()
    {
        using var excel = new MemoryStream();
        using (var workbook = new XLWorkbook())
        {
            var sheet = workbook.AddWorksheet("Chi tiết");
            sheet.Column("A").Width = 23;
            sheet.Row(1).Height = 30;
            sheet.Row(10).Hide();
            sheet.Column("D").Hide();
            sheet.Cell("A1").Value = 2;
            sheet.Cell("B1").FormulaA1 = "A1+3";
            sheet.Cell("B1").Style.NumberFormat.Format = "0.00";
            var merged = sheet.Range("X59:Z62").Merge();
            sheet.Cell("X59").Value = "Nhóm tháng";
            merged.Style.Fill.BackgroundColor = XLColor.FromHtml("#DBEEF4");
            merged.Style.Font.Bold = true;
            merged.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            merged.Style.Alignment.WrapText = true;
            merged.Style.Border.OutsideBorder = XLBorderStyleValues.Double;
            sheet.Cell("Y75").Value = "Trang sau";
            workbook.AddWorksheet("Ẩn").Visibility = XLWorksheetVisibility.Hidden;
            workbook.SaveAs(excel, new SaveOptions { EvaluateFormulasBeforeSaving = true });
        }
        excel.Position = 0;
        Check(ProjectDocumentStorage.Inspect(excel, "proof.xlsx") == ProjectDocumentStorage.ExcelType, "detect xlsx");
        excel.Position = 0;
        var preview = ProjectDocumentPreviews.ReadWorkbook(excel, null, 1, 1);
        Check(preview.Sheets.SequenceEqual(["Chi tiết"]), "only visible worksheets");
        Check(preview.EndRow == ProjectDocumentPreviews.WorkbookRowsPerPage &&
            preview.EndColumn == ProjectDocumentPreviews.WorkbookColumnsPerPage, "bounded worksheet preview");
        Check(preview.Rows[0][1] is { Address: "B1", Formula: "=A1+3", Value: "5,00" }, "keep formula and format cached value");
        Check(preview.RowDimensions[0].Size == 40 && preview.ColumnDimensions[0].Size > preview.ColumnDimensions[1].Size,
            "preserve Excel row height and relative column width");
        Check(preview.RowDimensions.All(item => item.Index != 10) && preview.ColumnDimensions.All(item => item.Index != 4),
            "hidden layout slots are omitted without shifting addresses");
        var firstMerge = preview.Rows.SelectMany(items => items).Single(item => item.Address == "X59");
        Check(firstMerge is { RowSpan: 2, ColumnSpan: 1, Value: "Nhóm tháng" } &&
            firstMerge.Style is { Fill: "#DBEEF4", Bold: true, Align: "center", Wrap: true, Top.Style: "double" },
            "merged headers are styled and clipped to the visible page");
        excel.Position = 0;
        var nextPage = ProjectDocumentPreviews.ReadWorkbook(excel, "Chi tiết", 61, 25);
        Check(nextPage.Rows[^1][0].Value == "Trang sau", "navigate to later cells");
        Check(nextPage.Rows[0].Single() is { Address: "X59", RowSpan: 2, ColumnSpan: 2 } && nextPage.Rows[1].Length == 0,
            "a merged cell whose anchor is on another page keeps its content and span");

        using var word = new MemoryStream();
        using (var package = WordprocessingDocument.Create(word, WordprocessingDocumentType.Document))
        {
            var part = package.AddMainDocumentPart();
            part.Document = new Word.Document(new Word.Body(
                new Word.Paragraph(new Word.Run(new Word.RunProperties(new Word.Bold()), new Word.Text("Minh chứng"))),
                new Word.Table(new Word.TableRow(new Word.TableCell(new Word.Paragraph(new Word.Run(new Word.Text("Số đo"))))))));
        }
        word.Position = 0;
        Check(ProjectDocumentStorage.Inspect(word, "proof.docx") == ProjectDocumentStorage.WordType, "detect docx");
        word.Position = 0;
        var blocks = ProjectDocumentPreviews.ReadWord(word);
        Check(blocks[0].Runs![0] is { Text: "Minh chứng", Bold: true }, "read Word text and style");
        Check(blocks[1].Rows![0][0][0].Runs![0].Text == "Số đo", "read Word tables");

        using var html = new MemoryStream(Encoding.UTF8.GetBytes("<script></script>"));
        Check(ProjectDocumentStorage.Inspect(html, "data.html") == ProjectDocumentStorage.DownloadType, "unknown content is download-only");
        try
        {
            ProjectDocumentStorage.Inspect(html, "fake.png");
            throw new Exception("Document preview accepted invalid image content");
        }
        catch (ConfigurationValidationException) { }
        Check(ProjectDocumentStorage.GetFileName(@"..\example.xlsx") == "example.xlsx", "file name excludes caller path");
        return 15;
    }

    private static void Check(bool value, string name)
    {
        if (!value) throw new Exception("Document preview: " + name);
    }
}
