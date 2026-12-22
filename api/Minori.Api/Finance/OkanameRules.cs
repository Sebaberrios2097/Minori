using Minori.Api.Okaname;

namespace Minori.Api.Finance;

public record OkanameOption(string Id, string Label);
public record OkanameDecision(string Id, string Label, OkanameOption[] Options);
public record OkanamePlan(OkanameDecision[] Products, OkanameDecision[] Movements, int NewProducts, int LinkedProducts,
    int NewMovements, int LinkedMovements, int Statements, FinancialData? Data);

public static partial class FinanceRules
{
    public static OkanamePlan ReconcileOkaname(FinancialData data, Guid owner, string environment, OkanameSnapshot snapshot,
        IReadOnlyDictionary<string, string>? productChoices = null, IReadOnlyDictionary<string, string>? movementChoices = null)
    {
        Require(environment is "test" or "live", "Ambiente de Okaname inválido.");
        var prefix = $"okaname-{environment}-";
        var products = data.Products.ToDictionary(p => p.Id);
        var linkedProducts = data.Products.Where(p => p.OkanameKey != null).ToDictionary(p => p.OkanameKey!);
        var sourceIds = new Dictionary<string, string>(StringComparer.Ordinal);
        var productQuestions = new List<OkanameDecision>();
        var claimed = new HashSet<string>(StringComparer.Ordinal);
        var newProducts = 0;
        var linkedCount = 0;
        var statementCount = 0;
        foreach (var source in snapshot.Products)
        {
            var key = OkanameKey(prefix, source.Id);
            linkedProducts.TryGetValue(key, out var target);
            if (target is null)
            {
                var compatible = data.Products.Where(p => p.Active && p.Type == source.Type && p.OkanameKey == null).ToArray();
                var sameBank = compatible.Where(p => Normalize(p.InstitutionName ?? "") == Normalize(source.Institution)).ToArray();
                var exact = sameBank.Where(p => source.Last4 != null && p.Last4 == source.Last4).ToArray();
                var candidates = sameBank.Where(p => p.Last4 == null || source.Last4 == null || p.Last4 == source.Last4).ToArray();
                var explicitChoice = productChoices?.GetValueOrDefault(source.Id);
                if (explicitChoice != null && explicitChoice != "new")
                {
                    target = compatible.SingleOrDefault(p => p.Id == explicitChoice);
                    Require(target != null, "Selecciona un producto compatible del mismo perfil.");
                }
                else if (explicitChoice != "new" && exact.Length == 1) target = exact[0];
                else if (explicitChoice != "new" && candidates.Length > 0)
                {
                    productQuestions.Add(new(source.Id, ProductDescription(source.Name, source.Institution, source.Last4),
                        compatible.Select(p => new OkanameOption(p.Id, ProductDescription(p.Alias ?? p.Name, p.InstitutionName, p.Last4))).ToArray()));
                    continue;
                }
                if (target is null) newProducts++; else linkedCount++;
            }
            var id = target?.Id ?? key;
            Require(claimed.Add(id) && (target != null || !products.ContainsKey(id)), "Dos productos de Okaname quedaron asociados al mismo producto Minori.");
            sourceIds.Add(source.Id, id);
            var mapped = MergeProduct(target, source, id, key);
            var bills = (snapshot.Bills ?? []).Where(b => b.ProductId == source.Id).ToArray();
            if (mapped.Type == "credit-card" && bills.Length > 0)
                mapped = MergeStatements(mapped, bills, ref statementCount);
            products[id] = mapped;
        }
        if (productQuestions.Count > 0) return new(productQuestions.ToArray(), [], newProducts, linkedCount, 0, 0, statementCount, null);

        // The Persona feed does not give the linked deposit ID. A single deposit in the same connection is unambiguous.
        foreach (var source in snapshot.Products.Where(p => p.Type == "credit-line" && !string.IsNullOrEmpty(p.ConnectionId)))
        {
            var line = products[sourceIds[source.Id]];
            if (line.LinkedDepositAccountId != null) continue;
            var deposits = snapshot.Products.Where(p => p.Type == "depositary" && p.ConnectionId == source.ConnectionId).ToArray();
            if (deposits.Length == 1) products[line.Id] = line with { LinkedDepositAccountId = sourceIds[deposits[0].Id] };
        }

        var transactions = data.Transactions.ToDictionary(t => t.Id);
        var linkedTx = data.Transactions.Where(t => t.OkanameKey != null).ToDictionary(t => t.OkanameKey!);
        var candidateTx = data.Transactions.Where(t => t.OkanameKey == null).ToLookup(t => (t.ProductId, t.Date, t.Amount));
        var groups = snapshot.Movements.ToLookup(m => (m.ProductId, m.Date, m.Amount));
        var movementQuestions = new List<OkanameDecision>();
        claimed.Clear();
        var newMovements = 0;
        var linkedMoves = 0;
        foreach (var move in snapshot.Movements)
        {
            if (!sourceIds.TryGetValue(move.ProductId, out var productId)) continue;
            var key = OkanameKey(prefix, move.Id);
            var date = move.Date.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
            var name = ShortText(move.Description,90);
            var observedKind = move.IsTransfer == false ? move.Amount.Minor < 0 ? "expense" : "income" : "unclassified";
            if (linkedTx.TryGetValue(key, out var bound))
            {
                Require(bound.ProductId == productId, "Okaname cambió el producto de un movimiento conciliado.");
                var changed = bound.Amount != move.Amount || bound.Date != date;
                Require(!changed || bound.CounterpartId == null && bound.InstallmentPlan == null && bound.CommitmentLink == null
                    && Math.Sign(bound.Amount.Minor) == Math.Sign(move.Amount.Minor), "Okaname cambió los datos de un movimiento con vínculos. Revísalo antes de actualizar.");
                var kind = bound.Kind == "unclassified" ? observedKind : bound.Kind;
                transactions[bound.Id] = bound with { Amount = move.Amount, Date = date, Description = name,
                    Kind = kind, BillingStatus = move.BillingStatus ?? bound.BillingStatus };
                continue;
            }
            var candidates = candidateTx[(productId,date,move.Amount)].Where(t => !claimed.Contains(t.Id)).ToArray();
            var exact = candidates.Where(t => Normalize(t.Name) == Normalize(name) || Normalize(t.Description) == Normalize(name)).ToArray();
            var choice = movementChoices?.GetValueOrDefault(move.Id);
            Transaction? target = null;
            if (choice != null && choice != "new")
            {
                target = candidates.SingleOrDefault(t => t.Id == choice);
                Require(target != null, "El movimiento elegido ya no coincide con la fecha, el monto y el producto.");
            }
            else if (choice != "new" && exact.Length == 1 && groups[(move.ProductId,move.Date,move.Amount)].Count() == 1)
                target = exact[0];
            else if (choice != "new" && candidates.Length > 0)
            {
                movementQuestions.Add(new(move.Id, $"{date} · {products[productId].Alias ?? products[productId].Name} · {name}",
                    candidates.Select(t => new OkanameOption(t.Id, $"{t.Name} · {t.Source}")).ToArray()));
                continue;
            }
            if (target == null)
            {
                Require(!transactions.ContainsKey(key), "Un movimiento ya usa el identificador de Okaname.");
                transactions.Add(key, new(key,productId,name,name,move.Amount,date,observedKind,"okaname")
                    { OkanameKey = key, BillingStatus = move.BillingStatus });
                newMovements++;
            }
            else
            {
                claimed.Add(target.Id);
                transactions[target.Id] = target with { OkanameKey = key, BillingStatus = move.BillingStatus ?? target.BillingStatus };
                linkedMoves++;
            }
        }
        if (movementQuestions.Count > 0) return new([], movementQuestions.ToArray(),newProducts,linkedCount,newMovements,linkedMoves,statementCount,null);
        var result = data with { Products = products.Values.ToArray(), Transactions = transactions.Values.ToArray() };
        result = RecalculateCommitments(result);
        Validate(result, owner);
        return new([], [],newProducts,linkedCount,newMovements,linkedMoves,statementCount,result);
    }

