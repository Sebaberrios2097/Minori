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

    static async Task<FinancialSnapshot> Profile(MinoriDb db, Guid owner, CancellationToken ct)
    {
        var existing = await FinancialRepository.Read(db, owner, ct);
        if (existing is not null) return existing;
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await FinancialRepository.Initialize(db, owner, ct);
        var initial = await FinancialRepository.Read(db, owner, ct) ?? throw new InvalidOperationException("Perfil ausente.");
        await transaction.CommitAsync(ct);
        return initial;
    }
    static async Task<IResult> Get(HttpContext context,MinoriDb db,CancellationToken ct)
    {
        var session=await AccountEndpoints.Current(context,db,ct);
        if(session==null||!AccountEndpoints.MatchesOwner(context,session))return Results.Unauthorized();
        return Results.Ok(await Profile(db,session.AccountId,ct));
    }
    static async Task<IResult> Execute(FinanceCommand command,HttpContext context,MinoriDb db,CancellationToken ct)
    {
        var session=await AccountEndpoints.Current(context,db,ct);
        if(session==null||!AccountEndpoints.MatchesOwner(context,session))return Results.Unauthorized();
        var profile=await Profile(db,session.AccountId,ct);
        if(command.Revision!=profile.Revision)return Conflict();
        try
        {
            if (command.Preview && command.Kind != "import-kane-expenses")
                return Results.Problem(statusCode:400,detail:"Esta operación no admite vista previa.");
            var next=FinanceRules.Apply(profile.Data,session.AccountId,command);
            if (command.Preview) return Results.Ok(new FinancialSnapshot(profile.Revision,next));
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            if (!await FinancialRepository.Advance(db,session.AccountId,profile.Revision,ct)) return Conflict();
            await FinancialRepository.Write(db,session.AccountId,next,ct);
            await transaction.CommitAsync(ct);
            return Results.Ok(new FinancialSnapshot(profile.Revision+1,next));
        }
        catch(FinanceException ex){return Results.Problem(statusCode:400,detail:ex.Message);}
    }
    static IResult Conflict()=>Results.Problem(statusCode:409,detail:"Tus registros cambiaron en otra sesión. Revisa los datos actualizados antes de volver a guardar.");
}
