namespace Minori.Api.Okaname;

public sealed class OkanameOptions
{
    public Guid OwnerId { get; init; }
    public string Environment { get; init; } = "test";
    public string PublicKey { get; init; } = "";
    public string SecretKey { get; init; } = "";
    public string Institution { get; init; } = "";
    public int HistoryDays { get; init; } = 365;

    public bool IsConfigured => OwnerId != Guid.Empty && Environment is "test" or "live"
        && ValidKey(PublicKey, $"pk_{Environment}_") && ValidKey(SecretKey, $"sk_{Environment}_")
        && HistoryDays is >= 1 and <= 730 && Institution.Length <= 100;

    static bool ValidKey(string value, string prefix) => value.Length > prefix.Length && value.Length <= 4096
        && value.StartsWith(prefix, StringComparison.Ordinal) && value.All(c => char.IsAsciiLetterOrDigit(c) || c is '_' or '-' or '.');
}
