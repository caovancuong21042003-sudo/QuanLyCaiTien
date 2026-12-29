using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations
{
    /// <inheritdoc />
    public partial class AddProjectDocuments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ProjectDocuments",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProjectId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    FileName = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: false),
                    ContentType = table.Column<string>(type: "nvarchar(127)", maxLength: 127, nullable: false),
                    Size = table.Column<long>(type: "bigint", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    DeletedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProjectDocuments", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ProjectDocuments_Projects_ProjectId",
                        column: x => x.ProjectId,
                        principalTable: "Projects",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ProjectDocumentLinks",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DocumentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FieldId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Month = table.Column<int>(type: "int", nullable: true),
                    ColumnId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProjectDocumentLinks", x => x.Id);
                    table.CheckConstraint("CK_ProjectDocumentLinks_Target", "([Month] IS NULL AND [ColumnId] IS NULL) OR ([Month] IS NOT NULL AND [Month] BETWEEN 1 AND 12 AND [ColumnId] IS NOT NULL)");
                    table.ForeignKey(
                        name: "FK_ProjectDocumentLinks_FieldDefinitions_FieldId",
                        column: x => x.FieldId,
                        principalTable: "FieldDefinitions",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ProjectDocumentLinks_MonthlyColumns_ColumnId",
                        column: x => x.ColumnId,
                        principalTable: "MonthlyColumns",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ProjectDocumentLinks_ProjectDocuments_DocumentId",
                        column: x => x.DocumentId,
                        principalTable: "ProjectDocuments",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ProjectDocumentLinks_ColumnId",
                table: "ProjectDocumentLinks",
                column: "ColumnId");

            migrationBuilder.CreateIndex(
                name: "IX_ProjectDocumentLinks_DocumentId_FieldId_Month_ColumnId",
                table: "ProjectDocumentLinks",
                columns: new[] { "DocumentId", "FieldId", "Month", "ColumnId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ProjectDocumentLinks_FieldId",
                table: "ProjectDocumentLinks",
                column: "FieldId");

            migrationBuilder.CreateIndex(
                name: "IX_ProjectDocuments_ProjectId_DeletedAt_CreatedAt",
                table: "ProjectDocuments",
                columns: new[] { "ProjectId", "DeletedAt", "CreatedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ProjectDocumentLinks");

            migrationBuilder.DropTable(
                name: "ProjectDocuments");
        }
    }
}
