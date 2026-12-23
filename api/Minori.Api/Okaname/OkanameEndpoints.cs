using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Minori.Api.Accounts;
using Minori.Api.Finance;

namespace Minori.Api.Okaname;

public static class OkanameEndpoints
{
    public static void MapOkaname(this WebApplication app)
    {
        var group = app.MapGroup("/api/v1/okaname").WithTags("Okaname Persona");
        group.MapGet("/", Get);
        group.MapPost("/refresh", Refresh);
        group.MapPost("/reconcile", Reconcile);
        group.MapOkanameConnector();
    }

    public record ReconcileRequest(DateTimeOffset SnapshotAt, long Revision, bool Apply = false,
        Dictionary<string,string>? Products = null, Dictionary<string,string>? Movements = null);

    static async Task<IResult> Reconcile(ReconcileRequest request, HttpContext context, MinoriDb db, OkanameSync sync, OkanameLinkStore links,
        IOptions<OkanameOptions> config, CancellationToken ct)
    {
        var session = await AccountEndpoints.Current(context, db, ct);
        if (session is null || !AccountEndpoints.MatchesOwner(context, session)) return Results.Unauthorized();
        var options = config.Value;
        if (!options.IsConfigured || session.AccountId != options.OwnerId) return Results.NotFound();
        var source = await sync.ReadSaved(ct);
        var current = await FinancialRepository.Read(db, session.AccountId, ct);
        IResult Conflict() => Results.Problem(statusCode:409, detail:"Minori u Okaname tienen datos nuevos. Vuelve a traer los datos antes de continuar.");
        if (source is null || source.UpdatedAt != request.SnapshotAt || current?.Revision != request.Revision) return Conflict();
        try
        {
            var plan = FinanceRules.ReconcileOkaname(current!.Data, session.AccountId, options.Environment, source, request.Products, request.Movements);
            var applied = request.Apply && plan.Data != null;
            if (applied)
            {
                await using var transaction = await db.Database.BeginTransactionAsync(ct);
                if (!await FinancialRepository.Advance(db, session.AccountId, request.Revision, ct)) return Conflict();
                await FinancialRepository.Write(db, session.AccountId, plan.Data!, ct);
                await transaction.CommitAsync(ct);
            }
            return Results.Ok(new { plan.Products, plan.Movements, plan.NewProducts, plan.LinkedProducts, plan.NewMovements,
                plan.LinkedMovements, plan.Statements, source.HasBillingAccess, source.ArtworkUnavailable, source.OmittedMovements,
                cardsWithoutArtwork = source.Products.Count(p => p.Type == "credit-card" && p.ArtworkUrl is null),
                artworkOriginsConfigured = options.AllowedImageOrigins.Length > 0,
                artworkLinkConfigured = options.LinkTokens.Any(token => OkanameOptions.ValidKey(token, "link_token_"))
                    || options.ConnectorEnabled && (await links.List(ct)).Any(link => link.InstitutionCode != null),
                applied, ready = plan.Data != null });
        }
        catch (FinanceException ex) { return Results.Problem(statusCode:400, detail:ex.Message); }
    }

    static async Task<IResult> Get(HttpContext context, MinoriDb db, OkanameSync sync, IOptions<OkanameOptions> config, CancellationToken ct)
    {
        var session = await AccountEndpoints.Current(context, db, ct);
        if (session is null || !AccountEndpoints.MatchesOwner(context, session)) return Results.Unauthorized();
        var options = config.Value;
        if (!options.IsConfigured || session.AccountId != options.OwnerId) return Results.Ok(new { available = false });
        return Results.Ok(new { available = true, environment = options.Environment, snapshot = await sync.ReadSaved(ct) });
    }

