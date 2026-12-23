namespace Minori.Api.Finance;

public static partial class FinanceRules
{
    static FinancialData SaveMovementRule(FinancialData data, MovementRule rule, bool applyToPast)
    {
        Require(Id(rule.Id) && Text(rule.Name, 70) && rule.Conditions is { Length: >= 1 and <= 10 },
            "Indica un nombre y entre una y diez condiciones para la regla.");
        foreach (var condition in rule.Conditions) ValidateRuleCondition(data, Need(condition));

        var action = Need(rule.Action);
        Require(action.Kind is null or "expense" or "income" or "transfer", "Selecciona un tipo de movimiento válido.");
        Require(action.CategoryId is not null || action.Kind is not null, "Selecciona al menos una acción.");
        Require(action.Kind == "transfer" ? action.CounterpartProductId is not null : action.CounterpartProductId is null,
            "Indica el producto de contraparte para una transferencia.");
        if (action.CounterpartProductId is not null)
            Require(FindProduct(data, action.CounterpartProductId).Active, "Selecciona un producto de contraparte activo.");
        if (action.CategoryId is not null)
        {
            var category = data.Categories.SingleOrDefault(c => c.Id == action.CategoryId);
            Require(category?.ParentId is not null && (action.Kind is null || Allows(category.Uses, action.Kind)),
                "Selecciona una subcategoría compatible con el tipo de la regla.");
        }
        Require(!applyToPast || rule.Enabled, "Activa la regla para aplicarla a los movimientos anteriores.");

        var saved = rule with { Name = rule.Name.Trim() };
        var exists = data.MovementRules.Any(r => r.Id == rule.Id);
        Require(exists || data.MovementRules.Length < 50, "Puedes guardar hasta 50 reglas.");
        var next = data with { MovementRules = exists ? data.MovementRules.Select(r => r.Id == rule.Id ? saved : r).ToArray() : [..data.MovementRules, saved] };
        return applyToPast ? ApplyMovementRules(next, [saved], null) : next;
    }

    static void ValidateRuleCondition(FinancialData data, MovementRuleCondition condition)
    {
        switch (condition.Field)
        {
            case "description":
            case "name":
                Require((condition.Operator is "contains" or "equals") && Text(condition.Value, 90)
                    && condition.Amount is null && condition.UpperMinor is null, "Ingresa el texto y el comparador de la condición.");
                break;
            case "amount":
                Require(condition.Amount is {} amount && Currencies.Contains(amount.Currency) && Nonnegative(amount.Minor)
                    && condition.Value is null && (condition.Operator switch
                    {
                        "equals" or "greater-than" or "less-than" => condition.UpperMinor is null,
                        "between" => condition.UpperMinor is long upper && Nonnegative(upper) && upper >= amount.Minor,
                        _ => false
                    }), "Indica monto, moneda y límites válidos para la condición.");
                break;
            case "product":
            case "source":
                Require(condition.Operator == "equals" && condition.Amount is null && condition.UpperMinor is null
                    && (condition.Field == "product" ? data.Products.Any(p => p.Active && p.Id == condition.Value)
                        : condition.Value is "manual" or "kane" or "okaname"), "Selecciona una cuenta activa o un origen válido.");
                break;
            default: throw new FinanceException("Condición de regla desconocida.");
        }
    }

    static FinancialData MoveMovementRule(FinancialData data, string? id, int direction)
    {
        var rules = data.MovementRules.ToArray();
        var index = Array.FindIndex(rules, r => r.Id == id);
        Require(index >= 0 && direction is -1 or 1, "Selecciona una regla y una dirección válidas.");
        var target = index + direction;
        Require(target >= 0 && target < rules.Length, "La regla ya está en ese extremo de la lista.");
        (rules[index], rules[target]) = (rules[target], rules[index]);
        return data with { MovementRules = rules };
    }

    static FinancialData DeleteMovementRule(FinancialData data, string? id)
    {
        Require(data.MovementRules.Any(r => r.Id == id), "Regla no disponible.");
        return data with { MovementRules = data.MovementRules.Where(r => r.Id != id).ToArray() };
    }

    static FinancialData ApplyRulesToNewMovements(FinancialData before, FinancialData next)
    {
        var rules = next.MovementRules.Where(r => r.Enabled).ToArray();
        if (rules.Length == 0) return next;
        var previousIds = before.Transactions.Select(t => t.Id).ToHashSet();
        var newIds = next.Transactions.Where(t => !previousIds.Contains(t.Id)).Select(t => t.Id).ToHashSet();
        return newIds.Count == 0 ? next : ApplyMovementRules(next, rules, newIds);
    }

