using System.Globalization;
using Minori.Api.Okaname;

namespace Minori.Api.Finance;

public record OkanameImportResult(FinancialData Data, int ChangedProducts, int AmbiguousProducts, int Imported, int Matched,
    int AlreadyImported, int UnmatchedProducts, int AmbiguousMovements);

public static partial class FinanceRules
{
    public static OkanameImportResult ImportOkaname(FinancialData data, Guid owner, string environment, OkanameImportBatch batch)
    {
        Require(environment is "test" or "live", "Ambiente de Okaname inválido.");
        var prefix = $"okaname-{environment}-";
        var existingProducts = data.Products.ToDictionary(p => p.Id);
        var products = new Dictionary<string, Product>(existingProducts);
        var destinations = ImportOkanameProducts(products, batch.Products, prefix);
        var transactions = data.Transactions.ToDictionary(t => t.Id);
        var known = data.Transactions.Where(t => t.OkanameKey != null).Select(t => t.OkanameKey!).ToHashSet();
        var candidates = data.Transactions.Where(t => t.OkanameKey == null).ToLookup(t => (t.ProductId, t.Date, t.Amount));
        var claimed = new HashSet<string>();
        var groups = batch.Movements.ToLookup(m => (m.ProductId, m.Date, m.Amount));
        var imported = 0;
        var matched = 0;
        var alreadyImported = 0;
        var unmatchedProducts = 0;
        var ambiguous = 0;

        foreach (var movement in batch.Movements)
        {
            var key = prefix + movement.Id;
            Require(movement.Id.Length > 0 && Id(key), "Okaname informó un identificador de movimiento inválido.");
            if (known.Contains(key))
            {
                alreadyImported++;
                continue;
            }
            if (!destinations.TryGetValue(movement.ProductId, out var product))
            {
                unmatchedProducts++;
                continue;
            }

            var date = movement.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
            var name = movement.Description[..Math.Min(90, movement.Description.Length)];
            var matches = candidates[(product.Id, date, movement.Amount)];
            if (matches.Any())
            {
                var normalized = Normalize(name);
                var exact = matches.Where(t => Normalize(t.Description) == normalized || Normalize(t.Name) == normalized).ToArray();
                if (exact.Length == 1 && groups[(movement.ProductId, movement.Date, movement.Amount)].Count() == 1 && claimed.Add(exact[0].Id))
                {
                    transactions[exact[0].Id] = exact[0] with { OkanameKey = key };
                    matched++;
                }
                else ambiguous++;
                continue;
            }

            Require(!transactions.ContainsKey(key), "Un movimiento ya usa el identificador de Okaname.");
            var kind = movement.Amount.Minor < 0 ? "expense" : "income";
            transactions.Add(key, new(key, product.Id, name, name, movement.Amount, date, kind, "okaname") { OkanameKey = key });
            imported++;
        }

        var changedProducts = products.Values.Count(p => !existingProducts.TryGetValue(p.Id, out var old) || !Same(old, p));
        var result = ApplyRulesToNewMovements(data, data with { Products = products.Values.ToArray(), Transactions = transactions.Values.ToArray() });
        Validate(result, owner);
        return new(result, changedProducts, batch.Products.Length - destinations.Count, imported, matched, alreadyImported, unmatchedProducts, ambiguous);
    }

    static Dictionary<string, Product> ImportOkanameProducts(Dictionary<string, Product> products, OkanameProduct[] sources, string prefix)
    {
        var linked = products.Values.Where(p => p.OkanameKey != null).ToDictionary(p => p.OkanameKey!);
        var manual = products.Values.Where(p => p.Active && p.OkanameKey == null).ToLookup(p => (p.Type, Normalize(p.InstitutionName ?? "")));
        var destinations = new Dictionary<string, Product>();
        var inferred = new List<(OkanameProduct Source, Product Product)>();
        foreach (var source in sources)
        {
            var key = prefix + source.Id;
            Require(source.Id.Length > 0 && Id(key), "Okaname informó un identificador de producto inválido.");
            if (linked.TryGetValue(key, out var product))
            {
                if (product.Active && product.Type == source.Type) Register(source, product);
                continue;
            }
            var plausible = manual[(source.Type, Normalize(source.Institution))]
                .Where(p => source.Last4 is null || p.Last4 is null || p.Last4 == source.Last4).ToArray();
            var exact = plausible.Where(p => source.Last4 is not null && p.Last4 == source.Last4).ToArray();
            if (exact.Length == 1) inferred.Add((source, exact[0]));
            else if (plausible.Length == 0 && !products.ContainsKey(key)) Register(source, null);
        }

        foreach (var match in inferred.GroupBy(m => m.Product.Id).Where(group => group.Count() == 1).Select(group => group.Single()))
            Register(match.Source, match.Product);

        var deposits = sources.Where(p => p.Type == "depositary").ToLookup(p => p.ConnectionId);
        foreach (var source in sources.Where(p => p.Type == "credit-line" && !string.IsNullOrEmpty(p.ConnectionId)))
        {
            if (!destinations.TryGetValue(source.Id, out var line) || line.LinkedDepositAccountId is not null) continue;
            var candidates = deposits[source.ConnectionId].Take(2).ToArray();
            if (candidates.Length == 1 && destinations.TryGetValue(candidates[0].Id, out var deposit))
                products[line.Id] = line with { LinkedDepositAccountId = deposit.Id };
        }
        return destinations;

        void Register(OkanameProduct source, Product? existing)
        {
            var key = prefix + source.Id;
            var product = MergeOkanameProduct(existing, source, key);
            products[product.Id] = product;
            destinations.Add(source.Id, product);
        }
    }

    static Product MergeOkanameProduct(Product? existing, OkanameProduct source, string key)
    {
        if (existing?.ObservedAt > source.ObservedAt) return existing;
        var product = existing ?? new Product(key, source.Name[..Math.Min(70, source.Name.Length)], "CL", source.Type, "okaname", true, []);
        var updated = product with { Source = "okaname", OkanameKey = key, ObservedAt = source.ObservedAt,
            InstitutionName = product.InstitutionName ?? source.Institution[..Math.Min(60, source.Institution.Length)], Last4 = product.Last4 ?? source.Last4 };
        if (source.Type == "depositary")
        {
            var reading = source.Balances.FirstOrDefault(b => b.Currency == (product.AvailableBalance?.Currency ?? "CLP"))
                ?? (product.AvailableBalance is null ? source.Balances.FirstOrDefault() : null);
            var minor = reading?.Calculated == true ? reading.SpendableMinor : reading?.AvailableMinor;
            return reading is not null && minor is not null
                ? updated with { AvailableBalance = new(reading.Currency, minor.Value), CalculatedBalance = reading.Calculated }
                : updated;
        }

        var balances = product.CreditBalances.ToDictionary(b => b.Currency);
        foreach (var reading in source.Balances)
        {
            if (reading.LimitMinor is not { } limit || reading.AvailableMinor is not { } available || limit < 0 || available > limit) continue;
            var used = (decimal)limit - available;
            if (used > MaxMinor) continue;
            balances[reading.Currency] = new(reading.Currency, limit, (long)used, Math.Max(0, available));
        }
        return updated with { CreditBalances = balances.Values.ToArray() };
    }
}
