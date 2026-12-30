using backend.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using System.Text.Json;

namespace backend.Data;

public sealed class KkvDbContext(DbContextOptions<KkvDbContext> options) : DbContext(options)
{
    public DbSet<ChartDefinition> ChartDefinitions => Set<ChartDefinition>();
    public DbSet<SummaryProjectColumn> SummaryProjectColumns => Set<SummaryProjectColumn>();
    public DbSet<ColumnGroup> ColumnGroups => Set<ColumnGroup>();
    public DbSet<SummaryMetric> SummaryMetrics => Set<SummaryMetric>();
    public DbSet<SummaryColumn> SummaryColumns => Set<SummaryColumn>();
    public DbSet<SummaryRow> SummaryRows => Set<SummaryRow>();
    public DbSet<SummaryFormula> SummaryFormulas => Set<SummaryFormula>();
    public DbSet<Project> Projects => Set<Project>();
    public DbSet<ProjectDocument> ProjectDocuments => Set<ProjectDocument>();
    public DbSet<ProjectDocumentLink> ProjectDocumentLinks => Set<ProjectDocumentLink>();
    public DbSet<LocalizedText> LocalizedTexts => Set<LocalizedText>();
    public DbSet<ProjectCatalogItem> ProjectCatalogItems => Set<ProjectCatalogItem>();
    public DbSet<ProjectInformationField> ProjectInformationFields => Set<ProjectInformationField>();
    public DbSet<FieldDefinition> FieldDefinitions => Set<FieldDefinition>();
    public DbSet<FieldTemplate> FieldTemplates => Set<FieldTemplate>();
    public DbSet<MonthlyLayout> MonthlyLayouts => Set<MonthlyLayout>();
    public DbSet<ProjectFieldConfig> ProjectFieldConfigs => Set<ProjectFieldConfig>();
    public DbSet<ProjectMonthlyFieldConfig> ProjectMonthlyFieldConfigs => Set<ProjectMonthlyFieldConfig>();
    public DbSet<ConfigurationRevision> ConfigurationRevisions => Set<ConfigurationRevision>();
    public DbSet<DataRevision> DataRevisions => Set<DataRevision>();
    public DbSet<ProjectValue> ProjectValues => Set<ProjectValue>();
    public DbSet<MonthlyValue> MonthlyValues => Set<MonthlyValue>();
    public DbSet<CalendarValue> CalendarValues => Set<CalendarValue>();
    public DbSet<MonthlyColumn> MonthlyColumns => Set<MonthlyColumn>();
    public DbSet<ProjectFormulaOverride> ProjectFormulaOverrides => Set<ProjectFormulaOverride>();
    public DbSet<MonthlyFormulaOverride> MonthlyFormulaOverrides => Set<MonthlyFormulaOverride>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        var localized = modelBuilder.Entity<LocalizedText>();
        localized.ToTable("LocalizedTexts");
        localized.HasKey(x => new { x.EntityType, x.EntityId, x.Property, x.Language });
        localized.Property(x => x.EntityType).HasMaxLength(60);
        localized.Property(x => x.EntityId).HasMaxLength(120);
        localized.Property(x => x.Property).HasMaxLength(40);
        localized.Property(x => x.Language).HasMaxLength(16);
        localized.Property(x => x.Value).HasMaxLength(1000);
        localized.HasIndex(x => x.Language);