    static async Task<IResult> Refresh(HttpContext context, MinoriDb db, OkanameSync sync, IOptions<OkanameOptions> config, CancellationToken ct)
    {
        var session = await AccountEndpoints.Current(context, db, ct);
        if (session is null || !AccountEndpoints.MatchesOwner(context, session)) return Results.Unauthorized();
        var options = config.Value;
        if (!options.IsConfigured || session.AccountId != options.OwnerId) return Results.NotFound();
        try
        {
            var updated = await sync.Refresh(ct);
            return updated is null ? Results.Problem(statusCode:409, detail:"Ya se está actualizando Okaname.")
                : Results.Ok(new { available = true, environment = options.Environment, snapshot = updated });
        }
        catch (OkanameReadException ex) { return Results.Problem(statusCode:502, detail:ex.Message); }
    }
}

public sealed class OkanameSync(IServiceScopeFactory scopes, IOptions<OkanameOptions> config)
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    readonly OkanameOptions options = config.Value;
    readonly SemaphoreSlim gate = new(1);

    public async Task<OkanameSnapshot?> ReadSaved(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        return await ReadSaved(scope.ServiceProvider.GetRequiredService<MinoriDb>(), ct);
    }

    async Task<OkanameSnapshot?> ReadSaved(MinoriDb db, CancellationToken ct)
    {
        var json = await db.Database.SqlQuery<string>($"""
            SELECT payload::text AS "Value" FROM okaname_snapshots
            WHERE account_id={options.OwnerId} AND environment={options.Environment} AND institution={options.Institution}
            """).SingleOrDefaultAsync(ct);
        var saved = json is null ? null : JsonSerializer.Deserialize<OkanameSnapshot>(json, Json);
        return saved is null ? null : saved with { Products = saved.Products.Select(p => p with
            { ArtworkUrl = options.ImageUrl(p.ArtworkUrl), LogoUrl = options.ImageUrl(p.LogoUrl) }).ToArray() };
    }

    public async Task<OkanameSnapshot?> Refresh(CancellationToken ct)
    {
        if (!options.IsConfigured || !await gate.WaitAsync(0, ct)) return null;
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<MinoriDb>();
            if (!await db.Accounts.AnyAsync(a => a.Id == options.OwnerId, ct)) return null;
            var previous = await ReadSaved(db, ct);
            var client = scope.ServiceProvider.GetRequiredService<OkanameClient>();
            var requestedAt = DateTimeOffset.UtcNow;
            var tokens = options.ConnectorEnabled
                ? await scope.ServiceProvider.GetRequiredService<OkanameLinkStore>().ReadTokens(ct)
                : [];
            var next = await client.Read(requestedAt, ct, tokens);
            if (next.ArtworkUnavailable && previous is not null)
            {
                var byId = previous.Products.ToDictionary(p => p.Id);
                next = next with { Products = next.Products.Select(p => p.ArtworkUrl is null && byId.TryGetValue(p.Id, out var old)
                    ? p with { ArtworkUrl = old.ArtworkUrl } : p).ToArray() };
            }
            var json = JsonSerializer.Serialize(next, Json);
            var rows = await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO okaname_snapshots (account_id, environment, institution, requested_at, payload)
                SELECT a."Id", {options.Environment}, {options.Institution}, {requestedAt}, CAST({json} AS jsonb)
                FROM accounts a WHERE a."Id" = {options.OwnerId} FOR KEY SHARE OF a
                ON CONFLICT (account_id, environment, institution) DO UPDATE
                SET requested_at=EXCLUDED.requested_at, payload=EXCLUDED.payload
                WHERE okaname_snapshots.requested_at < EXCLUDED.requested_at
                """, ct);
            return rows == 1 ? next : await ReadSaved(db, ct);
        }
        finally { gate.Release(); }
    }
}

public sealed class OkanameWorker(OkanameSync sync, IOptions<OkanameOptions> config, ILogger<OkanameWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var options = config.Value;
        if (!options.IsConfigured || options.RefreshMinutes <= 0) return;
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(Math.Clamp(options.RefreshMinutes, 5, 1440)));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try { await sync.Refresh(stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception ex) { logger.LogWarning("No se pudo actualizar Okaname ({ErrorType}).", ex.GetType().Name); }
        }
    }
}
