using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations
{
    /// <inheritdoc />
    public partial class AddProjectSummaryColumnFormulas : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_SummaryFormulas_TargetKind_SummaryId_MetricId_ColumnId",
                table: "SummaryFormulas");

            migrationBuilder.AddColumn<string>(
                name: "ProjectId",
                table: "SummaryFormulas",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.Sql(@"
IF OBJECT_ID(N'[LocalizedTexts]', N'U') IS NULL
BEGIN
    CREATE TABLE [LocalizedTexts] (
        [EntityType] nvarchar(60) NOT NULL,
        [EntityId] nvarchar(120) NOT NULL,
        [Property] nvarchar(40) NOT NULL,
        [Language] nvarchar(16) NOT NULL,
        [Value] nvarchar(1000) NOT NULL,
        [UpdatedAt] datetimeoffset NOT NULL,
        CONSTRAINT [PK_LocalizedTexts] PRIMARY KEY ([EntityType], [EntityId], [Property], [Language])
    );
    CREATE INDEX [IX_LocalizedTexts_Language] ON [LocalizedTexts] ([Language]);
END");

            migrationBuilder.CreateIndex(
                name: "IX_SummaryFormulas_ProjectId",
                table: "SummaryFormulas",
                column: "ProjectId");

            migrationBuilder.CreateIndex(
                name: "IX_SummaryFormulas_TargetKind_SummaryId_MetricId_ColumnId_ProjectId",
                table: "SummaryFormulas",
                columns: new[] { "TargetKind", "SummaryId", "MetricId", "ColumnId", "ProjectId" },
                unique: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_SummaryFormula_ProjectScope",
                table: "SummaryFormulas",
                sql: "[ProjectId] IS NULL OR [TargetKind] = 'column'");

            migrationBuilder.AddForeignKey(
                name: "FK_SummaryFormulas_Projects_ProjectId",
                table: "SummaryFormulas",
                column: "ProjectId",
                principalTable: "Projects",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_SummaryFormulas_Projects_ProjectId",
                table: "SummaryFormulas");

            migrationBuilder.DropTable(
                name: "LocalizedTexts");

            migrationBuilder.DropIndex(
                name: "IX_SummaryFormulas_ProjectId",
                table: "SummaryFormulas");

            migrationBuilder.DropIndex(
                name: "IX_SummaryFormulas_TargetKind_SummaryId_MetricId_ColumnId_ProjectId",
                table: "SummaryFormulas");

            migrationBuilder.DropCheckConstraint(
                name: "CK_SummaryFormula_ProjectScope",
                table: "SummaryFormulas");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "SummaryFormulas");

            migrationBuilder.CreateIndex(
                name: "IX_SummaryFormulas_TargetKind_SummaryId_MetricId_ColumnId",
                table: "SummaryFormulas",
                columns: new[] { "TargetKind", "SummaryId", "MetricId", "ColumnId" },
                unique: true);
        }
    }
}