    static string OkanameKey(string prefix, string id)
    {
        var key = prefix + id;
        Require(id.Length > 0 && Id(key), "Un identificador bancario de Okaname no es válido.");
        return key;
    }
    static string ShortText(string value, int length) => value.Length <= length ? value : value[..length];
    static string ProductDescription(string name, string? institution, string? last4) =>
        string.Join(" · ", new[] { institution, name, last4 == null ? null : $"•••• {last4}" }.Where(s => !string.IsNullOrEmpty(s)));

    static Product MergeProduct(Product? old, OkanameProduct source, string id, string key)
    {
        Require(source.Type is "depositary" or "credit-card" or "credit-line" && (old == null || old.Type == source.Type),
            "Okaname informó un tipo de producto incompatible.");
        // Artwork is retrieved separately from the balance observation. An older balance can still supply missing art.
        if (old?.ObservedAt > source.ObservedAt)
            return source.Type == "credit-card" && old.ArtworkUrl is null ? old with { ArtworkUrl = source.ArtworkUrl } : old;
        var result = old ?? new Product(id, ShortText(source.Name,70), "CL", source.Type,"okaname",true,[]);
        var updated = result with { Source = "okaname", OkanameKey = key, ObservedAt = source.ObservedAt,
            InstitutionName = result.InstitutionName ?? ShortText(source.Institution,60), Last4 = result.Last4 ?? source.Last4,
            ArtworkUrl = source.Type == "credit-card" ? source.ArtworkUrl ?? result.ArtworkUrl : null };
        if (source.Type == "depositary")
        {
            var reading = source.Balances.FirstOrDefault(b => b.Currency == (result.AvailableBalance?.Currency ?? "CLP"))
                ?? (result.AvailableBalance == null ? source.Balances.FirstOrDefault() : null);
            var minor = reading == null ? null : reading.Calculated ? reading.SpendableMinor : reading.AvailableMinor;
            return reading != null && minor != null ? updated with { AvailableBalance = new(reading.Currency,minor.Value), CalculatedBalance = reading.Calculated } : updated;
        }
        var balances = result.CreditBalances.ToDictionary(b => b.Currency);
        foreach (var reading in source.Balances)
        {
            if (reading.LimitMinor is not { } limit || reading.AvailableMinor is not { } available || limit < 0 || available > limit) continue;
            var used = (decimal)limit - available;
            if (used > MaxMinor) continue;
            balances[reading.Currency] = new(reading.Currency,limit,(long)used,Math.Max(0,available));
        }
        return updated with { CreditBalances = balances.Values.ToArray() };
    }

