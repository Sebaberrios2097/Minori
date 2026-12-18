using System.Threading.RateLimiting;
using System.Net;
using Npgsql;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Minori.Api.Accounts;
using Minori.Api.Finance;

if (args.Contains("--healthcheck", StringComparer.Ordinal))
{
    using var client = new HttpClient { Timeout = TimeSpan.FromSeconds(5) };
    try { Environment.ExitCode = (await client.GetAsync("http://127.0.0.1:8080/api/v1/health")).IsSuccessStatusCode ? 0 : 1; }
    catch (HttpRequestException) { Environment.ExitCode = 1; }
    catch (TaskCanceledException) { Environment.ExitCode = 1; }
    return;
}
var builder = WebApplication.CreateBuilder(args.Where(a => a != "--migrate").ToArray());
builder.Services.AddProblemDetails();
builder.Services.AddOpenApi();
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
    options.SerializerOptions.RespectRequiredConstructorParameters = true;
    options.SerializerOptions.RespectNullableAnnotations = true;
    options.SerializerOptions.UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow;
});
builder.Services.AddDbContext<MinoriDb>(options => options.UseNpgsql(DatabaseConnection.Resolve(builder.Configuration)));
builder.Services.AddScoped<IPasswordHasher<Account>, PasswordHasher<Account>>();
builder.Services.Configure<PasswordHasherOptions>(options => options.IterationCount = 210_000);
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 512 * 1024);
var renderProxy = builder.Configuration.GetValue<bool>("Minori:RenderProxy") && builder.Configuration["RENDER"] == "true";
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext,string>(context =>
        context.Request.Path.StartsWithSegments("/api/v1/auth") && HttpMethods.IsPost(context.Request.Method)
            ? RateLimitPartition.GetConcurrencyLimiter("auth", _ => new ConcurrencyLimiterOptions { PermitLimit = 4, QueueLimit = 0 })
            : RateLimitPartition.GetNoLimiter("other"));
    options.AddPolicy("auth", context => RateLimitPartition.GetFixedWindowLimiter(
        ClientKey(context, renderProxy),
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
});

var app = builder.Build();
if (args.Contains("--migrate", StringComparer.Ordinal))
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<MinoriDb>().Database.MigrateAsync();
    return;
}
app.UseExceptionHandler();
// Render terminates and redirects HTTP at its public ingress. Never trust arbitrary
// X-Forwarded-Proto/Host headers or redirect the internal HTTP health checks.
if (!app.Environment.IsDevelopment() && !renderProxy) app.UseHttpsRedirection();
app.Use(async (context, next) =>
{
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["X-Frame-Options"] = "DENY";
    context.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    context.Response.Headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";
    context.Response.Headers["Content-Security-Policy"] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
    if (!app.Environment.IsDevelopment()) context.Response.Headers["Strict-Transport-Security"] = "max-age=31536000";
    // The public landing page can be indexed; account pages must not be.
    if (context.Request.Path != "/" && context.Request.Path != "/privacidad" && context.Request.Path != "/terminos")
        context.Response.Headers["X-Robots-Tag"] = "noindex, nofollow";
    await next();
});
app.Use(async (context, next) =>
{
    if (context.Request.Path.StartsWithSegments("/api/v1"))
    {
        context.Response.Headers.CacheControl = "no-store";
        // No CORS is enabled. This non-simple header is mandatory for every write,
        // including login/logout, preventing cross-origin form submissions.
        if (!HttpMethods.IsGet(context.Request.Method) && !HttpMethods.IsHead(context.Request.Method)
            && context.Request.Headers["X-Minori-Request"] != "1")
        {
            await Results.Problem(statusCode: 403, detail: "Solicitud no permitida.").ExecuteAsync(context);
            return;
        }

    }
    await next();
});
app.UseRateLimiter();
if (app.Environment.IsDevelopment()) app.MapOpenApi();
app.MapGet("/api/v1/health", async (MinoriDb db,CancellationToken ct) =>
    await db.Database.CanConnectAsync(ct) && !(await db.Database.GetPendingMigrationsAsync(ct)).Any()
        ? Results.Ok(new { status = "ok", version = "v1" })
        : Results.Problem(statusCode:503,detail:"Base de datos no disponible.")).WithTags("Estado");
app.MapAccounts();
app.MapFinance();
app.UseDefaultFiles();
var contentTypes = new FileExtensionContentTypeProvider();
contentTypes.Mappings[".md"] = "text/markdown";
app.UseStaticFiles(new StaticFileOptions { ContentTypeProvider = contentTypes, OnPrepareResponse = ctx =>
{
    ctx.Context.Response.Headers.CacheControl = ctx.File.Name == "index.html" ? "no-cache" : "public, max-age=3600";
} });
// Unknown API routes must not receive the SPA index.
app.Map("/api/{**path}", () => Results.NotFound());
app.MapFallbackToFile("index.html");
app.Run();

static string ClientKey(HttpContext context, bool renderProxy)
{
    // Render documents that ingress writes the first X-Forwarded-For address.
    // Only use it in the explicitly configured platform deployment, never locally.
    if (renderProxy)
    {
        var first = context.Request.Headers["X-Forwarded-For"].ToString().Split(',')[0].Trim();
        if (IPAddress.TryParse(first, out var address)) return address.ToString();
    }
    return context.Connection.RemoteIpAddress?.ToString() ?? "unknown";
}

public static class DatabaseConnection
{
    public static string Resolve(IConfiguration config)
    {
        var url = config["DATABASE_URL"];
        if (string.IsNullOrWhiteSpace(url))
            return config.GetConnectionString("Minori") ?? throw new InvalidOperationException("Configura la conexión PostgreSQL.");
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) ||
            uri.Scheme is not ("postgres" or "postgresql") || string.IsNullOrEmpty(uri.Host) ||
            !string.IsNullOrEmpty(uri.Query) || !string.IsNullOrEmpty(uri.Fragment))
            throw new InvalidOperationException("DATABASE_URL no es una URL PostgreSQL interna válida.");
        var credentials = uri.UserInfo.Split(':', 2);
        var database = Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/'));
        if (credentials.Length != 2 || database.Length == 0 || credentials.Any(string.IsNullOrEmpty))
            throw new InvalidOperationException("DATABASE_URL no contiene los datos de conexión requeridos.");
        return new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host, Port = uri.Port > 0 ? uri.Port : 5432,
            Database = database, Username = Uri.UnescapeDataString(credentials[0]),
            Password = Uri.UnescapeDataString(credentials[1]),
            SslMode = SslMode.Prefer, MaxPoolSize = 20, Timeout = 10, CommandTimeout = 30
        }.ConnectionString;
    }
}