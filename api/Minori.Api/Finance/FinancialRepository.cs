using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Minori.Api.Accounts;

namespace Minori.Api.Finance;

// SQL-managed relational tables; the aggregate is reconstructed only for the current API contract.
internal static class FinancialRepository
{
    public sealed class SnapshotRow
    {
        public long Revision { get; set; }
        public string Data { get; set; } = null!;
    }

    internal static async Task<FinancialSnapshot?> Read(MinoriDb db, Guid owner, CancellationToken ct)
    {
        var row = await db.Database.SqlQuery<SnapshotRow>($"""
            SELECT "Revision", minori_read_finance("AccountId")::text AS "Data"
            FROM financial_profiles WHERE "AccountId" = {owner}
            """).SingleOrDefaultAsync(ct);
        if (row is null) return null;
        var data = JsonSerializer.Deserialize<FinancialData>(row.Data, FinanceRules.Json)
            ?? throw new InvalidOperationException("Perfil financiero inválido.");
        // Refresh the read projection without writing or advancing the owner's revision.
        // Stable occurrence IDs are persisted on the next successful command.
        return new(row.Revision, FinanceRules.RefreshRecurring(data));
    }

    // Caller must hold a database transaction (registration or legacy account provisioning).
    internal static async Task Initialize(MinoriDb db, Guid owner, CancellationToken ct)
    {
        var inserted = await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO financial_profiles ("AccountId", "Revision") VALUES ({owner}, 0)
            ON CONFLICT ("AccountId") DO NOTHING
            """, ct);
        if (inserted == 1) await Write(db, owner, FinanceRules.Initial(owner), ct);
    }

    internal static async Task<bool> Advance(MinoriDb db, Guid owner, long revision, CancellationToken ct)
        => await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE financial_profiles SET "Revision" = "Revision" + 1
            WHERE "AccountId" = {owner} AND "Revision" = {revision}
            """, ct) == 1;

    internal static async Task Write(MinoriDb db, Guid owner, FinancialData data, CancellationToken ct)
    {
        if (db.Database.CurrentTransaction is null) throw new InvalidOperationException("Financial writes require a transaction.");
        var payload = JsonSerializer.Serialize(data, FinanceRules.Json);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT minori_write_finance({owner}, CAST({payload} AS jsonb))", ct);
    }
}
