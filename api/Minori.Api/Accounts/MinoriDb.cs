using Microsoft.EntityFrameworkCore;
using Minori.Api.Finance;

namespace Minori.Api.Accounts;

public sealed class Account
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string Email { get; set; }
    public required string Alias { get; set; }
    public required string PasswordHash { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    // Conservar las columnas no nulas y todas las evidencias históricas; vacío = sin declaración.
    // public string AdultVersion { get; set; } = "1";
    public string AdultVersion { get; set; } = "";
    // public string TermsVersion { get; set; } = AccountEndpoints.LegalVersion;
    public string TermsVersion { get; set; } = "";
    // public string PrivacyVersion { get; set; } = AccountEndpoints.LegalVersion;
    public string PrivacyVersion { get; set; } = "";
    public string? TestVersion { get; set; }
    public DateTimeOffset? LegalAcceptedAt { get; set; }
    public bool AnalyticsActive { get; set; }
    public DateTimeOffset? AnalyticsRecordedAt { get; set; }
}

public sealed class AccountSession
{
    public required string TokenHash { get; set; }
    public Guid AccountId { get; set; }
    public Account Account { get; set; } = null!;
    public DateTimeOffset ExpiresAt { get; set; }
}

public sealed class MinoriDb(DbContextOptions<MinoriDb> options) : DbContext(options)
{
    public DbSet<Account> Accounts => Set<Account>();
    public DbSet<AccountSession> Sessions => Set<AccountSession>();
    public DbSet<FinancialProfile> FinancialProfiles => Set<FinancialProfile>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        var account = builder.Entity<Account>();
        account.ToTable("accounts");
        account.HasIndex(x => x.Email).IsUnique();
        account.Property(x => x.Email).HasMaxLength(254);
        account.Property(x => x.Alias).HasMaxLength(40);
        account.Property(x => x.PasswordHash).HasMaxLength(512);
        var session = builder.Entity<AccountSession>();
        session.ToTable("account_sessions");
        session.HasKey(x => x.TokenHash);
        session.Property(x => x.TokenHash).HasMaxLength(64);
        session.HasIndex(x => x.ExpiresAt);
        session.HasOne(x => x.Account).WithMany().HasForeignKey(x => x.AccountId).OnDelete(DeleteBehavior.Cascade);
        var finance = builder.Entity<FinancialProfile>();
        finance.ToTable("financial_profiles", table => table.HasCheckConstraint("CK_financial_profiles_revision", "\"Revision\" >= 0"));
        finance.HasKey(x => x.AccountId);
        finance.Property(x => x.Revision).IsConcurrencyToken();
        finance.Property(x => x.DataJson).HasColumnType("jsonb");
        finance.HasOne(x => x.Account).WithOne().HasForeignKey<FinancialProfile>(x => x.AccountId).OnDelete(DeleteBehavior.Cascade);
    }
}
