using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Minori.Api.Accounts;

namespace Minori.Api.Finance;

public static class FinanceEndpoints
{
    public static void MapFinance(this WebApplication app)
    {
        var finance=app.MapGroup("/api/v1/finance").WithTags("Finanzas personales");
        finance.MapGet("/", Get).Produces<FinancialSnapshot>();
        finance.MapPost("/commands", Execute).Produces<FinancialSnapshot>().ProducesProblem(400).ProducesProblem(409);
    }

    static async Task<FinancialProfile> Profile(MinoriDb db, Guid owner, CancellationToken ct)
    {
        var profile=await db.FinancialProfiles.SingleOrDefaultAsync(p=>p.AccountId==owner,ct);
        if(profile!=null)return profile;
        // Earlier API-only accounts have no server-side financial profile. Provision an empty one
        // once, without reading or importing any previous browser storage.
        var initial=FinanceRules.NewProfile(owner);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO financial_profiles ("AccountId", "Revision", "DataJson")
            VALUES ({owner}, 0, CAST({initial.DataJson} AS jsonb))
            ON CONFLICT ("AccountId") DO NOTHING
            """,ct);
        return await db.FinancialProfiles.SingleAsync(p=>p.AccountId==owner,ct);
    }
    static FinancialSnapshot Snapshot(FinancialProfile profile)=>new(profile.Revision,FinanceRules.Read(profile));
    static async Task<IResult> Get(HttpContext context,MinoriDb db,CancellationToken ct)
    {
        var session=await AccountEndpoints.Current(context,db,ct);
        if(session==null||!AccountEndpoints.MatchesOwner(context,session))return Results.Unauthorized();
        return Results.Ok(Snapshot(await Profile(db,session.AccountId,ct)));
    }
    static async Task<IResult> Execute(FinanceCommand command,HttpContext context,MinoriDb db,CancellationToken ct)
    {
        var session=await AccountEndpoints.Current(context,db,ct);
        if(session==null||!AccountEndpoints.MatchesOwner(context,session))return Results.Unauthorized();
        var profile=await Profile(db,session.AccountId,ct);
        if(command.Revision!=profile.Revision)return Conflict();
        try
        {
            var next=FinanceRules.Apply(FinanceRules.Read(profile),session.AccountId,command);
            profile.DataJson=JsonSerializer.Serialize(next,FinanceRules.Json);
            profile.Revision++;
            await db.SaveChangesAsync(ct);
            return Results.Ok(new FinancialSnapshot(profile.Revision,next));
        }
        catch(FinanceException ex){return Results.Problem(statusCode:400,detail:ex.Message);}
        catch(DbUpdateConcurrencyException){return Conflict();}
    }
    static IResult Conflict()=>Results.Problem(statusCode:409,detail:"Tus registros cambiaron en otra sesión. Revisa los datos actualizados antes de volver a guardar.");
}
