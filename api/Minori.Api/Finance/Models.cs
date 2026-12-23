using System.Text.Json.Serialization;

namespace Minori.Api.Finance;

public record Money(string Currency, long Minor);
public record CreditBalance(string Currency, long LimitMinor, long UsedMinor, long AvailableMinor);
public record StatementAmount(string Currency, long BilledMinor, long? MinimumPaymentMinor = null);
public record KaneDeposit(Product Account, Product? LinkedLine = null);
public record CreditStatement(string BillingDate, StatementAmount[] Amounts, string? DueDate = null);
public record Appearance(string? BackgroundColor = null, string? AccentColor = null, string? TextColor = null,
    string? TextColorMode = null, string? Pattern = null);
public record Product(string Id, string Name, string Country, string Type, string Source, bool Active, CreditBalance[] CreditBalances)
{
    public string? Alias { get; init; }
    public string? InstitutionCode { get; init; }
    public string? InstitutionName { get; init; }
    public string? AccountKind { get; init; }
    public string? Last4 { get; init; }
    public bool? CardBlocked { get; init; }
    public string? CardDelinquency { get; init; }
    public string? CardBrand { get; init; }
    public Money? AvailableBalance { get; init; }
    public string? LinkedDepositAccountId { get; init; }
    public string? BillingMode { get; init; }
    public string? PaymentMode { get; init; }
    public int? BillingDay { get; init; }
    public int? PaymentDay { get; init; }
    public string? NextBillingDate { get; init; }
    public string? LastBillingDate { get; init; }
    public string? PaymentDueDate { get; init; }
    public string? NextPaymentDueDate { get; init; }
    public StatementAmount[]? StatementAmounts { get; init; }
    public CreditStatement[]? StatementHistory { get; init; }
    public Appearance? Appearance { get; init; }
    public bool? SystemManaged { get; init; }
    public string? BalanceReferenceDate { get; init; }
    public string? OkanameKey { get; init; }
    public DateTimeOffset? ObservedAt { get; init; }
    public string? ArtworkUrl { get; init; }
    public bool? CalculatedBalance { get; init; }
}
public record InstallmentPlan(int TotalCount, int PaidCount, long FinancedMinor, string FirstPaymentDate);
public record CommitmentLink(string CommitmentId, long Minor, bool Refund = false);
public record Category(string Id, string Name, string Color, string Uses, string? ParentId = null, string? Icon = null);
public record Transaction(string Id, string ProductId, string Name, string Description, Money Amount, string Date, string Kind, string Source,
    string? Note = null, string? CategoryId = null, string? CounterpartId = null)
{
    public bool? IncludedOnReferenceDate { get; init; }
    public InstallmentPlan? InstallmentPlan { get; init; }
    public CommitmentLink? CommitmentLink { get; init; }
    public string? OkanameKey { get; init; }
    public string? BillingStatus { get; init; }
    public bool? RulesLocked { get; init; }
}
public record DueItem(string Id, [property:JsonIgnore(Condition=JsonIgnoreCondition.Never)] string? Date, long AmountMinor, long PaidMinor);
public record Frequency(int Every, string Unit);
public record ScheduleEnd(string Kind, int? Count = null, string? Date = null);
public record Schedule(string FirstDate, Frequency Frequency, ScheduleEnd End);
public record Commitment(string Id, string Name, string Direction, string Currency, string Type, DueItem[] DueItems,
    string? Description = null, string? CategoryId = null, Schedule? Schedule = null, string? CardProductId = null);
public record Instrument(string Id, string ProductId, string Type, string Name, string? Last4 = null, string? Brand = null);
public record FinancialData(Product[] Products, Instrument[] Instruments, Transaction[] Transactions, Category[] Categories, Commitment[] Commitments,
    string? DefaultMovementProductId = null)
{
    public MovementRule[] MovementRules { get; init; } = [];
}
public record MovementRuleCondition(string Field, string Operator, string? Value = null, Money? Amount = null, long? UpperMinor = null);
public record MovementRuleAction(string? CategoryId = null, string? Kind = null, string? CounterpartProductId = null);
public record MovementRule(string Id, string Name, bool Enabled, MovementRuleCondition[] Conditions, MovementRuleAction Action);
public record FinancialSnapshot(long Revision, FinancialData Data);
public record FinancialEdit(string Date, long Minor, string Kind, string ProductId, string? DestinationId = null);
public record MovementEdit(string Name, string? Note = null, string? CategoryId = null, FinancialEdit? Financial = null, bool UpdateCommitmentLink = false, CommitmentLink? CommitmentLink = null);
public record FinanceCommand(long Revision, string Kind)
{
    public Product? Product { get; init; }
    public Product? LinkedLine { get; init; }
    public Category? Category { get; init; }
    public string? CategoryId { get; init; }
    public string? ProductId { get; init; }
    public Transaction[]? Transactions { get; init; }
    public Product[]? KaneCards { get; init; }
    public KaneDeposit[]? KaneDeposits { get; init; }
    public bool Preview { get; init; }
    public string? MovementId { get; init; }
    public MovementEdit? Edit { get; init; }
    public Commitment? Commitment { get; init; }
    public string? CommitmentId { get; init; }
    public CreditStatement? Statement { get; init; }
    public string? EditingDate { get; init; }
    public bool Reconcile { get; init; }
    public CommitmentLink? Link { get; init; }
    public InstallmentPlan? InstallmentPlan { get; init; }
    public bool? IncludedOnReferenceDate { get; init; }
    public MovementRule? Rule { get; init; }
    public string? RuleId { get; init; }
    public int RuleDirection { get; init; }
    public bool ApplyToPast { get; init; }
}
public sealed class FinancialProfile
{
    public Guid AccountId { get; set; }
    public long Revision { get; set; }
    public Minori.Api.Accounts.Account Account { get; set; } = null!;
}
