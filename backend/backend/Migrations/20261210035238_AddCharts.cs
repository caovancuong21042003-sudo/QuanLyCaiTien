using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations
{
    /// <inheritdoc />
    public partial class AddCharts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "ChartsInitialized",
                table: "ConfigurationRevisions",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "ChartDefinitions",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: true),
                    DashboardScope = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CategoryAxis = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Presentation = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    FilterScope = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Size = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Height = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Orientation = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CategorySort = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ProjectLabel = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    TopN = table.Column<int>(type: "int", nullable: true),
                    GroupRemainder = table.Column<bool>(type: "bit", nullable: true),
                    ColumnMode = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    SortOrder = table.Column<double>(type: "float", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ChartDefinitions", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "ChartSeries",
                columns: table => new
                {
                    ChartId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    Id = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    Label = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: false),
                    SourceKind = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    SummaryRowId = table.Column<string>(type: "nvarchar(100)", nullable: true),
                    SummaryColumnId = table.Column<string>(type: "nvarchar(100)", nullable: true),
                    FieldId = table.Column<string>(type: "nvarchar(100)", nullable: true),
                    MetricId = table.Column<string>(type: "nvarchar(100)", nullable: true),
                    ColumnId = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    Month = table.Column<int>(type: "int", nullable: true),
                    Renderer = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    ValueAxis = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Color = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    ShowValue = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ChartSeries", x => new { x.ChartId, x.Id });
                    table.ForeignKey(
                        name: "FK_ChartSeries_ChartDefinitions_ChartId",
                        column: x => x.ChartId,
                        principalTable: "ChartDefinitions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_ChartSeries_FieldDefinitions_FieldId",
                        column: x => x.FieldId,
                        principalTable: "FieldDefinitions",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ChartSeries_MonthlyColumns_ColumnId",
                        column: x => x.ColumnId,
                        principalTable: "MonthlyColumns",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ChartSeries_SummaryColumns_SummaryColumnId",
                        column: x => x.SummaryColumnId,
                        principalTable: "SummaryColumns",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ChartSeries_SummaryMetrics_MetricId",
                        column: x => x.MetricId,
                        principalTable: "SummaryMetrics",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ChartSeries_SummaryRows_SummaryRowId",
                        column: x => x.SummaryRowId,
                        principalTable: "SummaryRows",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_ChartSeries_ColumnId",
                table: "ChartSeries",
                column: "ColumnId");

            migrationBuilder.CreateIndex(
                name: "IX_ChartSeries_FieldId",
                table: "ChartSeries",
                column: "FieldId");

            migrationBuilder.CreateIndex(
                name: "IX_ChartSeries_MetricId",
                table: "ChartSeries",
                column: "MetricId");

            migrationBuilder.CreateIndex(
                name: "IX_ChartSeries_SummaryColumnId",
                table: "ChartSeries",
                column: "SummaryColumnId");

            migrationBuilder.CreateIndex(
                name: "IX_ChartSeries_SummaryRowId",
                table: "ChartSeries",
                column: "SummaryRowId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ChartSeries");

            migrationBuilder.DropTable(
                name: "ChartDefinitions");

            migrationBuilder.DropColumn(
                name: "ChartsInitialized",
                table: "ConfigurationRevisions");
        }
    }
}
