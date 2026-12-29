using backend.Data;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddControllers();
builder.Services.AddProblemDetails();
builder.Services.AddScoped<ConfigurationStore>();
builder.Services.AddScoped<ProjectDataStore>();
builder.Services.AddScoped<ProjectTemplateConversionService>();
builder.Services.AddScoped<WorkspaceStore>();
builder.Services.AddScoped<LocalizationStore>();
builder.Services.AddScoped<ProjectDocumentStore>();
builder.Services.AddSingleton<ProjectDocumentStorage>();
builder.Services.AddDbContext<KkvDbContext>(options => options.UseSqlServer(
    builder.Configuration.GetConnectionString("DefaultConnection")
    ?? throw new InvalidOperationException("Missing DefaultConnection.")));
var app = builder.Build();
if (args.Contains("--seed-values"))
{
    if (!app.Environment.IsDevelopment()) throw new InvalidOperationException("Seed is development-only.");
    var path = args[Array.IndexOf(args, "--seed-values") + 1];
    var document = System.Text.Json.JsonSerializer.Deserialize<backend.Models.ProjectDataDocument>(
        await File.ReadAllTextAsync(path), new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web))
        ?? throw new InvalidOperationException("Invalid data seed file.");
    using var scope = app.Services.CreateScope();
    await scope.ServiceProvider.GetRequiredService<ProjectDataStore>().Save(document, CancellationToken.None, initialize: true);
    return;
}
if (args.Contains("--seed-configuration"))
{
    if (!app.Environment.IsDevelopment()) throw new InvalidOperationException("Seed is development-only.");
    var path = args[Array.IndexOf(args, "--seed-configuration") + 1];
    var document = System.Text.Json.JsonSerializer.Deserialize<backend.Models.ConfigurationDocument>(
        await File.ReadAllTextAsync(path), new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web))
        ?? throw new InvalidOperationException("Invalid seed file.");
    using var scope = app.Services.CreateScope();
    await scope.ServiceProvider.GetRequiredService<ConfigurationStore>().Save(document, CancellationToken.None, initialize: true);
    return;
}
if (args.Contains("--seed-demo"))
{
    if (!app.Environment.IsDevelopment()) throw new InvalidOperationException("Demo seed is development-only.");
    using var scope = app.Services.CreateScope();
    await DevelopmentSeed.Run(scope.ServiceProvider.GetRequiredService<KkvDbContext>());
    return;
}
app.UseExceptionHandler();
app.MapControllers();
app.MapGet("/api/health", async (KkvDbContext db, CancellationToken ct) =>
    await db.Database.CanConnectAsync(ct) ? Results.Ok(new { status = "ok" }) : Results.StatusCode(503));
app.Run();
