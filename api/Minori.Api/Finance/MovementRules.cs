using System.Numerics;

namespace Minori.Api.Finance;

public static partial class FinanceRules
{
    static bool Internal(Transaction t) => t.Kind is "transfer" or "card-payment";
    static void ValidateTransaction(Transaction t,FinancialData d)
    {
        Require(Id(t.Id)&&Text(t.Name,90)&&Text(t.Description,90)&&Optional(t.Note,200)&&Date(t.Date)&&(t.Source is "manual" or "kane")&&t.Amount!=null&&Currencies.Contains(t.Amount.Currency)&&Signed(t.Amount.Minor),"Movimiento inválido.");
        var p=FindProduct(d,t.ProductId);
        var kind=t.Kind;
        Require(kind is "expense" or "income" or "transfer" or "card-payment","Tipo de movimiento inválido.");
        Require(kind!="expense"||t.Amount!.Minor<0,"El gasto debe ser negativo.");
        Require(kind!="income"||t.Amount!.Minor>0,"El ingreso debe ser positivo.");
        Require(Internal(t)?Id(t.CounterpartId):t.CounterpartId==null,"Vínculo de transferencia inválido.");
        Require(Eligible(p,t.Amount!.Minor<0&&Internal(t)?"transfer":kind=="income"?"income":"expense",t.Amount.Currency),"Producto no compatible con el movimiento.");
        CategoryAllowed(d,t.CategoryId,kind=="card-payment"?"transfer":kind);
        if(t.InstallmentPlan is {} plan)ValidateInstallments(t,p,plan);
        if(t.CommitmentLink is {} link)ValidateLink(d,t,link);
    }
    static bool ImpactsBalance(Product p,Transaction t) => p.BalanceReferenceDate==null||string.CompareOrdinal(t.Date,p.BalanceReferenceDate)>0||t.Date==p.BalanceReferenceDate&&t.IncludedOnReferenceDate!=true;
    static long BalanceMinor(Transaction t) => t.InstallmentPlan is {} p?-p.FinancedMinor:t.Amount.Minor;
    static void ValidateInstallments(Transaction t,Product product,InstallmentPlan p)
    {
        Require(product.Type=="credit-card"&&t.Kind=="expense"&&p.TotalCount is >=2 and <=120&&p.PaidCount>=0&&p.PaidCount<=p.TotalCount&&Positive(p.FinancedMinor)&&p.FinancedMinor>=-t.Amount.Minor&&p.FinancedMinor>=p.TotalCount&&Date(p.FirstPaymentDate)&&NotBefore(p.FirstPaymentDate,t.Date),"Plan de cuotas inválido.");
        Require(DateOnly.ParseExact(p.FirstPaymentDate,"yyyy-MM-dd",System.Globalization.CultureInfo.InvariantCulture).Year<=9989,"Fecha de cuota fuera de rango.");
    }
    static FinancialData UpdateInstallments(FinancialData d,string? id,InstallmentPlan plan)
    {
        var t=d.Transactions.SingleOrDefault(t=>t.Id==id)??throw new FinanceException("Movimiento no disponible.");
        Require(t.InstallmentPlan!=null,"El movimiento no tiene un plan de cuotas.");
        ValidateInstallments(t,FindProduct(d,t.ProductId),plan);
        var updated=t with{InstallmentPlan=plan};
        return ApplyDeltas(d,[t],[updated]) with{Transactions=d.Transactions.Select(x=>x.Id==id?updated:x).ToArray()};
    }
    static FinancialData SetReferenceInclusion(FinancialData d,string? id,bool included)
    {
        var t=d.Transactions.SingleOrDefault(t=>t.Id==id)??throw new FinanceException("Movimiento no disponible.");
        Require(t.Date==FindProduct(d,t.ProductId).BalanceReferenceDate,"Solo se define inclusión en la fecha de referencia.");
        var updated=t with{IncludedOnReferenceDate=included};
        return ApplyDeltas(d,[t],[updated]) with{Transactions=d.Transactions.Select(x=>x.Id==id?updated:x).ToArray()};
    }
    static void ValidatePair(Transaction t,Transaction counterpart,FinancialData d)
    {
        Require(t.Id!=counterpart.Id&&t.CounterpartId==counterpart.Id&&counterpart.CounterpartId==t.Id&&t.ProductId!=counterpart.ProductId&&t.Kind==counterpart.Kind&&t.Date==counterpart.Date&&t.Amount.Currency==counterpart.Amount.Currency&&t.Amount.Minor==-counterpart.Amount.Minor,"La transferencia requiere dos movimientos opuestos y vinculados.");
        var destination=FindProduct(d,t.Amount.Minor>0?t.ProductId:counterpart.ProductId);
        Require(t.Kind==(Credit(destination)?"card-payment":"transfer"),"Tipo de transferencia incompatible con el destino.");
    }
    static FinancialData ApplyDeltas(FinancialData d,Transaction[] before,Transaction[] after)
    {
        var deltas=new Dictionary<(string,string),BigInteger>();
        foreach(var (records,sign) in new[]{(before,-1),(after,1)})
            foreach(var t in records){if(!ImpactsBalance(FindProduct(d,t.ProductId),t))continue;var key=(t.ProductId,t.Amount.Currency);deltas[key]=deltas.GetValueOrDefault(key)+(BigInteger)BalanceMinor(t)*sign;}
        var products=d.Products.Select(p=>
        {
            foreach(var ((id,currency),delta) in deltas)
            {
                if(id!=p.Id||delta==0)continue;
                Require(p.Active&&BigInteger.Abs(delta)<=MaxMinor,"Operación fuera del rango permitido.");
                if(Credit(p))
                {
                    var b=p.CreditBalances.SingleOrDefault(b=>b.Currency==currency)??throw new FinanceException("No existe cupo en esta moneda.");
                    var used=(BigInteger)b.UsedMinor-delta;
                    Require(used>=0&&used<=Math.Max(b.LimitMinor,b.UsedMinor),"La operación supera los límites del cupo.");
                    p=p with {CreditBalances=p.CreditBalances.Select(v=>v.Currency==currency?v with{UsedMinor=(long)used,AvailableMinor=Math.Max(0,v.LimitMinor-(long)used)}:v).ToArray()};
                }
                else
                {
                    var balance=Need(p.AvailableBalance);
                    var next=(BigInteger)balance.Minor+delta;
                    Require(balance.Currency==currency&&next>=-MaxMinor&&next<=MaxMinor&&(next>=0||HasLinkedCredit(p,d,currency)),"No hay saldo disponible para este movimiento.");
                    p=p with{AvailableBalance=balance with{Minor=(long)next}};
                }
            }
            return p;
        }).ToArray();
        var updated=d with {Products=products};
        foreach(var p in products.Where(p=>p.Active&&p.Type=="depositary"&&p.AvailableBalance?.Minor<0))
        {
            var balance=p.AvailableBalance!;
            var old=FindProduct(d,p.Id);
            var beforeCombined=(BigInteger)old.AvailableBalance!.Minor+LinkedAvailable(old,d,balance.Currency);
            var afterCombined=(BigInteger)balance.Minor+LinkedAvailable(p,updated,balance.Currency);
            Require(afterCombined>=BigInteger.Min(0,beforeCombined),"El movimiento supera el saldo y la línea de crédito disponibles de la cuenta.");
        }
        return updated;
    }
    static FinancialData CreateMovement(FinancialData d,Transaction[] entries)
    {
        Require(entries.Length is 1 or 2&&entries.All(t=>t!=null)&&entries.Select(t=>t.Id).Distinct().Count()==entries.Length&&!entries.Any(t=>d.Transactions.Any(o=>o.Id==t.Id)),"Identificadores de movimiento inválidos o duplicados.");
        foreach(var t in entries){ValidateTransaction(t,d);Require(t.Source=="manual"&&t.Amount.Currency=="CLP","Los nuevos movimientos manuales son en CLP.");Require(t.InstallmentPlan==null||t.InstallmentPlan.PaidCount==0||!ImpactsBalance(FindProduct(d,t.ProductId),t),"Las cuotas ya pagadas requieren una compra incluida en el saldo de referencia.");}
        if(entries.Length==2){Require(entries.All(Internal),"Solo una transferencia admite dos registros.");ValidatePair(entries[0],entries[1],d);}
        else Require(!Internal(entries[0]),"La transferencia requiere una contraparte.");
        return ApplyDeltas(d,[],entries) with {Transactions=[..entries,..d.Transactions]};
    }
    static FinancialData ImportKaneExpenses(FinancialData data, Transaction[] entries, Product[] newCards)
    {
        Require(entries.Length is > 0 and <= 1000, "Selecciona entre 1 y 1000 gastos de Kane.");
        Require(newCards.Length <= 100, "Selecciona hasta 100 tarjetas nuevas por lote.");
        var cardIds = new HashSet<string>(StringComparer.Ordinal);
        foreach (var card in newCards)
        {
            Require(card is not null && Id(card.Id) && card.Id.StartsWith("kane-card-", StringComparison.Ordinal)
                && card.Id.Length > 10 && cardIds.Add(card.Id) && card.Type == "credit-card" && card.Source == "manual"
                && card.BalanceReferenceDate is not null && entries.Any(t => t?.ProductId == card.Id),
                "Cada tarjeta nueva de Kane debe tener una lectura de cupo y gastos en el lote.");
            var existingCard = data.Products.SingleOrDefault(p => p.Id == card!.Id);
            if (existingCard is not null)
            {
                Require(existingCard.Type == "credit-card" && existingCard.Active,
                    "La tarjeta de Kane ya existe y no está disponible para importar.");
                continue;
            }
            Require(!data.Products.Any(p => IsSameKaneCard(p, card!)),
                "Ya existe una tarjeta con esos datos. Selecciónala en la asociación de la importación.");
            data = SaveProduct(data, card!, false);
        }
        var existing = data.Transactions.ToDictionary(t => t.Id, StringComparer.Ordinal);
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var added = new List<Transaction>();
        foreach (var entry in entries)
        {
            Require(entry is not null && Id(entry.Id) && entry.Id.StartsWith("kane-", StringComparison.Ordinal)
                && entry.Id.Length > 5 && seen.Add(entry.Id) && entry.Source == "kane" && entry.Kind == "expense"
                && entry.Amount?.Currency is "CLP" or "USD" && entry.InstallmentPlan is null && entry.CommitmentLink is null,
                "El lote contiene un gasto de Kane inválido o repetido.");
            if (existing.TryGetValue(entry!.Id, out var previous))
            {
                Require(previous.Source == "kane" && previous.ProductId == entry.ProductId && previous.Amount == entry.Amount
                    && previous.Date == entry.Date, "Un gasto de Kane ya existe con otra cuenta, fecha o monto.");
                continue;
            }
            ValidateTransaction(entry, data);
            var product = FindProduct(data, entry.ProductId);
            Require((product.BalanceReferenceDate == entry.Date) == entry.IncludedOnReferenceDate.HasValue,
                "Indica si cada gasto del día de referencia está incluido en el saldo observado.");
            added.Add(entry);
        }
        return ApplyDeltas(data, [], added.ToArray()) with { Transactions = [..added, ..data.Transactions] };
    }
    static bool IsSameKaneCard(Product existing, Product entry) => existing.Type == "credit-card"
        && Normalize(existing.InstitutionName ?? "") == Normalize(entry.InstitutionName ?? "")
        && (existing.Last4 is not null && entry.Last4 is not null
            ? existing.Last4 == entry.Last4
            : Normalize(existing.Name) == Normalize(entry.Name));
    static FinancialData EditMovement(FinancialData d,string? id,MovementEdit edit)
    {
        var t=d.Transactions.SingleOrDefault(t=>t.Id==id)??throw new FinanceException("Movimiento no disponible.");
        Require(Text(edit.Name,90)&&Optional(edit.Note,200),"Revisa nombre y notas.");
        var updated=t with{Name=edit.Name.Trim(),Note=NullIfEmpty(edit.Note),CategoryId=NullIfEmpty(edit.CategoryId)};
        Transaction[] before=[t],after=[updated];
        if(edit.Financial is {} f)
        {
            Require(t.Source=="manual","Los datos financieros de un gasto importado se conservan.");
            Require(t.InstallmentPlan==null,"Edita el plan de cuotas por separado.");
            Require(Date(f.Date)&&Positive(f.Minor),"Fecha o monto inválido.");
            var source=FindProduct(d,f.ProductId);
            if(Internal(t))
            {
                var partner=d.Transactions.SingleOrDefault(x=>x.Id==t.CounterpartId)??throw new FinanceException("Contraparte no disponible.");
                ValidatePair(t,partner,d);
                var target=FindProduct(d,f.DestinationId);
                Require(f.Kind=="transfer"&&source.Id!=target.Id&&Eligible(source,"transfer",t.Amount.Currency)&&Eligible(target,"expense",t.Amount.Currency),"Origen o destino inválido.");
                var origin=t.Amount.Minor<0?t:partner;var dest=t.Amount.Minor>0?t:partner;
                var kind=Credit(target)?"card-payment":"transfer";
                before=[origin,dest];after=[origin with{ProductId=source.Id,Kind=kind,Date=f.Date,Amount=new(t.Amount.Currency,-f.Minor)},
                    dest with{ProductId=target.Id,Kind=kind,Date=f.Date,Amount=new(t.Amount.Currency,f.Minor)}];
                after=after.Select(m=>m.Id==t.Id?m with{Name=updated.Name,Note=updated.Note,CategoryId=updated.CategoryId}:m).ToArray();
            }
            else
            {
                Require((f.Kind is "income" or "expense")&&Eligible(source,f.Kind,t.Amount.Currency),"Producto o tipo incompatible.");
                after=[updated with{ProductId=source.Id,Kind=f.Kind,Date=f.Date,Amount=new(t.Amount.Currency,f.Kind=="expense"?-f.Minor:f.Minor)}];
            }
        }
        after=after.Select(m=>before.Any(b=>b.Id==m.Id&&(b.Date!=m.Date||b.ProductId!=m.ProductId))?m with{IncludedOnReferenceDate=null}:m).ToArray();
        if(edit.UpdateCommitmentLink)after=after.Select(m=>m.Id==id?m with{CommitmentLink=edit.CommitmentLink}:m).ToArray();
        foreach(var m in after)ValidateTransaction(m,d);
        var replacements=after.ToDictionary(t=>t.Id);
        return ApplyDeltas(d,before,after) with {Transactions=d.Transactions.Select(t=>replacements.GetValueOrDefault(t.Id,t)).ToArray()};
    }
}
