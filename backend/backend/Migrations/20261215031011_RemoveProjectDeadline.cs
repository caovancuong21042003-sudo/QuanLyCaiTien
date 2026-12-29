using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations
{
    /// <inheritdoc />
    public partial class RemoveProjectDeadline : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM [ProjectInformationFields] WHERE [Id] = N'deadline'; UPDATE [ConfigurationRevisions] SET [UpdatedAt] = SYSDATETIMEOFFSET();");
            migrationBuilder.DropColumn(
                name: "Deadline",
                table: "Projects");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateOnly>(
                name: "Deadline",
                table: "Projects",
                type: "date",
                nullable: true);
            migrationBuilder.Sql("""
                INSERT INTO [ProjectInformationFields] ([Id], [Label], [Section], [DisplayMode], [SortOrder], [Visible], [Required])
                    VALUES (N'deadline', N'Hạn hoàn thành', N'classification', N'date', 80, 1, 0);
                UPDATE [ConfigurationRevisions] SET [UpdatedAt] = SYSDATETIMEOFFSET();
                """);
        }
    }
}
