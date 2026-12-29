using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations
{
    /// <inheritdoc />
    public partial class RemoveProjectCode : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM [ProjectInformationFields] WHERE [Id] = N'code'; UPDATE [ConfigurationRevisions] SET [UpdatedAt] = SYSDATETIMEOFFSET();");
            migrationBuilder.DropIndex(
                name: "IX_Projects_Year_Code",
                table: "Projects");

            migrationBuilder.DropColumn(
                name: "Code",
                table: "Projects");

            migrationBuilder.DropColumn(
                name: "ProjectLabel",
                table: "ChartDefinitions");

            migrationBuilder.CreateIndex(
                name: "IX_Projects_Year",
                table: "Projects",
                column: "Year");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Projects_Year",
                table: "Projects");

            migrationBuilder.AddColumn<string>(
                name: "Code",
                table: "Projects",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: false,
                defaultValue: "",
                collation: "Latin1_General_100_CI_AS");

            migrationBuilder.AddColumn<string>(
                name: "ProjectLabel",
                table: "ChartDefinitions",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.Sql("""
                UPDATE [Projects] SET [Code] = [Id];
                INSERT INTO [ProjectInformationFields] ([Id], [Label], [Section], [DisplayMode], [SortOrder], [Visible], [Required])
                    VALUES (N'code', N'Mã dự án', N'classification', N'text', 10, 1, 1);
                UPDATE [ConfigurationRevisions] SET [UpdatedAt] = SYSDATETIMEOFFSET();
                """);
            migrationBuilder.CreateIndex(
                name: "IX_Projects_Year_Code",
                table: "Projects",
                columns: new[] { "Year", "Code" },
                unique: true,
                filter: "[DeletedAt] IS NULL");
        }
    }
}
