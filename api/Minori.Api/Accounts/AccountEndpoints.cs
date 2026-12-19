using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Mvc;
using Minori.Api.Finance;

namespace Minori.Api.Accounts;

/* Uso privado: contrato legal suspendido.
public record RegisterRequest(string? Email, string? Alias, string? Password, string? Confirmation,
    bool Adult, bool Terms, bool Privacy, string? LegalVersion);
public record LoginRequest(string? Email, string? Password, bool Terms = false, bool Privacy = false, string? LegalVersion = null);
*/
public record RegisterRequest(string? Email, string? Alias, string? Password, string? Confirmation);
public record LoginRequest(string? Email, string? Password);
public record AliasRequest(string? Alias);
public record DeleteRequest(string? Password);

public record Profile(Guid Id, string Name, string Email, string Initials);
/*
public record Evidence(bool Accepted, string Version, DateTimeOffset RecordedAt);
public record EvidenceSet(Evidence Adult, Evidence Terms, Evidence Privacy);

public record AccountInfo(Profile Profile, DateTimeOffset CreatedAt, EvidenceSet Evidence);
*/
public record AccountInfo(Profile Profile, DateTimeOffset CreatedAt);
public record SessionDto(Guid UserId, long ExpiresAt);
public record SessionResponse(SessionDto Session, Profile User);

