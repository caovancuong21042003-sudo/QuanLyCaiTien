using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations
{
    /// <inheritdoc />
    public partial class RemoveProjectTargetDetails : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM [ProjectInformationFields] WHERE [Id] = N'targetDetails'; UPDATE [ConfigurationRevisions] SET [UpdatedAt] = SYSDATETIMEOFFSET();");
            migrationBuilder.DropColumn(
                name: "TargetDetails",
                table: "Projects");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "TargetDetails",
                table: "Projects",
                type: "nvarchar(max)",
                maxLength: 8000,
                nullable: false,
                defaultValue: "");
            migrationBuilder.Sql("""
                INSERT INTO [ProjectInformationFields] ([Id], [Label], [Section], [DisplayMode], [SortOrder], [Visible], [Required])
                    VALUES (N'targetDetails', N'Thông tin áp dụng bổ sung', N'target', N'multiline', 30, 1, 0);
                UPDATE [ConfigurationRevisions] SET [UpdatedAt] = SYSDATETIMEOFFSET();
                """);
        }
    }
}
