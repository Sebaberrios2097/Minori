using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Minori.Api.Accounts;

namespace Minori.Api.Okaname;

public sealed class OkanameLinkStore(MinoriDb db, IOptions<OkanameOptions> configuration)
{
    readonly OkanameOptions options = configuration.Value;
    const int NonceSize = 12;
    const int TagSize = 16;

    public record LinkState(Guid IntentId, DateTimeOffset CreatedAt, string? InstitutionCode);
    sealed record StoredLink(Guid LinkId, string EncryptedToken);

    public Task<LinkState[]> List(CancellationToken ct) => db.Database.SqlQuery<LinkState>($"""
        SELECT intent_id AS "IntentId", created_at AS "CreatedAt", institution_code AS "InstitutionCode"
        FROM okaname_connector_links
        WHERE account_id={options.OwnerId} AND environment={options.Environment}
          AND (completed_at IS NOT NULL OR created_at > now() - interval '7 days')
        ORDER BY created_at DESC
        """).ToArrayAsync(ct);

    public Task<LinkState?> Find(Guid intentId, CancellationToken ct) => db.Database.SqlQuery<LinkState>($"""
        SELECT intent_id AS "IntentId", created_at AS "CreatedAt", institution_code AS "InstitutionCode"
        FROM okaname_connector_links
        WHERE account_id={options.OwnerId} AND environment={options.Environment} AND intent_id={intentId}
          AND (completed_at IS NOT NULL OR created_at > now() - interval '7 days')
        """).SingleOrDefaultAsync(ct);

    public async Task Add(Guid intentId, CancellationToken ct)
    {
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM okaname_connector_links
            WHERE account_id={options.OwnerId} AND environment={options.Environment} AND completed_at IS NULL
              AND created_at <= now() - interval '7 days';
            INSERT INTO okaname_connector_links (account_id, environment, intent_id)
            VALUES ({options.OwnerId}, {options.Environment}, {intentId});
            """, ct);
    }

    public Task<int> Complete(Guid intentId, Guid linkId, string institutionCode, string token, CancellationToken ct)
    {
        var encrypted = Encrypt(linkId, token);
        return db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE okaname_connector_links SET link_id={linkId}, institution_code={institutionCode},
                encrypted_token={encrypted}, completed_at=now()
            WHERE account_id={options.OwnerId} AND environment={options.Environment} AND intent_id={intentId}
                AND completed_at IS NULL
            """, ct);
    }

    public Task<int> RemoveExpired(Guid intentId, CancellationToken ct) => db.Database.ExecuteSqlInterpolatedAsync($"""
        DELETE FROM okaname_connector_links
        WHERE account_id={options.OwnerId} AND environment={options.Environment} AND intent_id={intentId} AND completed_at IS NULL
        """, ct);

    public async Task<string[]> ReadTokens(CancellationToken ct)
    {
        if (!options.ConnectorEnabled) return [];
        var links = await db.Database.SqlQuery<StoredLink>($"""
            SELECT DISTINCT ON (link_id) link_id AS "LinkId", encrypted_token AS "EncryptedToken"
            FROM okaname_connector_links
            WHERE account_id={options.OwnerId} AND environment={options.Environment} AND completed_at IS NOT NULL
            ORDER BY link_id, completed_at DESC
            """).ToArrayAsync(ct);
        try { return links.Select(link => Decrypt(link.LinkId, link.EncryptedToken)).ToArray(); }
        catch (Exception ex) when (ex is CryptographicException or FormatException or ArgumentException)
        {
            throw new OkanameReadException("Minori no pudo abrir los vínculos guardados. Verifica la clave de almacenamiento del conector.");
        }
    }

    byte[] Context(Guid linkId) => Encoding.UTF8.GetBytes($"Minori.Okaname.Link:{options.OwnerId:N}:{options.Environment}:{linkId:N}");

    string Encrypt(Guid linkId, string token)
    {
        using var cipher = CreateCipher();
        var plaintext = Encoding.UTF8.GetBytes(token);
        try
        {
            var payload = new byte[NonceSize + TagSize + plaintext.Length];
            var nonce = payload.AsSpan(0, NonceSize);
            RandomNumberGenerator.Fill(nonce);
            cipher.Encrypt(nonce, plaintext, payload.AsSpan(NonceSize + TagSize), payload.AsSpan(NonceSize, TagSize), Context(linkId));
            return Convert.ToBase64String(payload);
        }
        finally { CryptographicOperations.ZeroMemory(plaintext); }
    }

    string Decrypt(Guid linkId, string encrypted)
    {
        using var cipher = CreateCipher();
        var payload = Convert.FromBase64String(encrypted);
        if (payload.Length <= NonceSize + TagSize) throw new CryptographicException();
        var plaintext = new byte[payload.Length - NonceSize - TagSize];
        try
        {
            cipher.Decrypt(payload.AsSpan(0, NonceSize), payload.AsSpan(NonceSize + TagSize), payload.AsSpan(NonceSize, TagSize), plaintext, Context(linkId));
            return Encoding.UTF8.GetString(plaintext);
        }
        finally { CryptographicOperations.ZeroMemory(plaintext); }
    }

    AesGcm CreateCipher()
    {
        if (!options.TryGetLinkStorageKey(out var key)) throw new CryptographicException();
        try { return new AesGcm(key, TagSize); }
        finally { CryptographicOperations.ZeroMemory(key); }
    }
}
