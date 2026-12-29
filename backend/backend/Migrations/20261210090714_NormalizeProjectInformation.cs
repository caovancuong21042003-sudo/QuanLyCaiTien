using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations
{
    /// <inheritdoc />
    public partial class NormalizeProjectInformation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {

            migrationBuilder.RenameColumn(
                name: "ImprovementItem",
                table: "Projects",
                newName: "Name");

            migrationBuilder.RenameColumn(
                name: "Department",
                table: "Projects",
                newName: "TargetCode");

            migrationBuilder.RenameColumn(
                name: "AppliedTarget",
                table: "Projects",
                newName: "TargetName");

            migrationBuilder.AddColumn<string>(
                name: "CategoryId",
                table: "Projects",
                type: "nvarchar(100)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DepartmentId",
                table: "Projects",
                type: "nvarchar(100)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ImprovementItemId",
                table: "Projects",
                type: "nvarchar(100)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "StrategicMeasureId",
                table: "Projects",
                type: "nvarchar(100)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "TargetDetails",
                table: "Projects",
                type: "nvarchar(max)",
                maxLength: 8000,
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateTable(
                name: "ProjectCatalogItems",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Kind = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Code = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    Label = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    ParentId = table.Column<string>(type: "nvarchar(100)", nullable: true),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    Enabled = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProjectCatalogItems", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ProjectCatalogItems_ProjectCatalogItems_ParentId",
                        column: x => x.ParentId,
                        principalTable: "ProjectCatalogItems",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ProjectInformationFields",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: false),
                    Section = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    DisplayMode = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    Visible = table.Column<bool>(type: "bit", nullable: false),
                    Required = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProjectInformationFields", x => x.Id);
                });

            migrationBuilder.Sql("""
                SELECT [Id], CASE WHEN LTRIM(RTRIM([StrategicMeasure])) = N'' THEN N'Chưa phân loại' ELSE LTRIM(RTRIM([StrategicMeasure])) END AS Measure,
                    LTRIM(RTRIM([Name])) AS Item, LTRIM(RTRIM([TargetCode])) AS Department
                INTO #LegacyProjectInformation FROM Projects;
                INSERT ProjectCatalogItems (Id, Kind, Code, Label, ParentId, SortOrder, Enabled)
                    VALUES ('production', 'category', 'production', N'Khối sản xuất', NULL, 10, 1);
                INSERT ProjectCatalogItems (Id, Kind, Code, Label, ParentId, SortOrder, Enabled)
                    SELECT DISTINCT 'strategy-' + CONVERT(varchar(64), HASHBYTES('SHA2_256', Measure), 2), 'strategicMeasure',
                        'strategy-' + CONVERT(varchar(64), HASHBYTES('SHA2_256', Measure), 2), Measure, 'production', 10, 1 FROM #LegacyProjectInformation;
                INSERT ProjectCatalogItems (Id, Kind, Code, Label, ParentId, SortOrder, Enabled)
                    SELECT DISTINCT 'item-' + CONVERT(varchar(64), HASHBYTES('SHA2_256', Measure + N'|' + Item), 2), 'improvementItem',
                        'item-' + CONVERT(varchar(64), HASHBYTES('SHA2_256', Measure + N'|' + Item), 2), Item,
                        'strategy-' + CONVERT(varchar(64), HASHBYTES('SHA2_256', Measure), 2), 10, 1 FROM #LegacyProjectInformation WHERE Item <> N'';
                INSERT ProjectCatalogItems (Id, Kind, Code, Label, ParentId, SortOrder, Enabled)
                    SELECT DISTINCT 'department-' + CONVERT(varchar(64), HASHBYTES('SHA2_256', Department), 2), 'department',
                        'department-' + CONVERT(varchar(64), HASHBYTES('SHA2_256', Department), 2), Department, NULL, 10, 1 FROM #LegacyProjectInformation WHERE Department <> N'';
                UPDATE p SET CategoryId = 'production',
                    StrategicMeasureId = 'strategy-' + CONVERT(varchar(64), HASHBYTES('SHA2_256', l.Measure), 2),
                    ImprovementItemId = CASE WHEN l.Item = N'' THEN NULL ELSE 'item-' + CONVERT(varchar(64), HASHBYTES('SHA2_256', l.Measure + N'|' + l.Item), 2) END,
                    DepartmentId = CASE WHEN l.Department = N'' THEN NULL ELSE 'department-' + CONVERT(varchar(64), HASHBYTES('SHA2_256', l.Department), 2) END,
                    Name = LEFT(CASE WHEN l.Item = N'' THEN p.Code COLLATE DATABASE_DEFAULT ELSE l.Item END + CASE WHEN p.TargetName = N'' THEN N'' ELSE N' · ' + p.TargetName END, 1000), TargetCode = N''
                FROM Projects p JOIN #LegacyProjectInformation l ON l.Id = p.Id;
                DROP TABLE #LegacyProjectInformation;
                INSERT ProjectInformationFields (Id, Label, Section, DisplayMode, SortOrder, Visible, Required) VALUES
                    ('code', N'Mã dự án', 'classification', 'text', 10, 1, 1),
                    ('name', N'Tên dự án', 'classification', 'text', 20, 1, 1),
                    ('categoryId', N'Khối / nhóm', 'classification', 'select', 30, 1, 0),
                    ('strategicMeasureId', N'Định hướng trọng điểm', 'classification', 'select', 40, 1, 0),
                    ('improvementItemId', N'Hạng mục cải tiến', 'classification', 'select', 50, 1, 0),
                    ('departmentId', N'Bộ phận thực hiện', 'classification', 'select', 60, 1, 0),
                    ('owner', N'Người phụ trách', 'classification', 'text', 70, 1, 0),
                    ('deadline', N'Hạn hoàn thành', 'classification', 'date', 80, 1, 0),
                    ('startMonth', N'Tháng bắt đầu', 'classification', 'select', 90, 1, 1),
                    ('targetName', N'Sản phẩm / thiết bị / phạm vi áp dụng', 'target', 'multiline', 10, 1, 0),
                    ('targetCode', N'Mã sản phẩm / thiết bị', 'target', 'text', 20, 1, 0),
                    ('targetDetails', N'Thông tin áp dụng bổ sung', 'target', 'multiline', 30, 1, 0),
                    ('description', N'Nội dung cải tiến', 'description', 'richText', 10, 1, 0);
                UPDATE ChartDefinitions SET ProjectLabel = CASE ProjectLabel WHEN 'improvementItem' THEN 'name' WHEN 'codeAndItem' THEN 'codeAndName' ELSE ProjectLabel END;
                UPDATE ConfigurationRevisions SET UpdatedAt = SYSDATETIMEOFFSET();
                """);
            migrationBuilder.DropColumn(
                name: "StrategicMeasure",
                table: "Projects");

            migrationBuilder.CreateIndex(
                name: "IX_Projects_CategoryId",
                table: "Projects",
                column: "CategoryId");

            migrationBuilder.CreateIndex(
                name: "IX_Projects_DepartmentId",
                table: "Projects",
                column: "DepartmentId");

            migrationBuilder.CreateIndex(
                name: "IX_Projects_ImprovementItemId",
                table: "Projects",
                column: "ImprovementItemId");

            migrationBuilder.CreateIndex(
                name: "IX_Projects_StrategicMeasureId",
                table: "Projects",
                column: "StrategicMeasureId");

            migrationBuilder.CreateIndex(
                name: "IX_ProjectCatalogItems_Kind_Code",
                table: "ProjectCatalogItems",
                columns: new[] { "Kind", "Code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ProjectCatalogItems_ParentId",
                table: "ProjectCatalogItems",
                column: "ParentId");

            migrationBuilder.AddForeignKey(
                name: "FK_Projects_ProjectCatalogItems_CategoryId",
                table: "Projects",
                column: "CategoryId",
                principalTable: "ProjectCatalogItems",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_Projects_ProjectCatalogItems_DepartmentId",
                table: "Projects",
                column: "DepartmentId",
                principalTable: "ProjectCatalogItems",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_Projects_ProjectCatalogItems_ImprovementItemId",
                table: "Projects",
                column: "ImprovementItemId",
                principalTable: "ProjectCatalogItems",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_Projects_ProjectCatalogItems_StrategicMeasureId",
                table: "Projects",
                column: "StrategicMeasureId",
                principalTable: "ProjectCatalogItems",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "StrategicMeasure",
                table: "Projects",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: false,
                defaultValue: "");
            migrationBuilder.Sql("""
                UPDATE p SET StrategicMeasure = LEFT(COALESCE(s.Label, N''), 500), Name = COALESCE(i.Label, p.Name), TargetCode = LEFT(COALESCE(d.Label, N''), 300)
                FROM Projects p LEFT JOIN ProjectCatalogItems s ON s.Id = p.StrategicMeasureId
                    LEFT JOIN ProjectCatalogItems i ON i.Id = p.ImprovementItemId LEFT JOIN ProjectCatalogItems d ON d.Id = p.DepartmentId;
                UPDATE ChartDefinitions SET ProjectLabel = CASE ProjectLabel WHEN 'name' THEN 'improvementItem' WHEN 'codeAndName' THEN 'codeAndItem' ELSE ProjectLabel END;
                """);

            migrationBuilder.DropForeignKey(
                name: "FK_Projects_ProjectCatalogItems_CategoryId",
                table: "Projects");

            migrationBuilder.DropForeignKey(
                name: "FK_Projects_ProjectCatalogItems_DepartmentId",
                table: "Projects");

            migrationBuilder.DropForeignKey(
                name: "FK_Projects_ProjectCatalogItems_ImprovementItemId",
                table: "Projects");

            migrationBuilder.DropForeignKey(
                name: "FK_Projects_ProjectCatalogItems_StrategicMeasureId",
                table: "Projects");

            migrationBuilder.DropTable(
                name: "ProjectCatalogItems");

            migrationBuilder.DropTable(
                name: "ProjectInformationFields");

            migrationBuilder.DropIndex(
                name: "IX_Projects_CategoryId",
                table: "Projects");

            migrationBuilder.DropIndex(
                name: "IX_Projects_DepartmentId",
                table: "Projects");

            migrationBuilder.DropIndex(
                name: "IX_Projects_ImprovementItemId",
                table: "Projects");

            migrationBuilder.DropIndex(
                name: "IX_Projects_StrategicMeasureId",
                table: "Projects");

            migrationBuilder.DropColumn(
                name: "CategoryId",
                table: "Projects");

            migrationBuilder.DropColumn(
                name: "DepartmentId",
                table: "Projects");

            migrationBuilder.DropColumn(
                name: "ImprovementItemId",
                table: "Projects");

            migrationBuilder.DropColumn(
                name: "StrategicMeasureId",
                table: "Projects");

            migrationBuilder.DropColumn(
                name: "TargetDetails",
                table: "Projects");

            migrationBuilder.RenameColumn(
                name: "TargetName",
                table: "Projects",
                newName: "AppliedTarget");

            migrationBuilder.RenameColumn(
                name: "TargetCode",
                table: "Projects",
                newName: "Department");

            migrationBuilder.RenameColumn(
                name: "Name",
                table: "Projects",
                newName: "ImprovementItem");


        }
    }
}
