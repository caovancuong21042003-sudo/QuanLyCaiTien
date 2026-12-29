using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations
{
    /// <inheritdoc />
    public partial class AddSummaryMappingForeignKeys : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Giữ các ID ánh xạ từ giai đoạn trước. Nhãn/cấu hình thật được nhập từ
            // trình duyệt khi SummaryInitialized còn false; không xóa ánh xạ cũ.
            migrationBuilder.Sql("""
                IF EXISTS (
                    SELECT 1 FROM (
                        SELECT SummaryProjectColumnId AS Id FROM TemplateProjectField
                        UNION SELECT SummaryProjectColumnId FROM ProjectFieldConfigs
                        UNION SELECT SummaryMetricId FROM TemplateMonthlyField
                        UNION SELECT SummaryMetricId FROM ProjectMonthlyFieldConfigs
                    ) ids WHERE DATALENGTH(ids.Id) > 200
                ) THROW 51000, 'Summary mapping ID exceeds 100 characters. Migration stopped without truncation.', 1;

                INSERT INTO SummaryProjectColumns (Id, Code, Label, ColumnType, SortOrder, Enabled)
                SELECT ids.Id, ids.Id, ids.Id, 'standalone', 0, 1
                FROM (
                    SELECT SummaryProjectColumnId AS Id FROM TemplateProjectField
                    UNION SELECT SummaryProjectColumnId FROM ProjectFieldConfigs
                ) ids
                WHERE ids.Id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM SummaryProjectColumns c WHERE c.Id = ids.Id);

                INSERT INTO SummaryMetrics (Id, Code, Label, SemanticType, DisplayMode, SortOrder, Enabled)
                SELECT ids.Id, ids.Id, ids.Id, 'Number', 'number', 0, 1
                FROM (
                    SELECT SummaryMetricId AS Id FROM TemplateMonthlyField
                    UNION SELECT SummaryMetricId FROM ProjectMonthlyFieldConfigs
                ) ids
                WHERE ids.Id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM SummaryMetrics m WHERE m.Id = ids.Id);
                """);
            migrationBuilder.AlterColumn<string>(
                name: "SummaryProjectColumnId",
                table: "TemplateProjectField",
                type: "nvarchar(100)",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(max)",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "SummaryMetricId",
                table: "TemplateMonthlyField",
                type: "nvarchar(100)",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(max)",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "SummaryMetricId",
                table: "ProjectMonthlyFieldConfigs",
                type: "nvarchar(100)",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(max)",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "SummaryProjectColumnId",
                table: "ProjectFieldConfigs",
                type: "nvarchar(100)",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(max)",
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_TemplateProjectField_SummaryProjectColumnId",
                table: "TemplateProjectField",
                column: "SummaryProjectColumnId");

            migrationBuilder.CreateIndex(
                name: "IX_TemplateMonthlyField_SummaryMetricId",
                table: "TemplateMonthlyField",
                column: "SummaryMetricId");

            migrationBuilder.CreateIndex(
                name: "IX_ProjectMonthlyFieldConfigs_SummaryMetricId",
                table: "ProjectMonthlyFieldConfigs",
                column: "SummaryMetricId");

            migrationBuilder.CreateIndex(
                name: "IX_ProjectFieldConfigs_SummaryProjectColumnId",
                table: "ProjectFieldConfigs",
                column: "SummaryProjectColumnId");

            migrationBuilder.AddForeignKey(
                name: "FK_ProjectFieldConfigs_SummaryProjectColumns_SummaryProjectColumnId",
                table: "ProjectFieldConfigs",
                column: "SummaryProjectColumnId",
                principalTable: "SummaryProjectColumns",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_ProjectMonthlyFieldConfigs_SummaryMetrics_SummaryMetricId",
                table: "ProjectMonthlyFieldConfigs",
                column: "SummaryMetricId",
                principalTable: "SummaryMetrics",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_TemplateMonthlyField_SummaryMetrics_SummaryMetricId",
                table: "TemplateMonthlyField",
                column: "SummaryMetricId",
                principalTable: "SummaryMetrics",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_TemplateProjectField_SummaryProjectColumns_SummaryProjectColumnId",
                table: "TemplateProjectField",
                column: "SummaryProjectColumnId",
                principalTable: "SummaryProjectColumns",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_ProjectFieldConfigs_SummaryProjectColumns_SummaryProjectColumnId",
                table: "ProjectFieldConfigs");

            migrationBuilder.DropForeignKey(
                name: "FK_ProjectMonthlyFieldConfigs_SummaryMetrics_SummaryMetricId",
                table: "ProjectMonthlyFieldConfigs");

            migrationBuilder.DropForeignKey(
                name: "FK_TemplateMonthlyField_SummaryMetrics_SummaryMetricId",
                table: "TemplateMonthlyField");

            migrationBuilder.DropForeignKey(
                name: "FK_TemplateProjectField_SummaryProjectColumns_SummaryProjectColumnId",
                table: "TemplateProjectField");

            migrationBuilder.DropIndex(
                name: "IX_TemplateProjectField_SummaryProjectColumnId",
                table: "TemplateProjectField");

            migrationBuilder.DropIndex(
                name: "IX_TemplateMonthlyField_SummaryMetricId",
                table: "TemplateMonthlyField");

            migrationBuilder.DropIndex(
                name: "IX_ProjectMonthlyFieldConfigs_SummaryMetricId",
                table: "ProjectMonthlyFieldConfigs");

            migrationBuilder.DropIndex(
                name: "IX_ProjectFieldConfigs_SummaryProjectColumnId",
                table: "ProjectFieldConfigs");

            migrationBuilder.AlterColumn<string>(
                name: "SummaryProjectColumnId",
                table: "TemplateProjectField",
                type: "nvarchar(max)",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(100)",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "SummaryMetricId",
                table: "TemplateMonthlyField",
                type: "nvarchar(max)",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(100)",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "SummaryMetricId",
                table: "ProjectMonthlyFieldConfigs",
                type: "nvarchar(max)",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(100)",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "SummaryProjectColumnId",
                table: "ProjectFieldConfigs",
                type: "nvarchar(max)",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(100)",
                oldNullable: true);
        }
    }
}
