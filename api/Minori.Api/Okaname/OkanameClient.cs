using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Options;
using Minori.Api.Finance;

namespace Minori.Api.Okaname;

public record OkanameBalance(string Currency, long? AvailableMinor, long? LimitMinor, long? SpendableMinor, bool Calculated);
public record OkanameProduct(string Id, string Type, string Name, string Institution, string? Last4, DateTimeOffset ObservedAt,
    string ConnectionStatus, OkanameBalance[] Balances, string? ArtworkUrl, string? LogoUrl, string? ConnectionId = null);
public record OkanameMovement(string Id, string ProductId, DateOnly Date, string Description, Money Amount, string? BillingStatus, bool? IsTransfer = null);
public record OkanameBill(string ProductId, string Currency, DateOnly BillingDate, DateOnly? DueDate, long BilledMinor, long? MinimumPaymentMinor);
public record OkanameSnapshot(DateTimeOffset UpdatedAt, DateOnly From, DateOnly To, OkanameProduct[] Products,
    OkanameMovement[] Movements, int OmittedMovements, bool ArtworkUnavailable, OkanameBill[]? Bills = null, bool HasBillingAccess = false);

public sealed class OkanameReadException(string message) : Exception(message);
public sealed class OkanameLinkPendingException : Exception;
public sealed class OkanameLinkExpiredException : Exception;