public static partial class AccountEndpoints
{
    // public const string LegalVersion = "1.0";
    const string CookieName = "minori_session";
    static readonly TimeSpan Lifetime = TimeSpan.FromHours(8);
    // Limit credential guessing by account as well as by client IP.
    static readonly PartitionedRateLimiter<string> LoginAttempts = PartitionedRateLimiter.Create<string,string>(
        email => RateLimitPartition.GetFixedWindowLimiter(email, _ => new FixedWindowRateLimiterOptions
        { PermitLimit = 8, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    // Use a dummy hash for unknown accounts to avoid skipping password work.
    static readonly Account Dummy = new() { Email = "", Alias = "", PasswordHash = new PasswordHasher<Account>(Microsoft.Extensions.Options.Options.Create(new PasswordHasherOptions { IterationCount = 210_000 })).HashPassword(null!, Convert.ToHexString(RandomNumberGenerator.GetBytes(32))) };

    public static void MapAccounts(this WebApplication app)
    {
        var auth = app.MapGroup("/api/v1/auth").WithTags("Cuenta");
        auth.MapPost("/register", Register).Produces<SessionResponse>().RequireRateLimiting("auth");
        auth.MapPost("/login", Login).Produces<SessionResponse>().RequireRateLimiting("auth");
        auth.MapPost("/logout", Logout);
        auth.MapGet("/session", GetSession).Produces<SessionResponse>();
        var me = app.MapGroup("/api/v1/account").WithTags("Perfil");
        me.MapGet("/", GetAccount).Produces<AccountInfo>();
        me.MapPatch("/alias", ChangeAlias).Produces<Profile>();
        me.MapDelete("/", DeleteAccount).RequireRateLimiting("auth");
    }

    static string NormalizeEmail(string? email) => (email ?? "").Trim().ToLowerInvariant();
    static bool ValidAlias(string alias) => alias.Length is >= 1 and <= 40;
    static bool ValidPassword(string? value) => value is { Length: >= 12 and <= 128 };
    [GeneratedRegex(@"^[^\s@]+@[^\s@]+\.[^\s@]+$", RegexOptions.CultureInvariant)]
    private static partial Regex EmailPattern();
    static IResult Error(string message, int status = 400) => Results.Problem(detail: message, statusCode: status);

    static Profile ToProfile(Account account) => new(account.Id, account.Alias, account.Email,
        string.Concat(account.Alias.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Take(2)
            .Select(word => StringInfo.GetNextTextElement(word))).ToUpper(CultureInfo.GetCultureInfo("es-CL")));

    /*
    static AccountInfo ToInfo(Account a) => new(ToProfile(a), a.CreatedAt,
        new(new(true, a.AdultVersion, a.CreatedAt), new(true, a.TermsVersion, a.LegalAcceptedAt!.Value),
            new(true, a.PrivacyVersion, a.LegalAcceptedAt.Value)));
    */
    static AccountInfo ToInfo(Account a) => new(ToProfile(a), a.CreatedAt);

    static string HashToken(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
    static CookieOptions Cookie(HttpContext context, DateTimeOffset? expires = null) => new()
    {
        HttpOnly = true, Secure = !context.RequestServices.GetRequiredService<IWebHostEnvironment>().IsDevelopment() || context.Request.IsHttps,
        SameSite = SameSiteMode.Strict, Path = "/api/v1", Expires = expires, IsEssential = true
    };

    internal static async Task<AccountSession?> Current(HttpContext context, MinoriDb db, CancellationToken ct)
    {
        if (!context.Request.Cookies.TryGetValue(CookieName, out var token) || token.Length != 43) return null;
        var hash = HashToken(token);
        var now = DateTimeOffset.UtcNow;
        return await db.Sessions.Include(s => s.Account).SingleOrDefaultAsync(s => s.TokenHash == hash && s.ExpiresAt > now /* && s.Account.TermsVersion == LegalVersion && s.Account.PrivacyVersion == LegalVersion && s.Account.LegalAcceptedAt != null */, ct);
    }

    static async Task<IResult> StartSession(HttpContext context, MinoriDb db, Account account, CancellationToken ct)
    {
        // Prune expired sessions for this account; they cannot be used for access.
        await db.Sessions.Where(s => s.AccountId == account.Id && s.ExpiresAt <= DateTimeOffset.UtcNow).ExecuteDeleteAsync(ct);
        var old = await Current(context, db, ct);
        if (old != null) db.Sessions.Remove(old);
        var token = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        var expiration = DateTimeOffset.UtcNow.Add(Lifetime);
        db.Sessions.Add(new() { TokenHash = HashToken(token), AccountId = account.Id, ExpiresAt = expiration });
        await db.SaveChangesAsync(ct);
        context.Response.Cookies.Append(CookieName, token, Cookie(context, expiration));
        return Results.Ok(new SessionResponse(new(account.Id, expiration.ToUnixTimeMilliseconds()), ToProfile(account)));
    }

    static async Task<IResult> Register(RegisterRequest input, HttpContext context, MinoriDb db, IPasswordHasher<Account> hasher, CancellationToken ct)
    {
        var email = NormalizeEmail(input.Email);
        var alias = (input.Alias ?? "").Trim();
        /*
        if (!input.Adult || !input.Terms || !input.Privacy || input.LegalVersion != LegalVersion)
            return Error("Confirma la mayoría de edad, los términos y la política de privacidad vigentes.");
        */
        if (email.Length > 254 || !EmailPattern().IsMatch(email)) return Error("Ingresa un correo electrónico válido.");
        if (!ValidAlias(alias)) return Error("El alias debe tener entre 1 y 40 caracteres.");
        if (!ValidPassword(input.Password) || input.Password != input.Confirmation) return Error("La contraseña debe tener entre 12 y 128 caracteres y coincidir con la confirmación.");
        // var account = new Account { Email = email, Alias = alias, PasswordHash = "", CreatedAt = DateTimeOffset.UtcNow, TermsVersion = LegalVersion, PrivacyVersion = LegalVersion, LegalAcceptedAt = DateTimeOffset.UtcNow };
        // No emitir evidencia ficticia ni alterar cuentas existentes.
        var account = new Account { Email = email, Alias = alias, PasswordHash = "", CreatedAt = DateTimeOffset.UtcNow };
        account.PasswordHash = hasher.HashPassword(account, input.Password!);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        db.Accounts.Add(account);
        try
        {
            await db.SaveChangesAsync(ct);
            await FinancialRepository.Initialize(db, account.Id, ct);
            var response = await StartSession(context, db, account, ct);
            await transaction.CommitAsync(ct);
            return response;
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        { return Error("No fue posible crear la cuenta con ese correo.", 409); }
    }

    static async Task<IResult> Login(LoginRequest input, HttpContext context, MinoriDb db, IPasswordHasher<Account> hasher, CancellationToken ct)
    {
        if (!ValidPassword(input.Password) || input.Email is null || input.Email.Length > 254) return Results.Unauthorized();
        var email = NormalizeEmail(input.Email);
        using var attempt = LoginAttempts.AttemptAcquire(email);
        if (!attempt.IsAcquired) return Error("Demasiados intentos. Intenta nuevamente en un minuto.", 429);
        var account = await db.Accounts.SingleOrDefaultAsync(a => a.Email == email, ct);
        var candidate = account ?? Dummy;
        var verification = hasher.VerifyHashedPassword(candidate, candidate.PasswordHash, input.Password!);
        if (account == null || verification == PasswordVerificationResult.Failed) return Results.Unauthorized();
        /* Uso privado: no exigir ni registrar renovación de aceptación.
        if (account.TermsVersion != LegalVersion || account.PrivacyVersion != LegalVersion || account.LegalAcceptedAt == null)
        {
            if (!input.Terms || !input.Privacy || input.LegalVersion != LegalVersion)
                return Error("Para continuar, lee y acepta los términos y la política de privacidad vigentes.", 428);
            account.TermsVersion = LegalVersion;
            account.PrivacyVersion = LegalVersion;
            account.LegalAcceptedAt = DateTimeOffset.UtcNow;
            await db.Sessions.Where(s => s.AccountId == account.Id).ExecuteDeleteAsync(ct);
        }
        */
        if (verification == PasswordVerificationResult.SuccessRehashNeeded) account.PasswordHash = hasher.HashPassword(account, input.Password!);
        return await StartSession(context, db, account, ct);
    }

    static async Task<IResult> GetSession(HttpContext context, MinoriDb db, CancellationToken ct)
    {
        var session = await Current(context, db, ct);
        return session == null ? Results.Unauthorized() : Results.Ok(new SessionResponse(new(session.AccountId, session.ExpiresAt.ToUnixTimeMilliseconds()), ToProfile(session.Account)));
    }

    internal static bool MatchesOwner(HttpContext context, AccountSession session) => Guid.TryParse(context.Request.Headers["X-Minori-Owner"].ToString(), out var owner) && owner == session.AccountId;

    static async Task<IResult> Logout(HttpContext context, MinoriDb db, CancellationToken ct)
    {
        var session = await Current(context, db, ct);
        if (session != null && !MatchesOwner(context, session)) return Error("La sesión cambió.", 409);
        if (session != null) { db.Sessions.Remove(session); await db.SaveChangesAsync(ct); }
        context.Response.Cookies.Delete(CookieName, Cookie(context));
        return Results.NoContent();
    }

    static async Task<IResult> GetAccount(HttpContext context, MinoriDb db, CancellationToken ct)
    {
        var session = await Current(context, db, ct);
        return session == null || !MatchesOwner(context, session) ? Results.Unauthorized() : Results.Ok(ToInfo(session.Account));
    }

    static async Task<IResult> ChangeAlias(AliasRequest input, HttpContext context, MinoriDb db, CancellationToken ct)
    {
        var session = await Current(context, db, ct);
        if (session == null || !MatchesOwner(context, session)) return Results.Unauthorized();
        var alias = (input.Alias ?? "").Trim();
        if (!ValidAlias(alias)) return Error("El alias debe tener entre 1 y 40 caracteres.");
        session.Account.Alias = alias;
        await db.SaveChangesAsync(ct);
        return Results.Ok(ToProfile(session.Account));
    }

    static async Task<IResult> DeleteAccount([FromBody] DeleteRequest input, HttpContext context, MinoriDb db, IPasswordHasher<Account> hasher, CancellationToken ct)
    {
        var session = await Current(context, db, ct);
        if (session == null || !MatchesOwner(context, session)) return Results.Unauthorized();
        if (!ValidPassword(input.Password) || hasher.VerifyHashedPassword(session.Account, session.Account.PasswordHash, input.Password!) == PasswordVerificationResult.Failed)
            return Error("La contraseña no es correcta.", 400);
        db.Accounts.Remove(session.Account);
        await db.SaveChangesAsync(ct);
        context.Response.Cookies.Delete(CookieName, Cookie(context));
        return Results.NoContent();
    }
}
