using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations
{
    /// <inheritdoc />
    public partial class PreserveMappingInheritance : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "HasSummaryOverride",
                table: "ProjectMonthlyFieldConfigs",
                type: "bit",
                nullable: false,
                defaultValue: false);
            migrationBuilder.Sql("UPDATE ProjectMonthlyFieldConfigs SET HasSummaryOverride = 1 WHERE SummaryMetricId IS NOT NULL");

            migrationBuilder.AddColumn<bool>(
                name: "HasSummaryOverride",
                table: "ProjectFieldConfigs",
                type: "bit",
                nullable: false,
                defaultValue: false);
            migrationBuilder.Sql("UPDATE ProjectFieldConfigs SET HasSummaryOverride = 1 WHERE SummaryProjectColumnId IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "HasSummaryOverride",
                table: "ProjectMonthlyFieldConfigs");

            migrationBuilder.DropColumn(
                name: "HasSummaryOverride",
                table: "ProjectFieldConfigs");
        }
    }
}
