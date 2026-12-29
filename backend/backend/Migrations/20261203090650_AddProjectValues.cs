using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace backend.Migrations
{
    /// <inheritdoc />
    public partial class AddProjectValues : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "CalendarValues",
                columns: table => new
                {
                    FieldId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    Year = table.Column<int>(type: "int", nullable: false),
                    Month = table.Column<int>(type: "int", nullable: false),
                    Value = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CalendarValues", x => new { x.FieldId, x.Year, x.Month });
                    table.CheckConstraint("CK_CalendarValues_Month", "[Month] BETWEEN 1 AND 12");
                    table.ForeignKey(
                        name: "FK_CalendarValues_FieldDefinitions_FieldId",
                        column: x => x.FieldId,
                        principalTable: "FieldDefinitions",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "DataRevisions",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    Version = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DataRevisions", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "MonthlyColumns",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Role = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    Code = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: false),
                    SortOrder = table.Column<double>(type: "float", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MonthlyColumns", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "ProjectFormulaOverrides",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ProjectId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    FieldId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    Formula = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProjectFormulaOverrides", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ProjectFormulaOverrides_FieldDefinitions_FieldId",
                        column: x => x.FieldId,
                        principalTable: "FieldDefinitions",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ProjectFormulaOverrides_Projects_ProjectId",
                        column: x => x.ProjectId,
                        principalTable: "Projects",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ProjectValues",
                columns: table => new
                {
                    ProjectId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    FieldId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    Value = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProjectValues", x => new { x.ProjectId, x.FieldId });
                    table.ForeignKey(
                        name: "FK_ProjectValues_FieldDefinitions_FieldId",
                        column: x => x.FieldId,
                        principalTable: "FieldDefinitions",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ProjectValues_Projects_ProjectId",
                        column: x => x.ProjectId,
                        principalTable: "Projects",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "MonthlyFormulaOverrides",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ProjectId = table.Column<string>(type: "nvarchar(100)", nullable: true),
                    FieldId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    ColumnId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    Year = table.Column<int>(type: "int", nullable: false),
                    Months = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Formula = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MonthlyFormulaOverrides", x => x.Id);
                    table.ForeignKey(
                        name: "FK_MonthlyFormulaOverrides_FieldDefinitions_FieldId",
                        column: x => x.FieldId,
                        principalTable: "FieldDefinitions",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_MonthlyFormulaOverrides_MonthlyColumns_ColumnId",
                        column: x => x.ColumnId,
                        principalTable: "MonthlyColumns",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_MonthlyFormulaOverrides_Projects_ProjectId",
                        column: x => x.ProjectId,
                        principalTable: "Projects",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "MonthlyValues",
                columns: table => new
                {
                    ProjectId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    FieldId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    Year = table.Column<int>(type: "int", nullable: false),
                    Month = table.Column<int>(type: "int", nullable: false),
                    ColumnId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    Value = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MonthlyValues", x => new { x.ProjectId, x.FieldId, x.Year, x.Month, x.ColumnId });
                    table.CheckConstraint("CK_MonthlyValues_Month", "[Month] BETWEEN 1 AND 12");
                    table.ForeignKey(
                        name: "FK_MonthlyValues_FieldDefinitions_FieldId",
                        column: x => x.FieldId,
                        principalTable: "FieldDefinitions",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_MonthlyValues_MonthlyColumns_ColumnId",
                        column: x => x.ColumnId,
                        principalTable: "MonthlyColumns",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_MonthlyValues_Projects_ProjectId",
                        column: x => x.ProjectId,
                        principalTable: "Projects",
                        principalColumn: "Id");
                });

            migrationBuilder.InsertData(
                table: "MonthlyColumns",
                columns: new[] { "Id", "Code", "Label", "Role", "SortOrder" },
                values: new object[,]
                {
                    { "actual", "actual", "Thực tế", "actual", 20.0 },
                    { "plan", "plan", "Kế hoạch", "plan", 10.0 }
                });

            migrationBuilder.CreateIndex(
                name: "IX_MonthlyColumns_Role",
                table: "MonthlyColumns",
                column: "Role",
                unique: true,
                filter: "[Role] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_MonthlyFormulaOverrides_ColumnId",
                table: "MonthlyFormulaOverrides",
                column: "ColumnId");

            migrationBuilder.CreateIndex(
                name: "IX_MonthlyFormulaOverrides_FieldId",
                table: "MonthlyFormulaOverrides",
                column: "FieldId");

            migrationBuilder.CreateIndex(
                name: "IX_MonthlyFormulaOverrides_ProjectId",
                table: "MonthlyFormulaOverrides",
                column: "ProjectId");

            migrationBuilder.CreateIndex(
                name: "IX_MonthlyValues_ColumnId",
                table: "MonthlyValues",
                column: "ColumnId");

            migrationBuilder.CreateIndex(
                name: "IX_MonthlyValues_FieldId",
                table: "MonthlyValues",
                column: "FieldId");

            migrationBuilder.CreateIndex(
                name: "IX_ProjectFormulaOverrides_FieldId",
                table: "ProjectFormulaOverrides",
                column: "FieldId");

            migrationBuilder.CreateIndex(
                name: "IX_ProjectFormulaOverrides_ProjectId_FieldId",
                table: "ProjectFormulaOverrides",
                columns: new[] { "ProjectId", "FieldId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ProjectValues_FieldId",
                table: "ProjectValues",
                column: "FieldId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CalendarValues");

            migrationBuilder.DropTable(
                name: "DataRevisions");

            migrationBuilder.DropTable(
                name: "MonthlyFormulaOverrides");

            migrationBuilder.DropTable(
                name: "MonthlyValues");

            migrationBuilder.DropTable(
                name: "ProjectFormulaOverrides");

            migrationBuilder.DropTable(
                name: "ProjectValues");

            migrationBuilder.DropTable(
                name: "MonthlyColumns");
        }
    }
}
