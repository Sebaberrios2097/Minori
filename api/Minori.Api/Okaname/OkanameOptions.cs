using System.Security.Cryptography;

namespace Minori.Api.Okaname;

public sealed class OkanameOptions
{
    public Guid OwnerId { get; init; }
    public string Environment { get; init; } = "test";
    public string PublicKey { get; init; } = "";
    public string SecretKey { get; init; } = "";
    public string Institution { get; init; } = "";
    public int HistoryDays { get; init; } = 365;
    public int RefreshMinutes { get; init; }
    public string[] LinkTokens { get; init; } = [];
    public string[] ImageOrigins { get; init; } = [];
    public string LinkStorageKey { get; init; } = "";

    public bool IsConfigured => OwnerId != Guid.Empty && Environment is "test" or "live"
        && ValidKey(PublicKey, $"pk_{Environment}_") && ValidKey(SecretKey, $"sk_{Environment}_")
        && HistoryDays is >= 1 and <= 730 && Institution.Length <= 100;

    public bool ConnectorEnabled
    {
        get
        {
            if (!IsConfigured || Environment != "live") return false;
            var valid = TryGetLinkStorageKey(out var key);
            CryptographicOperations.ZeroMemory(key);
            return valid;
        }
    }

    internal bool TryGetLinkStorageKey(out byte[] key)
    {
        key = new byte[32];
        return Convert.TryFromBase64String(LinkStorageKey, key, out var size) && size == key.Length;
    }

    public string[] AllowedImageOrigins => ImageOrigins
        .Select(Origin)
        .OfType<string>()
        .Distinct(StringComparer.OrdinalIgnoreCase)
        .ToArray();

    public string? ImageUrl(string? value)
    {
        if (value is null || value.Length > 2048 || !Uri.TryCreate(value, UriKind.Absolute, out var uri)
            || uri.Scheme != Uri.UriSchemeHttps || uri.UserInfo.Length != 0 || uri.Fragment.Length != 0) return null;
        return AllowedImageOrigins.Contains(uri.GetLeftPart(UriPartial.Authority), StringComparer.OrdinalIgnoreCase) ? uri.AbsoluteUri : null;
    }

    static string? Origin(string value) => Uri.TryCreate(value, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps
        && uri.UserInfo.Length == 0 && uri.AbsolutePath == "/" && uri.Query.Length == 0 && uri.Fragment.Length == 0
        && !string.IsNullOrEmpty(uri.IdnHost) ? uri.GetLeftPart(UriPartial.Authority) : null;

    internal static bool ValidKey(string value, string prefix) => value.Length > prefix.Length && value.Length <= 4096
        && value.StartsWith(prefix, StringComparison.Ordinal) && value.All(c => char.IsAsciiLetterOrDigit(c) || c is '_' or '-' or '.');
}
