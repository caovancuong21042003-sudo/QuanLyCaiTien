using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations
{
    /// <inheritdoc />
    public partial class AddSummaryConfiguration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "SummaryInitialized",
                table: "ConfigurationRevisions",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "ColumnGroups",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Code = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    SortOrder = table.Column<double>(type: "float", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ColumnGroups", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "SummaryColumns",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Code = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    Role = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    Months = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    ColumnIds = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    SortOrder = table.Column<double>(type: "float", nullable: false),
                    Enabled = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SummaryColumns", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "SummaryMetrics",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Code = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    SemanticType = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    DisplayMode = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    DisplayPrecision = table.Column<int>(type: "int", nullable: true),
                    Prefix = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Suffix = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    SortOrder = table.Column<double>(type: "float", nullable: false),
                    Enabled = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SummaryMetrics", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "SummaryRows",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Code = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    ShowInMonthlyColumns = table.Column<bool>(type: "bit", nullable: false),
                    SummaryColumnIds = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    SortOrder = table.Column<double>(type: "float", nullable: false),
                    Enabled = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SummaryRows", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "SummaryProjectColumns",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Code = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    ParentId = table.Column<string>(type: "nvarchar(100)", nullable: true),
                    ColumnType = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    SortOrder = table.Column<double>(type: "float", nullable: false),
                    Width = table.Column<double>(type: "float", nullable: true),
                    Enabled = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SummaryProjectColumns", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SummaryProjectColumns_ColumnGroups_ParentId",
                        column: x => x.ParentId,
                        principalTable: "ColumnGroups",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "SummaryFormulas",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    TargetKind = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    SummaryId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    MetricId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    ColumnId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    Formula = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SummaryFormulas", x => x.Id);
                    table.CheckConstraint("CK_SummaryFormula_Target", "[TargetKind] IN ('row','column')");
                    table.ForeignKey(
                        name: "FK_SummaryFormulas_MonthlyColumns_ColumnId",
                        column: x => x.ColumnId,
                        principalTable: "MonthlyColumns",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_SummaryFormulas_SummaryMetrics_MetricId",
                        column: x => x.MetricId,
                        principalTable: "SummaryMetrics",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_SummaryColumns_Role",
                table: "SummaryColumns",
                column: "Role",
                unique: true,
                filter: "[Role] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_SummaryFormulas_ColumnId",
                table: "SummaryFormulas",
                column: "ColumnId");

            migrationBuilder.CreateIndex(
                name: "IX_SummaryFormulas_MetricId",
                table: "SummaryFormulas",
                column: "MetricId");

            migrationBuilder.CreateIndex(
                name: "IX_SummaryFormulas_TargetKind_SummaryId_MetricId_ColumnId",
                table: "SummaryFormulas",
                columns: new[] { "TargetKind", "SummaryId", "MetricId", "ColumnId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SummaryProjectColumns_ParentId",
                table: "SummaryProjectColumns",
                column: "ParentId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SummaryColumns");

            migrationBuilder.DropTable(
                name: "SummaryFormulas");

            migrationBuilder.DropTable(
                name: "SummaryProjectColumns");

            migrationBuilder.DropTable(
                name: "SummaryRows");

            migrationBuilder.DropTable(
                name: "SummaryMetrics");

            migrationBuilder.DropTable(
                name: "ColumnGroups");

            migrationBuilder.DropColumn(
                name: "SummaryInitialized",
                table: "ConfigurationRevisions");
        }
    }
}
