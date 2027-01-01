using System.Diagnostics;
using Microsoft.AspNetCore.StaticFiles;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
builder.Services.AddControllers();
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();
builder.Services.AddDbContext<TabakaKesim.Data.AppDbContext>();

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowReactApp",
        builder => builder.WithOrigins("http://localhost:3000")
                          .AllowAnyMethod()
                          .AllowAnyHeader());
});

var app = builder.Build();

// Ensure Database Created
using (var scope = app.Services.CreateScope())
{
   var db = scope.ServiceProvider.GetRequiredService<TabakaKesim.Data.AppDbContext>();
   db.Database.EnsureCreated();
}

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

//app.UseHttpsRedirection();

app.UseCors("AllowReactApp");

// Adında sürüm olan dosyalar dışında her şey sunucuya sorulur; böylece telefon eski sayfada kalmaz
var types = new FileExtensionContentTypeProvider();
types.Mappings[".apk"] = "application/vnd.android.package-archive";
var files = new StaticFileOptions
{
    ContentTypeProvider = types,
    OnPrepareResponse = c => c.Context.Response.Headers.CacheControl =
        c.Context.Request.Path.StartsWithSegments("/static") ? "public, max-age=31536000, immutable" : "no-cache"
};
app.UseStaticFiles(files);
app.MapControllers();
app.MapGet("/api/health", () => "ok");
app.MapFallbackToFile("index.html", files);

// Masaüstünde çift tıklayınca tarayıcı açılsın; sunucuda gerek yok
if (OperatingSystem.IsWindows() && !app.Environment.IsDevelopment())
app.Lifetime.ApplicationStarted.Register(() =>
{
    try
    {
        Process.Start(new ProcessStartInfo("http://localhost:5000") { UseShellExecute = true });
    }
    catch (Exception ex)
    {
        Console.WriteLine($"Could not open browser: {ex.Message}");
    }
});

app.Run();
