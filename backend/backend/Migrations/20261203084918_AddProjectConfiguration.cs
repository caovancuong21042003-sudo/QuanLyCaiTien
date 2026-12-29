using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations
{
    /// <inheritdoc />
    public partial class AddProjectConfiguration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ConfigurationRevisions",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    Version = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ConfigurationRevisions", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "FieldDefinitions",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Code = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    Scope = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    OwnerType = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    OwnerId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    DeletedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    ParentId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    ColumnType = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    SemanticType = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    DisplayMode = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    DisplayPrecision = table.Column<int>(type: "int", nullable: true),
                    InputMode = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    Prefix = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Suffix = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    RowIndex = table.Column<int>(type: "int", nullable: false),
                    SortOrder = table.Column<double>(type: "float", nullable: false),
                    FixedValue = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Formula = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ColumnFormulas = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ErrorPolicy = table.Column<string>(type: "nvarchar(max)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FieldDefinitions", x => x.Id);
                    table.CheckConstraint("CK_Fields_Owner", "([OwnerType] = 'project' AND [OwnerId] IS NOT NULL) OR ([OwnerType] IN ('library','system') AND [OwnerId] IS NULL)");
                    table.CheckConstraint("CK_Fields_Scope", "[Scope] IN ('project','monthly','calendar')");
                    table.ForeignKey(
                        name: "FK_FieldDefinitions_Projects_OwnerId",
                        column: x => x.OwnerId,
                        principalTable: "Projects",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "FieldTemplates",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    DisabledFormulaKeys = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FieldTemplates", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "ProjectFieldConfigs",
                columns: table => new
                {
                    ProjectId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    FieldId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    Visible = table.Column<bool>(type: "bit", nullable: true),
                    SortOrder = table.Column<double>(type: "float", nullable: true),
                    DisplayLabel = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    DisplaySuffix = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    SummaryProjectColumnId = table.Column<string>(type: "nvarchar(max)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProjectFieldConfigs", x => new { x.ProjectId, x.FieldId });
                    table.ForeignKey(
                        name: "FK_ProjectFieldConfigs_FieldDefinitions_FieldId",
                        column: x => x.FieldId,
                        principalTable: "FieldDefinitions",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ProjectFieldConfigs_Projects_ProjectId",
                        column: x => x.ProjectId,
                        principalTable: "Projects",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ProjectMonthlyFieldConfigs",
                columns: table => new
                {
                    ProjectId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    FieldId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    Visible = table.Column<bool>(type: "bit", nullable: true),
                    DisplayLabel = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    DisplaySuffix = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    AllowedColumnIds = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    SummaryMetricId = table.Column<string>(type: "nvarchar(max)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProjectMonthlyFieldConfigs", x => new { x.ProjectId, x.FieldId });
                    table.ForeignKey(
                        name: "FK_ProjectMonthlyFieldConfigs_FieldDefinitions_FieldId",
                        column: x => x.FieldId,
                        principalTable: "FieldDefinitions",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ProjectMonthlyFieldConfigs_Projects_ProjectId",
                        column: x => x.ProjectId,
                        principalTable: "Projects",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "MonthlyLayouts",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(220)", maxLength: 220, nullable: false),
                    ProjectId = table.Column<string>(type: "nvarchar(100)", nullable: true),
                    TemplateId = table.Column<string>(type: "nvarchar(100)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MonthlyLayouts", x => x.Id);
                    table.CheckConstraint("CK_Layouts_Owner", "([ProjectId] IS NOT NULL AND [TemplateId] IS NULL) OR ([ProjectId] IS NULL AND [TemplateId] IS NOT NULL)");
                    table.ForeignKey(
                        name: "FK_MonthlyLayouts_FieldTemplates_TemplateId",
                        column: x => x.TemplateId,
                        principalTable: "FieldTemplates",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_MonthlyLayouts_Projects_ProjectId",
                        column: x => x.ProjectId,
                        principalTable: "Projects",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "TemplateFormula",
                columns: table => new
                {
                    TemplateId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    ColumnKey = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    FieldId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    ColumnId = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Formula = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TemplateFormula", x => new { x.TemplateId, x.FieldId, x.ColumnKey });
                    table.ForeignKey(
                        name: "FK_TemplateFormula_FieldDefinitions_FieldId",
                        column: x => x.FieldId,
                        principalTable: "FieldDefinitions",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_TemplateFormula_FieldTemplates_TemplateId",
                        column: x => x.TemplateId,
                        principalTable: "FieldTemplates",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "TemplateMonthlyField",
                columns: table => new
                {
                    TemplateId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    FieldId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    DisplayLabel = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    DisplaySuffix = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    AllowedColumnIds = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    SummaryMetricId = table.Column<string>(type: "nvarchar(max)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TemplateMonthlyField", x => new { x.TemplateId, x.FieldId });
                    table.ForeignKey(
                        name: "FK_TemplateMonthlyField_FieldDefinitions_FieldId",
                        column: x => x.FieldId,
                        principalTable: "FieldDefinitions",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_TemplateMonthlyField_FieldTemplates_TemplateId",
                        column: x => x.TemplateId,
                        principalTable: "FieldTemplates",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "TemplateProjectField",
                columns: table => new
                {
                    TemplateId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    FieldId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    SortOrder = table.Column<double>(type: "float", nullable: true),
                    DisplayLabel = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    DisplaySuffix = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    SummaryProjectColumnId = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Visible = table.Column<bool>(type: "bit", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TemplateProjectField", x => new { x.TemplateId, x.FieldId });
                    table.ForeignKey(
                        name: "FK_TemplateProjectField_FieldDefinitions_FieldId",
                        column: x => x.FieldId,
                        principalTable: "FieldDefinitions",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_TemplateProjectField_FieldTemplates_TemplateId",
                        column: x => x.TemplateId,
                        principalTable: "FieldTemplates",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "LayoutRow",
                columns: table => new
                {
                    LayoutId = table.Column<string>(type: "nvarchar(220)", nullable: false),
                    Id = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    SortOrder = table.Column<double>(type: "float", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LayoutRow", x => new { x.LayoutId, x.Id });
                    table.ForeignKey(
                        name: "FK_LayoutRow_MonthlyLayouts_LayoutId",
                        column: x => x.LayoutId,
                        principalTable: "MonthlyLayouts",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "FieldPlacement",
                columns: table => new
                {
                    LayoutId = table.Column<string>(type: "nvarchar(220)", nullable: false),
                    FieldId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    RowId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    SortOrder = table.Column<double>(type: "float", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FieldPlacement", x => new { x.LayoutId, x.FieldId });
                    table.ForeignKey(
                        name: "FK_FieldPlacement_FieldDefinitions_FieldId",
                        column: x => x.FieldId,
                        principalTable: "FieldDefinitions",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_FieldPlacement_LayoutRow_LayoutId_RowId",
                        columns: x => new { x.LayoutId, x.RowId },
                        principalTable: "LayoutRow",
                        principalColumns: new[] { "LayoutId", "Id" });
                    table.ForeignKey(
                        name: "FK_FieldPlacement_MonthlyLayouts_LayoutId",
                        column: x => x.LayoutId,
                        principalTable: "MonthlyLayouts",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_Projects_TemplateId",
                table: "Projects",
                column: "TemplateId");

            migrationBuilder.CreateIndex(
                name: "IX_FieldDefinitions_OwnerId",
                table: "FieldDefinitions",
                column: "OwnerId");

            migrationBuilder.CreateIndex(
                name: "IX_FieldPlacement_FieldId",
                table: "FieldPlacement",
                column: "FieldId");

            migrationBuilder.CreateIndex(
                name: "IX_FieldPlacement_LayoutId_RowId",
                table: "FieldPlacement",
                columns: new[] { "LayoutId", "RowId" });

            migrationBuilder.CreateIndex(
                name: "IX_MonthlyLayouts_ProjectId",
                table: "MonthlyLayouts",
                column: "ProjectId",
                unique: true,
                filter: "[ProjectId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_MonthlyLayouts_TemplateId",
                table: "MonthlyLayouts",
                column: "TemplateId",
                unique: true,
                filter: "[TemplateId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_ProjectFieldConfigs_FieldId",
                table: "ProjectFieldConfigs",
                column: "FieldId");

            migrationBuilder.CreateIndex(
                name: "IX_ProjectMonthlyFieldConfigs_FieldId",
                table: "ProjectMonthlyFieldConfigs",
                column: "FieldId");

            migrationBuilder.CreateIndex(
                name: "IX_TemplateFormula_FieldId",
                table: "TemplateFormula",
                column: "FieldId");

            migrationBuilder.CreateIndex(
                name: "IX_TemplateMonthlyField_FieldId",
                table: "TemplateMonthlyField",
                column: "FieldId");

            migrationBuilder.CreateIndex(
                name: "IX_TemplateProjectField_FieldId",
                table: "TemplateProjectField",
                column: "FieldId");

            // Giữ liên kết dự án của giai đoạn 1 trong lúc chạy seed cấu hình chính thức.
            migrationBuilder.Sql("""
                INSERT INTO FieldTemplates (Id, Label, Description, DisabledFormulaKeys)
                SELECT DISTINCT TemplateId, TemplateId, N'', N'[]'
                FROM Projects WHERE TemplateId IS NOT NULL;
                """);

            migrationBuilder.AddForeignKey(
                name: "FK_Projects_FieldTemplates_TemplateId",
                table: "Projects",
                column: "TemplateId",
                principalTable: "FieldTemplates",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Projects_FieldTemplates_TemplateId",
                table: "Projects");

            migrationBuilder.DropTable(
                name: "ConfigurationRevisions");

            migrationBuilder.DropTable(
                name: "FieldPlacement");

            migrationBuilder.DropTable(
                name: "ProjectFieldConfigs");

            migrationBuilder.DropTable(
                name: "ProjectMonthlyFieldConfigs");

            migrationBuilder.DropTable(
                name: "TemplateFormula");

            migrationBuilder.DropTable(
                name: "TemplateMonthlyField");

            migrationBuilder.DropTable(
                name: "TemplateProjectField");

            migrationBuilder.DropTable(
                name: "LayoutRow");

            migrationBuilder.DropTable(
                name: "FieldDefinitions");

            migrationBuilder.DropTable(
                name: "MonthlyLayouts");

            migrationBuilder.DropTable(
                name: "FieldTemplates");

            migrationBuilder.DropIndex(
                name: "IX_Projects_TemplateId",
                table: "Projects");
        }
    }
}