public sealed class OkanameClient(HttpClient http, IOptions<OkanameOptions> configuration)
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    static readonly TimeZoneInfo Santiago = TimeZoneInfo.FindSystemTimeZoneById("America/Santiago");
    const int PageSize = 200;
    const int MaxRows = 10000;
    readonly OkanameOptions options = configuration.Value;

    public record LinkIntent(Guid Id, string ConnectorToken, DateTimeOffset ExpiresAt);
    public record ExchangedLink(Guid Id, Guid LinkIntentId, string Token, string InstitutionCode);

    public async Task<LinkIntent> CreateLinkIntent(CancellationToken ct)
    {
        using var request = CreateRequest(HttpMethod.Post, "/api/link-intents");
        request.Content = JsonContent.Create(new { mode = "connect", country = "CL", credentialStorage = "user_choice", tokenFormat = "typed-v1" });
        var intent = await Send<LinkIntent>(request, ct);
        if (intent.Id == Guid.Empty || intent.ConnectorToken is null || !OkanameOptions.ValidKey(intent.ConnectorToken, "connector_token_")
            || intent.ExpiresAt <= DateTimeOffset.UtcNow)
            throw new OkanameReadException("Okaname devolvió un intento de conexión incompleto.");
        return intent;
    }

    public async Task<ExchangedLink> ExchangeLinkIntent(Guid intentId, CancellationToken ct)
    {
        using var request = CreateRequest(HttpMethod.Post, "/api/link-tokens/exchange");
        request.Content = JsonContent.Create(new { linkIntentId = intentId });
        var link = await Send<ExchangedLink>(request, ct, exchangingLink: true);
        if (link.Id == Guid.Empty || link.LinkIntentId != intentId || link.Token is null || !OkanameOptions.ValidKey(link.Token, "link_token_")
            || link.InstitutionCode is not { Length: >= 1 and <= 100 } || !link.InstitutionCode.All(c => char.IsAsciiLetterOrDigit(c) || c is '_' or '-'))
            throw new OkanameReadException("Okaname devolvió un vínculo de conexión incompleto.");
        return link;
    }

    public async Task<OkanameSnapshot> Read(DateTimeOffset now, CancellationToken ct, IReadOnlyCollection<string>? storedLinks = null)
    {
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, Santiago).DateTime);
        var from = today.AddDays(1 - options.HistoryDays);
        var scope = new Dictionary<string, string?>();
        if (options.Institution.Length != 0) scope["institution"] = options.Institution;
        var products = await GetPage<ProviderPage<ProviderProduct>>("/api/me/products", scope, null, ct);
        if (products.Rows is null || products.Total != products.Rows.Length || products.Rows.Any(p => p is null || string.IsNullOrEmpty(p.Id))
            || products.Rows.Select(p => p.Id).Distinct(StringComparer.Ordinal).Count() != products.Rows.Length)
            throw new OkanameReadException("Okaname devolvió una lista de productos incompleta.");
        var supported = products.Rows.Where(p => p.Type is "credit_card" or "depositary_account" or "depositary_account_credit_line").ToArray();
        var productIds = supported.Select(p => p.Id).ToHashSet(StringComparer.Ordinal);
        scope["from"] = from.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        scope["to"] = today.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        scope["limit"] = PageSize.ToString(CultureInfo.InvariantCulture);
        var movements = new List<OkanameMovement>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var omitted = 0;
        int? expected = null;
        for (var offset = 0; ;)
        {
            scope["offset"] = offset.ToString(CultureInfo.InvariantCulture);
            var page = await GetPage<ProviderPage<ProviderMovement>>("/api/me/transactions", scope, null, ct);
            if (page.Total is < 0 or > MaxRows)
                throw new OkanameReadException("El período contiene demasiados movimientos. Reduce HistoryDays para volver a leerlo.");
            expected ??= page.Total;
            if (expected != page.Total || page.Rows is null || page.Rows.Length != Math.Min(PageSize, page.Total - offset))
                throw new OkanameReadException("El historial de Okaname cambió durante la lectura. Vuelve a actualizar.");
            foreach (var row in page.Rows)
            {
                if (row is null || string.IsNullOrEmpty(row.Id) || !seen.Add(row.Id))
                    throw new OkanameReadException("Okaname devolvió un movimiento incompleto o repetido.");
                var minor = ToMinor(row.Amount, row.Currency);
                if (!productIds.Contains(row.ProductId) || minor is null or 0) { omitted++; continue; }
                if (row.Date < from || row.Date > today)
                    throw new OkanameReadException("Okaname devolvió un movimiento fuera del período consultado.");
                movements.Add(new(row.Id, row.ProductId, row.Date, Display(row.Description, "Movimiento de Okaname"), new(row.Currency, minor.Value),
                    row.BillingStatus is "billed" or "unbilled" ? row.BillingStatus : null));
            }
            offset += page.Rows.Length;
            if (offset == expected) break;
        }
        var details = await ReadDetails(supported, movements, (storedLinks ?? []).Concat(options.LinkTokens), ct);
        return new(now, from, today, supported.Select(p => MapProduct(p, details.Skins.GetValueOrDefault(p.Id))).ToArray(),
            movements.Select(m => details.Transfers.TryGetValue(m.Id, out var transfer) ? m with { IsTransfer = transfer } : m).ToArray(),
            omitted, details.Unavailable, details.Bills.ToArray(), details.HasBillingAccess);
    }

    async Task<LinkedDetails> ReadDetails(ProviderProduct[] products, List<OkanameMovement> movements, IEnumerable<string> linkTokens, CancellationToken ct)
    {
        var result = new LinkedDetails();
        if (products.Length == 0) return result;
        var byId = products.ToDictionary(p => p.Id, StringComparer.Ordinal);
        var movementIds = movements.ToDictionary(m => m.Id, m => m.ProductId, StringComparer.Ordinal);
        var read = new HashSet<string>(StringComparer.Ordinal);
        foreach (var token in linkTokens.Distinct(StringComparer.Ordinal).Take(20))
        {
            if (!OkanameOptions.ValidKey(token, "link_token_")) { result.Unavailable = true; continue; }
            Delta<ArtRow> page;
            try { page = await GetPage<Delta<ArtRow>>("/api/products", [], token, ct); }
            catch (OkanameReadException) { result.Unavailable = true; continue; }
            foreach (var row in page.New ?? [])
            {
                if (row?.Id is not { } id || !byId.TryGetValue(id, out var product) || !read.Add(id)) continue;
                if (row.Classification?.Skin is { } skin) result.Skins[id] = skin;
                var path = "/api/products/" + Uri.EscapeDataString(id);
                if (product.Type == "credit_card") await ReadBills(path, id, token, result, ct);
                if (movementIds.ContainsValue(id)) await ReadTransfers(path, id, token, movementIds, result, ct);
            }
        }
        return result;
    }

    async Task ReadBills(string path, string id, string token, LinkedDetails result, CancellationToken ct)
    {
        try
        {
            var bills = await GetPage<Delta<ProviderBill>>(path + "/credit-card-bills", [], token, ct);
            result.HasBillingAccess = true;
            foreach (var row in bills.New ?? [])
            {
                if (row is null) continue;
                var billed = ToMinor(row.TotalBilledAmount, row.Currency);
                if (billed is not (>= 0) || (row.CurrentBillDate ?? row.ClosingBillingDate) is not { } date) continue;
                var payment = ToMinor(row.MinimumPaymentAmount, row.Currency);
                var minimum = payment >= 0 && payment <= billed ? payment : null;
                result.Bills.Add(new(id, row.Currency, date, row.DueDate >= date ? row.DueDate : null, billed.Value, minimum));
            }
        }
        catch (OkanameReadException) { result.Unavailable = true; }
    }

    async Task ReadTransfers(string path, string product, string token, Dictionary<string, string> movementIds, LinkedDetails result, CancellationToken ct)
    {
        try
        {
            var moves = await GetPage<Delta<EnrichedMovement>>(path + "/transactions", [], token, ct);
            foreach (var row in moves.New ?? [])
                if (row?.Id is { } id && row.Enrichment?.IsTransfer is { } transfer && movementIds.GetValueOrDefault(id) == product)
                    result.Transfers[id] = transfer;
        }
        catch (OkanameReadException) { result.Unavailable = true; }
    }

    OkanameProduct MapProduct(ProviderProduct product, Skin? skin)
    {
        var balances = (product.Balances ?? []).Where(b => b is not null && Factor(b.Currency) != 0)
            .Select(b => new OkanameBalance(b.Currency, ToMinor(b.Available, b.Currency), ToMinor(b.Limit, b.Currency),
                ToMinor(b.Calculated?.Breakdown?.Available, b.Currency), b.Calculated is not null)).ToArray();
        var type = product.Type switch { "credit_card" => "credit-card", "depositary_account" => "depositary", _ => "credit-line" };
        var last4 = product.Last4 is { Length: 4 } suffix && suffix.All(char.IsAsciiDigit) ? suffix : null;
        return new(product.Id, type, Display(product.Name, "Producto de Okaname"), Display(product.Institution?.Name, "Institución sin nombre"),
            last4, product.UpdatedAt, product.ConnectionStatus, balances,
            type == "credit-card" ? options.ImageUrl(skin?.ArtUrl) ?? options.ImageUrl(product.Classification?.Skin?.ArtUrl) : null,
            options.ImageUrl(skin?.LogoUrl) ?? options.ImageUrl(product.Classification?.Skin?.LogoUrl) ?? options.ImageUrl(product.Institution?.IconUrl), product.ConnectionId);
    }

    async Task<T> GetPage<T>(string route, Dictionary<string, string?> query, string? linkToken, CancellationToken ct) where T : class
    {
        using var request = CreateRequest(HttpMethod.Get, QueryHelpers.AddQueryString(route, query));
        if (linkToken is not null) request.Headers.Add("X-Link-Token", linkToken);
        return await Send<T>(request, ct);
    }

    HttpRequestMessage CreateRequest(HttpMethod method, string route)
    {
        var request = new HttpRequestMessage(method, route);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", options.PublicKey);
        request.Headers.Add("X-Secret-Key", options.SecretKey);
        return request;
    }

    async Task<T> Send<T>(HttpRequestMessage request, CancellationToken ct, bool exchangingLink = false) where T : class
    {
        try
        {
            using var response = await http.SendAsync(request, ct);
            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
                throw new OkanameReadException("Okaname rechazó el acceso. Verifica el ambiente, las llaves y el tipo de cuenta Persona.");
            if (response.StatusCode == HttpStatusCode.TooManyRequests)
                throw new OkanameReadException("Okaname limitó temporalmente las consultas. Intenta más tarde.");
            if (response.StatusCode == HttpStatusCode.PaymentRequired)
                throw new OkanameReadException("Okaname requiere un plan habilitado para esta operación en live.");
            if (exchangingLink && response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Gone)
                throw new OkanameLinkExpiredException();
            if (exchangingLink && response.StatusCode == HttpStatusCode.Conflict)
            {
                var problem = await response.Content.ReadFromJsonAsync<ProviderError>(Json, ct);
                if (problem?.Code == "LINK_NOT_READY") throw new OkanameLinkPendingException();
                throw new OkanameReadException("Okaname no pudo completar la sincronización inicial del banco.");
            }
            if (!response.IsSuccessStatusCode) throw new OkanameReadException("No se pudo leer desde Okaname. Se conserva la última actualización.");
            var result = await response.Content.ReadFromJsonAsync<Envelope<T>>(Json, ct);
            return result is { Success: true, Data: not null } ? result.Data : throw new OkanameReadException("Okaname devolvió una respuesta incompleta.");
        }
        catch (JsonException) { throw new OkanameReadException("Okaname devolvió un formato inesperado."); }
        catch (HttpRequestException) { throw new OkanameReadException("No se pudo conectar con Okaname."); }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { throw new OkanameReadException("Okaname tardó demasiado en responder."); }
    }

    static int Factor(string currency) => currency switch { "CLP" => 1, "USD" => 100, "CLF" => 10000, _ => 0 };

    static long? ToMinor(decimal? value, string currency)
    {
        var factor = Factor(currency);
        if (value is null || factor == 0) return null;
        if (Math.Abs(value.Value) > FinanceRules.MaxMinor / (decimal)factor)
            throw new OkanameReadException("Un monto de Okaname está fuera del rango exacto de Minori.");
        var minor = value.Value * factor;
        if (minor != decimal.Truncate(minor)) throw new OkanameReadException("Un monto de Okaname tiene una precisión incompatible con su moneda.");
        return (long)minor;
    }

    static string Display(string? value, string fallback) => string.IsNullOrWhiteSpace(value) ? fallback : value.Trim()[..Math.Min(value.Trim().Length, 240)];

    record Envelope<T>(bool Success, T? Data);
    record ProviderError(string? Code);
    record ProviderPage<T>(T[] Rows, int Total);
    record ProviderInstitution(string Name, string? IconUrl);
    record ProviderProduct(string Id, string Type, string Name, string? Last4, DateTimeOffset UpdatedAt, string ConnectionStatus,
        ProviderInstitution? Institution, ProviderBalance[] Balances, Classification? Classification, string? ConnectionId);
    record ProviderBalance(string Currency, decimal? Available, decimal? Limit, CalculatedBalance? Calculated);
    record CalculatedBalance(CalculatedBreakdown? Breakdown);
    record CalculatedBreakdown(decimal? Available);
    record ProviderMovement(string Id, string ProductId, DateOnly Date, string Description, decimal Amount, string Currency, string? BillingStatus);
    record Delta<T>(T[] New);
    record ArtRow(string Id, Classification? Classification);
    record Classification(Skin? Skin);
    record Skin(string? ArtUrl, string? LogoUrl);
    record ProviderBill(string Currency, DateOnly? CurrentBillDate, DateOnly? ClosingBillingDate, DateOnly? DueDate,
        decimal? TotalBilledAmount, decimal? MinimumPaymentAmount);
    record EnrichedMovement(string Id, MovementEnrichment? Enrichment);
    record MovementEnrichment(bool? IsTransfer);
    sealed class LinkedDetails
    {
        public Dictionary<string, Skin> Skins { get; } = new(StringComparer.Ordinal);
        public Dictionary<string, bool> Transfers { get; } = new(StringComparer.Ordinal);
        public List<OkanameBill> Bills { get; } = [];
        public bool Unavailable { get; set; }
        public bool HasBillingAccess { get; set; }
    }
}
