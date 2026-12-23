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
    OkanameBalance[] Balances, string? ConnectionId = null);
public record OkanameMovement(string Id, string ProductId, DateOnly Date, string Description, Money Amount);
public record OkanameImportBatch(OkanameProduct[] Products, OkanameMovement[] Movements, int Omitted);

public sealed class OkanameReadException(string message) : Exception(message);

public sealed class OkanameClient(HttpClient http, IOptions<OkanameOptions> configuration)
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    static readonly TimeZoneInfo Santiago = TimeZoneInfo.FindSystemTimeZoneById("America/Santiago");
    const int PageSize = 200;
    const int MaxRows = 10000;
    readonly OkanameOptions options = configuration.Value;

    public async Task<OkanameImportBatch> Read(DateTimeOffset now, CancellationToken ct)
    {
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, Santiago).DateTime);
        var from = today.AddDays(1 - options.HistoryDays);
        var scope = new Dictionary<string, string?>();
        if (options.Institution.Length != 0) scope["institution"] = options.Institution;
        var products = await GetPage<ProviderPage<ProviderProduct>>("/api/me/products", scope, ct);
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
            var page = await GetPage<ProviderPage<ProviderMovement>>("/api/me/transactions", scope, ct);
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
                movements.Add(new(row.Id, row.ProductId, row.Date, Display(row.Description, "Movimiento de Okaname"), new(row.Currency, minor.Value)));
            }
            offset += page.Rows.Length;
            if (offset == expected) break;
        }
        return new(supported.Select(MapProduct).ToArray(), movements.ToArray(), omitted);
    }

    static OkanameProduct MapProduct(ProviderProduct product)
    {
        var balances = (product.Balances ?? []).Where(b => b is not null && Factor(b.Currency) != 0)
            .Select(b => new OkanameBalance(b.Currency, ToMinor(b.Available, b.Currency), ToMinor(b.Limit, b.Currency),
                ToMinor(b.Calculated?.Breakdown?.Available, b.Currency), b.Calculated is not null)).ToArray();
        var type = product.Type switch { "credit_card" => "credit-card", "depositary_account" => "depositary", _ => "credit-line" };
        var last4 = product.Last4 is { Length: 4 } suffix && suffix.All(char.IsAsciiDigit) ? suffix : null;
        return new(product.Id, type, Display(product.Name, "Producto de Okaname"), Display(product.Institution?.Name, "Institución sin nombre"),
            last4, product.UpdatedAt, balances, product.ConnectionId);
    }

    async Task<T> GetPage<T>(string route, Dictionary<string, string?> query, CancellationToken ct) where T : class
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, QueryHelpers.AddQueryString(route, query));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", options.PublicKey);
        request.Headers.Add("X-Secret-Key", options.SecretKey);
        try
        {
            using var response = await http.SendAsync(request, ct);
            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
                throw new OkanameReadException("Okaname rechazó el acceso. Verifica el ambiente, las llaves y el tipo de cuenta Persona.");
            if (response.StatusCode == HttpStatusCode.TooManyRequests)
                throw new OkanameReadException("Okaname limitó temporalmente las consultas. Intenta más tarde.");
            if (response.StatusCode == HttpStatusCode.PaymentRequired)
                throw new OkanameReadException("Okaname requiere un plan habilitado para esta operación en live.");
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
    record ProviderPage<T>(T[] Rows, int Total);
    record ProviderInstitution(string? Name);
    record ProviderProduct(string Id, string Type, string? Name, string? Last4, DateTimeOffset UpdatedAt,
        ProviderInstitution? Institution, ProviderBalance[]? Balances, string? ConnectionId);
    record ProviderBalance(string Currency, decimal? Available, decimal? Limit, CalculatedBalance? Calculated);
    record CalculatedBalance(CalculatedBreakdown? Breakdown);
    record CalculatedBreakdown(decimal? Available);
    record ProviderMovement(string Id, string ProductId, DateOnly Date, string Description, decimal? Amount, string Currency);
}
