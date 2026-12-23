using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Minori.Api.Accounts;
using Minori.Api.Finance;

namespace Minori.Api.Okaname;

public static class OkanameEndpoints
{
    public static void MapOkaname(this WebApplication app)
    {
        var group = app.MapGroup("/api/v1/okaname").WithTags("Importación de Okaname");
        group.MapGet("/", Availability);
        group.MapPost("/import", Import).RequireRateLimiting("okaname-import");
    }

    static async Task<IResult> Availability(HttpContext context, MinoriDb db, IOptions<OkanameOptions> config, CancellationToken ct)
    {
        var session = await AccountEndpoints.Current(context, db, ct);
        if (session is null || !AccountEndpoints.MatchesOwner(context, session)) return Results.Unauthorized();
        return Results.Ok(new { available = config.Value.IsConfigured && session.AccountId == config.Value.OwnerId });
    }

    static async Task<IResult> Import(HttpContext context, MinoriDb db, IOptions<OkanameOptions> config, OkanameClient client, CancellationToken ct)
    {
        var session = await AccountEndpoints.Current(context, db, ct);
        if (session is null || !AccountEndpoints.MatchesOwner(context, session)) return Results.Unauthorized();
        var options = config.Value;
        if (!options.IsConfigured || session.AccountId != options.OwnerId) return Results.NotFound();

        try
        {
            var batch = await client.Read(DateTimeOffset.UtcNow, ct);
            var current = await FinancialRepository.Read(db, session.AccountId, ct);
            if (current is null) return Results.NotFound();
            var result = FinanceRules.ImportOkaname(current.Data, session.AccountId, options.Environment, batch);

            if (result.ChangedProducts > 0 || result.Imported > 0 || result.Matched > 0)
            {
                await using var transaction = await db.Database.BeginTransactionAsync(ct);
                if (!await FinancialRepository.Advance(db, session.AccountId, current.Revision, ct))
                    return Results.Problem(statusCode: 409, detail: "Tus registros cambiaron. Vuelve a traer los datos de Okaname.");
                await FinancialRepository.Write(db, session.AccountId, result.Data, ct);
                await transaction.CommitAsync(ct);
            }

            return Results.Ok(new { result.ChangedProducts, result.AmbiguousProducts, result.Imported, result.Matched, result.AlreadyImported,
                result.UnmatchedProducts, result.AmbiguousMovements, batch.Omitted });
        }
        catch (OkanameReadException ex) { return Results.Problem(statusCode: 502, detail: ex.Message); }
        catch (FinanceException ex) { return Results.Problem(statusCode: 400, detail: ex.Message); }
    }
}