        var document = modelBuilder.Entity<ProjectDocument>();
        document.Property(x => x.ProjectId).HasMaxLength(100);
        document.Property(x => x.FileName).HasMaxLength(255);
        document.Property(x => x.ContentType).HasMaxLength(127);
        document.HasIndex(x => new { x.ProjectId, x.DeletedAt, x.CreatedAt });
        document.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.NoAction);
        document.HasMany(x => x.Links).WithOne().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Cascade);
        var link = modelBuilder.Entity<ProjectDocumentLink>();
        link.ToTable("ProjectDocumentLinks", table => table.HasCheckConstraint(
            "CK_ProjectDocumentLinks_Target", "([Month] IS NULL AND [ColumnId] IS NULL) OR ([Month] IS NOT NULL AND [Month] BETWEEN 1 AND 12 AND [ColumnId] IS NOT NULL)"));
        link.Property(x => x.FieldId).HasMaxLength(100);
        link.Property(x => x.ColumnId).HasMaxLength(100);
        link.HasIndex(x => new { x.DocumentId, x.FieldId, x.Month, x.ColumnId }).IsUnique().HasFilter(null);
        link.HasOne<FieldDefinition>().WithMany().HasForeignKey(x => x.FieldId).OnDelete(DeleteBehavior.NoAction);
        link.HasOne<MonthlyColumn>().WithMany().HasForeignKey(x => x.ColumnId).OnDelete(DeleteBehavior.NoAction);

        var chart = modelBuilder.Entity<ChartDefinition>();
        chart.HasKey(x => x.Id);
        chart.Property(x => x.Id).HasMaxLength(100);
        chart.Property(x => x.Name).HasMaxLength(300);
        chart.Property(x => x.Description).HasMaxLength(4000);
        chart.HasMany(x => x.Series).WithOne().HasForeignKey(x => x.ChartId).OnDelete(DeleteBehavior.Cascade);
        var series = modelBuilder.Entity<ChartSeries>();
        series.HasKey(x => new { x.ChartId, x.Id });
        series.Property(x => x.Id).HasMaxLength(100);
        series.Property(x => x.Label).HasMaxLength(300);
        series.Property(x => x.Color).HasMaxLength(40);
        series.HasOne<MonthlyColumn>().WithMany().HasForeignKey(x => x.ColumnId).OnDelete(DeleteBehavior.NoAction);
        series.HasOne<FieldDefinition>().WithMany().HasForeignKey(x => x.FieldId).OnDelete(DeleteBehavior.NoAction);
        series.HasOne<SummaryMetric>().WithMany().HasForeignKey(x => x.MetricId).OnDelete(DeleteBehavior.NoAction);
        series.HasOne<SummaryRow>().WithMany().HasForeignKey(x => x.SummaryRowId).OnDelete(DeleteBehavior.NoAction);
        series.HasOne<SummaryColumn>().WithMany().HasForeignKey(x => x.SummaryColumnId).OnDelete(DeleteBehavior.NoAction);
        var project = modelBuilder.Entity<Project>();
        project.ToTable("Projects", table =>
        {
            table.HasCheckConstraint("CK_Projects_Year", "[Year] BETWEEN 1900 AND 9999");
            table.HasCheckConstraint("CK_Projects_StartMonth", "[StartMonth] BETWEEN 1 AND 12");
            table.HasCheckConstraint("CK_Projects_DescriptionJson", "ISJSON([DescriptionJson]) = 1");
        });
        project.HasKey(p => p.Id);
        project.Property(p => p.Id).HasMaxLength(100);
        project.Property(p => p.Name).HasMaxLength(1000);
        project.Property(p => p.Owner).HasMaxLength(300);
        project.Property(p => p.TargetName).HasMaxLength(4000);
        project.Property(p => p.TargetCode).HasMaxLength(300);
        project.HasOne(p => p.Category).WithMany().HasForeignKey(p => p.CategoryId).OnDelete(DeleteBehavior.NoAction);
        project.HasOne(p => p.StrategicMeasure).WithMany().HasForeignKey(p => p.StrategicMeasureId).OnDelete(DeleteBehavior.NoAction);
        project.HasOne(p => p.ImprovementItem).WithMany().HasForeignKey(p => p.ImprovementItemId).OnDelete(DeleteBehavior.NoAction);
        project.HasOne(p => p.Department).WithMany().HasForeignKey(p => p.DepartmentId).OnDelete(DeleteBehavior.NoAction);
        var catalog = modelBuilder.Entity<ProjectCatalogItem>();
        catalog.HasKey(x => x.Id);
        catalog.Property(x => x.Id).HasMaxLength(100);
        catalog.Property(x => x.Kind).HasMaxLength(30);
        catalog.Property(x => x.Code).HasMaxLength(100).UseCollation("Latin1_General_100_CI_AS");
        catalog.Property(x => x.Label).HasMaxLength(1000);
        catalog.HasIndex(x => new { x.Kind, x.Code }).IsUnique();
        catalog.HasOne<ProjectCatalogItem>().WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.NoAction);
        var information = modelBuilder.Entity<ProjectInformationField>();
        information.HasKey(x => x.Id);
        information.Property(x => x.Id).HasMaxLength(100);
        information.Property(x => x.Label).HasMaxLength(300);
        information.Property(x => x.Section).HasMaxLength(30);
        information.Property(x => x.DisplayMode).HasMaxLength(30);
        project.Property(p => p.TemplateId).HasMaxLength(100);
        project.Property(p => p.Version).IsRowVersion();
        project.HasIndex(p => p.Year);
        project.HasQueryFilter(p => p.DeletedAt == null);
        project.HasOne<FieldTemplate>().WithMany().HasForeignKey(p => p.TemplateId).OnDelete(DeleteBehavior.NoAction);

        var revision = modelBuilder.Entity<ConfigurationRevision>();
        revision.HasKey(x => x.Id);
        revision.Property(x => x.Id).ValueGeneratedNever();
        revision.Property(x => x.Version).IsRowVersion();

        var json = new ValueConverter<JsonElement?, string?>(
            value => value.HasValue ? value.Value.GetRawText() : null,
            value => value == null ? null : JsonSerializer.Deserialize<JsonElement>(value, (JsonSerializerOptions?)null));
        var requiredJson = new ValueConverter<JsonElement, string>(
            value => value.GetRawText(),
            value => JsonSerializer.Deserialize<JsonElement>(value, (JsonSerializerOptions?)null));
        var field = modelBuilder.Entity<FieldDefinition>();
        foreach (var type in new[] { typeof(SummaryProjectColumn), typeof(ColumnGroup), typeof(SummaryMetric), typeof(SummaryColumn), typeof(SummaryRow), typeof(SummaryFormula) })
        {
            var entity = modelBuilder.Entity(type);
            entity.HasKey("Id");
            entity.Property<string>("Id").HasMaxLength(100);
            if (type != typeof(SummaryFormula))
            {
                entity.Property<string>("Code").HasMaxLength(100);
                entity.Property<string>("Label").HasMaxLength(1000);
            }
        }
        modelBuilder.Entity<SummaryProjectColumn>().HasOne<ColumnGroup>().WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.NoAction);
        var summaryFormula = modelBuilder.Entity<SummaryFormula>();
        summaryFormula.Property(x => x.Formula).HasConversion(requiredJson);
        summaryFormula.Property(x => x.TargetKind).HasMaxLength(20);
        summaryFormula.Property(x => x.SummaryId).HasMaxLength(100);
        summaryFormula.Property(x => x.ProjectId).HasMaxLength(100);
        summaryFormula.HasIndex(x => new { x.TargetKind, x.SummaryId, x.MetricId, x.ColumnId, x.ProjectId }).IsUnique().HasFilter(null);
        summaryFormula.HasOne<SummaryMetric>().WithMany().HasForeignKey(x => x.MetricId).OnDelete(DeleteBehavior.NoAction);
        summaryFormula.HasOne<MonthlyColumn>().WithMany().HasForeignKey(x => x.ColumnId).OnDelete(DeleteBehavior.NoAction);
        summaryFormula.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.NoAction);
        summaryFormula.ToTable("SummaryFormulas", table =>
        {
            table.HasCheckConstraint("CK_SummaryFormula_Target", "[TargetKind] IN ('row','column')");
            table.HasCheckConstraint("CK_SummaryFormula_ProjectScope", "[ProjectId] IS NULL OR [TargetKind] = 'column'");
        });
        // SummaryId chọn một trong hai bảng theo TargetKind; kiểm tra trong transaction ở store.
        modelBuilder.Entity<SummaryColumn>().Property(x => x.Role).HasMaxLength(20);
        modelBuilder.Entity<SummaryColumn>().HasIndex(x => x.Role).IsUnique().HasFilter("[Role] IS NOT NULL");
        field.HasKey(x => x.Id);
        field.Property(x => x.Id).HasMaxLength(100);
        field.Property(x => x.Code).HasMaxLength(100);
        field.Property(x => x.Label).HasMaxLength(1000);
        field.Property(x => x.OwnerId).HasMaxLength(100);
        field.Property(x => x.ParentId).HasMaxLength(100);
        field.Property(x => x.Scope).HasMaxLength(20);
        field.Property(x => x.OwnerType).HasMaxLength(20);
        field.Property(x => x.SemanticType).HasMaxLength(20);
        field.Property(x => x.DisplayMode).HasMaxLength(20);
        field.Property(x => x.InputMode).HasMaxLength(20);
        field.Property(x => x.ColumnType).HasMaxLength(20);
        field.Property(x => x.Formula).HasConversion(json);
        field.Property(x => x.ColumnFormulas).HasConversion(json);
        field.Property(x => x.FixedValue).HasConversion(json);
        field.Property(x => x.ErrorPolicy).HasConversion(json);
        field.HasOne<Project>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.NoAction);
        field.ToTable("FieldDefinitions", table =>
        {
            table.HasCheckConstraint("CK_Fields_Owner", "([OwnerType] = 'project' AND [OwnerId] IS NOT NULL) OR ([OwnerType] IN ('library','system') AND [OwnerId] IS NULL)");
            table.HasCheckConstraint("CK_Fields_Scope", "[Scope] IN ('project','monthly','calendar')");
        });

        var template = modelBuilder.Entity<FieldTemplate>();
        template.HasKey(x => x.Id);
        template.Property(x => x.Id).HasMaxLength(100);
        template.Property(x => x.Label).HasMaxLength(1000);
        template.HasMany(x => x.ProjectFields).WithOne().HasForeignKey(x => x.TemplateId).OnDelete(DeleteBehavior.NoAction);
        template.HasMany(x => x.Fields).WithOne().HasForeignKey(x => x.TemplateId).OnDelete(DeleteBehavior.NoAction);
        template.HasMany(x => x.Formulas).WithOne().HasForeignKey(x => x.TemplateId).OnDelete(DeleteBehavior.NoAction);
        template.HasOne(x => x.MonthlyLayout).WithOne().HasForeignKey<MonthlyLayout>(x => x.TemplateId).OnDelete(DeleteBehavior.NoAction);
        var templateProject = modelBuilder.Entity<TemplateProjectField>();
        templateProject.HasKey(x => new { x.TemplateId, x.FieldId });
        templateProject.HasOne<FieldDefinition>().WithMany().HasForeignKey(x => x.FieldId).OnDelete(DeleteBehavior.NoAction);
        templateProject.HasOne<SummaryProjectColumn>().WithMany().HasForeignKey(x => x.SummaryProjectColumnId).OnDelete(DeleteBehavior.NoAction);
        var templateMonthly = modelBuilder.Entity<TemplateMonthlyField>();
        templateMonthly.HasKey(x => new { x.TemplateId, x.FieldId });
        templateMonthly.HasOne<FieldDefinition>().WithMany().HasForeignKey(x => x.FieldId).OnDelete(DeleteBehavior.NoAction);
        templateMonthly.HasOne<SummaryMetric>().WithMany().HasForeignKey(x => x.SummaryMetricId).OnDelete(DeleteBehavior.NoAction);
        var templateFormula = modelBuilder.Entity<TemplateFormula>();
        templateFormula.HasKey(x => new { x.TemplateId, x.FieldId, x.ColumnKey });
        templateFormula.Property(x => x.ColumnKey).HasMaxLength(100);
        templateFormula.Property(x => x.Formula).HasConversion(requiredJson);
        templateFormula.HasOne<FieldDefinition>().WithMany().HasForeignKey(x => x.FieldId).OnDelete(DeleteBehavior.NoAction);

        var layout = modelBuilder.Entity<MonthlyLayout>();
        layout.HasKey(x => x.Id);
        layout.Property(x => x.Id).HasMaxLength(220);
        layout.HasIndex(x => x.ProjectId).IsUnique().HasFilter("[ProjectId] IS NOT NULL");
        layout.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.NoAction);
        layout.HasMany(x => x.Rows).WithOne().HasForeignKey(x => x.LayoutId).OnDelete(DeleteBehavior.NoAction);
        layout.HasMany(x => x.Placements).WithOne().HasForeignKey(x => x.LayoutId).OnDelete(DeleteBehavior.NoAction);
        layout.ToTable("MonthlyLayouts", table => table.HasCheckConstraint("CK_Layouts_Owner", "([ProjectId] IS NOT NULL AND [TemplateId] IS NULL) OR ([ProjectId] IS NULL AND [TemplateId] IS NOT NULL)"));
        var row = modelBuilder.Entity<LayoutRow>();
        row.HasKey(x => new { x.LayoutId, x.Id });
        row.Property(x => x.Id).HasMaxLength(100);
        var placement = modelBuilder.Entity<FieldPlacement>();
        placement.HasKey(x => new { x.LayoutId, x.FieldId });
        placement.HasOne<LayoutRow>().WithMany().HasForeignKey(x => new { x.LayoutId, Id = x.RowId }).OnDelete(DeleteBehavior.NoAction);
        placement.HasOne<FieldDefinition>().WithMany().HasForeignKey(x => x.FieldId).OnDelete(DeleteBehavior.NoAction);

        var projectConfig = modelBuilder.Entity<ProjectFieldConfig>();
        projectConfig.HasKey(x => new { x.ProjectId, x.FieldId });
        projectConfig.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.NoAction);
        projectConfig.HasOne<FieldDefinition>().WithMany().HasForeignKey(x => x.FieldId).OnDelete(DeleteBehavior.NoAction);
        projectConfig.HasOne<SummaryProjectColumn>().WithMany().HasForeignKey(x => x.SummaryProjectColumnId).OnDelete(DeleteBehavior.NoAction);
        var monthlyConfig = modelBuilder.Entity<ProjectMonthlyFieldConfig>();
        monthlyConfig.HasKey(x => new { x.ProjectId, x.FieldId });
        monthlyConfig.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.NoAction);
        monthlyConfig.HasOne<FieldDefinition>().WithMany().HasForeignKey(x => x.FieldId).OnDelete(DeleteBehavior.NoAction);
        monthlyConfig.HasOne<SummaryMetric>().WithMany().HasForeignKey(x => x.SummaryMetricId).OnDelete(DeleteBehavior.NoAction);
        var dataRevision = modelBuilder.Entity<DataRevision>();
        dataRevision.HasKey(x => x.Id);
        dataRevision.Property(x => x.Id).ValueGeneratedNever();
        dataRevision.Property(x => x.Version).IsRowVersion();
        var column = modelBuilder.Entity<MonthlyColumn>();
        column.HasKey(x => x.Id);
        column.Property(x => x.Id).HasMaxLength(100);
        column.Property(x => x.Role).HasMaxLength(20);
        column.Property(x => x.Code).HasMaxLength(100);
        column.Property(x => x.Label).HasMaxLength(300);
        column.HasIndex(x => x.Role).IsUnique().HasFilter("[Role] IS NOT NULL");
        column.HasData(
            new MonthlyColumn { Id = "plan", Role = "plan", Code = "plan", Label = "Kế hoạch", SortOrder = 10 },
            new MonthlyColumn { Id = "actual", Role = "actual", Code = "actual", Label = "Thực tế", SortOrder = 20 });
        var projectValue = modelBuilder.Entity<ProjectValue>();
        projectValue.HasKey(x => new { x.ProjectId, x.FieldId });
        projectValue.Property(x => x.Value).HasConversion(requiredJson);
        projectValue.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.NoAction);
        projectValue.HasOne<FieldDefinition>().WithMany().HasForeignKey(x => x.FieldId).OnDelete(DeleteBehavior.NoAction);
        var monthValue = modelBuilder.Entity<MonthlyValue>();
        monthValue.HasKey(x => new { x.ProjectId, x.FieldId, x.Year, x.Month, x.ColumnId });
        monthValue.Property(x => x.Value).HasConversion(requiredJson);
        monthValue.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.NoAction);
        monthValue.HasOne<FieldDefinition>().WithMany().HasForeignKey(x => x.FieldId).OnDelete(DeleteBehavior.NoAction);
        monthValue.HasOne<MonthlyColumn>().WithMany().HasForeignKey(x => x.ColumnId).OnDelete(DeleteBehavior.NoAction);
        monthValue.ToTable("MonthlyValues", table => table.HasCheckConstraint("CK_MonthlyValues_Month", "[Month] BETWEEN 1 AND 12"));
        var calendar = modelBuilder.Entity<CalendarValue>();
        calendar.HasKey(x => new { x.FieldId, x.Year, x.Month });
        calendar.Property(x => x.Value).HasConversion(requiredJson);
        calendar.HasOne<FieldDefinition>().WithMany().HasForeignKey(x => x.FieldId).OnDelete(DeleteBehavior.NoAction);
        calendar.ToTable("CalendarValues", table => table.HasCheckConstraint("CK_CalendarValues_Month", "[Month] BETWEEN 1 AND 12"));
        var projectOverride = modelBuilder.Entity<ProjectFormulaOverride>();
        projectOverride.HasKey(x => x.Id);
        projectOverride.Property(x => x.Id).HasMaxLength(100);
        projectOverride.Property(x => x.Formula).HasConversion(requiredJson);
        projectOverride.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.NoAction);
        projectOverride.HasOne<FieldDefinition>().WithMany().HasForeignKey(x => x.FieldId).OnDelete(DeleteBehavior.NoAction);
        projectOverride.HasIndex(x => new { x.ProjectId, x.FieldId }).IsUnique();
        var monthOverride = modelBuilder.Entity<MonthlyFormulaOverride>();
        monthOverride.HasKey(x => x.Id);
        monthOverride.Property(x => x.Id).HasMaxLength(100);
        monthOverride.Property(x => x.Formula).HasConversion(requiredJson);
        monthOverride.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.NoAction);
        monthOverride.HasOne<FieldDefinition>().WithMany().HasForeignKey(x => x.FieldId).OnDelete(DeleteBehavior.NoAction);
        monthOverride.HasOne<MonthlyColumn>().WithMany().HasForeignKey(x => x.ColumnId).OnDelete(DeleteBehavior.NoAction);
    }
}