    static Product MergeStatements(Product product, OkanameBill[] bills, ref int count)
    {
        var history = (product.StatementHistory ?? []).ToDictionary(s => s.BillingDate);
        if (product.LastBillingDate != null)
            history[product.LastBillingDate] = new(product.LastBillingDate,product.StatementAmounts ?? [],product.PaymentDueDate);
        foreach (var period in bills.Where(b => product.CreditBalances.Any(c => c.Currency == b.Currency)).GroupBy(b => b.BillingDate))
        {
            var date = period.Key.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
            var prior = history.GetValueOrDefault(date);
            var amounts = (prior?.Amounts ?? []).ToDictionary(a => a.Currency);
            foreach (var amount in period.GroupBy(b => b.Currency).Select(g => g.Last()))
                amounts[amount.Currency] = new(amount.Currency,amount.BilledMinor,amount.MinimumPaymentMinor);
            var due = period.Where(b => b.DueDate != null).OrderBy(b => b.DueDate).FirstOrDefault()?.DueDate;
            history[date] = new(date,amounts.Values.ToArray(),due?.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) ?? prior?.DueDate);
            count++;
        }
        if (history.Count == 0) return product;
        var ordered = history.Values.OrderByDescending(s => s.BillingDate,StringComparer.Ordinal).ToArray();
        var latest = ordered[0];
        var nextDate = product.NextBillingDate != null && string.CompareOrdinal(product.NextBillingDate,latest.BillingDate) > 0 ? product.NextBillingDate : null;
        return product with { LastBillingDate = latest.BillingDate, PaymentDueDate = latest.DueDate, StatementAmounts = latest.Amounts,
            StatementHistory = ordered.Length > 1 ? ordered[1..] : null, NextBillingDate = nextDate, NextPaymentDueDate = nextDate != null ? product.NextPaymentDueDate : null };
    }
}