    static FinancialData ApplyMovementRules(FinancialData data, MovementRule[] rules, HashSet<string>? newIds)
    {
        var byId = data.Transactions.ToDictionary(t => t.Id);
        var products = data.Products.ToDictionary(p => p.Id);
        var categories = data.Categories.ToDictionary(c => c.Id);
        var canPair = rules.Any(r => r.Action.Kind == "transfer");
        var byFacts = canPair ? data.Transactions.ToLookup(t => (t.ProductId, t.Date, t.Amount.Currency, t.Amount.Minor)) : null;
        var newOpposites = newIds is not null && canPair
            ? data.Transactions.Where(t => newIds.Contains(t.Id)).Select(t => (t.Date, t.Amount.Currency, Minor: -t.Amount.Minor)).ToHashSet()
            : null;
        var prepared = rules.Select(rule => (Rule: rule, Conditions: rule.Conditions.Select(c =>
            c.Field is "description" or "name" ? c with { Value = Normalize(c.Value!) } : c).ToArray())).ToArray();

        foreach (var original in data.Transactions)
        {
            var movement = byId[original.Id];
            if (movement.RulesLocked == true || movement.Kind != original.Kind) continue;
            var inScope = newIds is null || newIds.Contains(movement.Id);
            if (!inScope && newOpposites?.Contains((movement.Date, movement.Amount.Currency, movement.Amount.Minor)) != true) continue;
            foreach (var (rule, conditions) in prepared)
            {
                if (!inScope && (rule.Action.Kind != "transfer" || Internal(movement))) continue;
                if (conditions.All(c => MatchesRuleCondition(movement, c)) && ApplyRuleAction(movement, rule.Action, inScope)) break;
            }
        }
        return data with { Transactions = data.Transactions.Select(t => byId[t.Id]).ToArray() };

        bool ApplyRuleAction(Transaction movement, MovementRuleAction action, bool inScope)
        {
            var kind = movement.Kind;
            Transaction? counterpart = null;
            if (action.Kind == "transfer")
            {
                if (Internal(movement))
                {
                    if (!byId.TryGetValue(movement.CounterpartId ?? "", out var linked) || linked.ProductId != action.CounterpartProductId) return false;
                }
                else
                {
                    var candidates = byFacts![(action.CounterpartProductId!, movement.Date, movement.Amount.Currency, -movement.Amount.Minor)].Take(2).ToArray();
                    if (candidates.Length != 1 || !inScope && !newIds!.Contains(candidates[0].Id)) return false;
                    counterpart = byId[candidates[0].Id];
                    if (movement.ProductId == counterpart.ProductId || Internal(counterpart) || counterpart.RulesLocked == true
                        || movement.InstallmentPlan is not null || counterpart.InstallmentPlan is not null
                        || movement.CommitmentLink is not null || counterpart.CommitmentLink is not null
                        || byFacts[(movement.ProductId, movement.Date, movement.Amount.Currency, movement.Amount.Minor)].Take(2).Count() != 1) return false;

                    var source = products[movement.Amount.Minor < 0 ? movement.ProductId : counterpart.ProductId];
                    var target = products[movement.Amount.Minor > 0 ? movement.ProductId : counterpart.ProductId];
                    if (!Eligible(source, "transfer", movement.Amount.Currency) || !Eligible(target, "expense", movement.Amount.Currency)) return false;
                    kind = Credit(target) ? "card-payment" : "transfer";
                }
            }
            else if (action.Kind is { } desired)
            {
                if (Internal(movement) || desired != (movement.Amount.Minor < 0 ? "expense" : "income")) return false;
                kind = desired;
            }

            var categoryKind = kind == "card-payment" ? "transfer" : kind;
            if (!Compatible(action.CategoryId, categoryKind) || !Compatible(movement.CategoryId, categoryKind)
                || (counterpart is not null && !Compatible(counterpart.CategoryId, categoryKind))) return false;
            var updated = movement with { Kind = kind, CategoryId = movement.CategoryId ?? action.CategoryId };
            if (counterpart is not null)
            {
                updated = updated with { CounterpartId = counterpart.Id };
                var paired = counterpart with { Kind = kind, CounterpartId = movement.Id };
                ValidatePair(updated, paired, data);
                byId[paired.Id] = paired;
            }
            byId[updated.Id] = updated;
            return true;
        }

        bool Compatible(string? categoryId, string kind) => categoryId is null
            || categories.TryGetValue(categoryId, out var category) && category.ParentId is not null && Allows(category.Uses, kind);
    }

    static bool MatchesRuleCondition(Transaction movement, MovementRuleCondition condition) => condition.Field switch
    {
        "description" => MatchesRuleText(movement.Description, condition),
        "name" => MatchesRuleText(movement.Name, condition),
        "product" => movement.ProductId == condition.Value,
        "source" => movement.Source == condition.Value,
        "amount" => condition.Amount is {} amount && movement.Amount.Currency == amount.Currency && condition.Operator switch
        {
            "equals" => Math.Abs(movement.Amount.Minor) == amount.Minor,
            "greater-than" => Math.Abs(movement.Amount.Minor) > amount.Minor,
            "less-than" => Math.Abs(movement.Amount.Minor) < amount.Minor,
            "between" => Math.Abs(movement.Amount.Minor) >= amount.Minor && Math.Abs(movement.Amount.Minor) <= condition.UpperMinor,
            _ => false
        },
        _ => false
    };

    static bool MatchesRuleText(string value, MovementRuleCondition condition)
    {
        var normalized = Normalize(value);
        return condition.Operator == "equals" ? normalized == condition.Value : normalized.Contains(condition.Value!, StringComparison.Ordinal);
    }
}
