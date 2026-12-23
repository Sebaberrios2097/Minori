using Microsoft.Extensions.Options;
using Minori.Api.Accounts;

namespace Minori.Api.Okaname;

public static class OkanameConnectorEndpoints
{
    public static void MapOkanameConnector(this RouteGroupBuilder group)
    {
        var connector = group.MapGroup("/connector");
        connector.MapGet("/", Status);
        connector.MapPost("/intents", Start).RequireRateLimiting("okaname-connector");
        connector.MapPost("/intents/{intentId:guid}/complete", Complete).RequireRateLimiting("okaname-connector");
    }

    static async Task<IResult> Status(HttpContext context, MinoriDb db, IOptions<OkanameOptions> config, OkanameLinkStore links, CancellationToken ct)
    {
        var options = config.Value;
        var denied = await Denied(context, db, options, ct);
        if (denied is not null) return denied;
        if (!options.IsConfigured || options.Environment != "live") return Results.Ok(new { available = false });
        return options.ConnectorEnabled
            ? Results.Ok(new { available = true, ready = true, links = await links.List(ct) })
            : Results.Ok(new { available = true, ready = false });
    }

    static async Task<IResult> Start(HttpContext context, MinoriDb db, IOptions<OkanameOptions> config, OkanameClient client,
        OkanameLinkStore links, CancellationToken ct)
    {
        var options = config.Value;
        var denied = await Denied(context, db, options, ct);
        if (denied is not null) return denied;
        if (!options.ConnectorEnabled) return NotConfigured();
        try
        {
            var intent = await client.CreateLinkIntent(ct);
            await links.Add(intent.Id, ct);
            return Results.Ok(new { intentId = intent.Id, intent.ConnectorToken, intent.ExpiresAt, publicKey = options.PublicKey });
        }
        catch (OkanameReadException ex) { return Results.Problem(statusCode: 502, detail: ex.Message); }
    }

    static async Task<IResult> Complete(Guid intentId, HttpContext context, MinoriDb db, IOptions<OkanameOptions> config,
        OkanameClient client, OkanameLinkStore links, CancellationToken ct)
    {
        var options = config.Value;
        var denied = await Denied(context, db, options, ct);
        if (denied is not null) return denied;
        if (!options.ConnectorEnabled) return NotConfigured();
        var intent = await links.Find(intentId, ct);
        if (intent is null) return Results.NotFound();
        if (intent.InstitutionCode is not null) return Results.Ok(new { pending = false });

        // Okaname binds the exchange to this owner-scoped intent and allows replay after its initial sync.
        try
        {
            var link = await client.ExchangeLinkIntent(intentId, ct);
            await links.Complete(intentId, link.Id, link.InstitutionCode, link.Token, ct);
            return Results.Ok(new { pending = false });
        }
        catch (OkanameLinkPendingException) { return Results.Ok(new { pending = true }); }
        catch (OkanameLinkExpiredException)
        {
            await links.RemoveExpired(intentId, ct);
            return Results.Problem(statusCode: 410, detail: "El intento de conexión venció. Inicia un vínculo nuevo desde Cuentas.");
        }
        catch (OkanameReadException ex) { return Results.Problem(statusCode: 502, detail: ex.Message); }
    }

    static async Task<IResult?> Denied(HttpContext context, MinoriDb db, OkanameOptions options, CancellationToken ct)
    {
        var session = await AccountEndpoints.Current(context, db, ct);
        if (session is null || !AccountEndpoints.MatchesOwner(context, session)) return Results.Unauthorized();
        return session.AccountId == options.OwnerId ? null : Results.NotFound();
    }

    static IResult NotConfigured() => Results.Problem(statusCode: 503, detail: "El conector de Okaname requiere configurar su almacenamiento en Minori.");
}
