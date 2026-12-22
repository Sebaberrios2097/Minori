using System.Text.RegularExpressions;
using System.Text.Json;
using System.Numerics;

namespace Minori.Api.Finance;

public static partial class FinanceRules
{
    static bool HasLinkedCredit(Product account,FinancialData d,string currency) => account.Type=="depositary"&&d.Products.Any(p=>p.Active&&p.Type=="credit-line"&&p.LinkedDepositAccountId==account.Id&&p.CreditBalances.Any(b=>b.Currency==currency));
    static BigInteger LinkedAvailable(Product account,FinancialData d,string currency) => d.Products.Where(p=>p.Active&&p.Type=="credit-line"&&p.LinkedDepositAccountId==account.Id).SelectMany(p=>p.CreditBalances).Where(b=>b.Currency==currency).Aggregate(BigInteger.Zero,(s,b)=>s+b.AvailableMinor);
    record Institution(string Code,string Name);
    static readonly Lazy<Dictionary<string,string>> InstitutionNames = new(LoadInstitutions);
    static Dictionary<string,string> LoadInstitutions()
    {
        using var stream=typeof(FinanceRules).Assembly.GetManifestResourceStream("Minori.Api.Finance.institutions.json") ?? throw new InvalidOperationException("Catálogo de instituciones ausente.");
        return JsonSerializer.Deserialize<Institution[]>(stream,Json)!.ToDictionary(x=>x.Code,x=>x.Name);
    }
    static void ValidateAmounts(StatementAmount[] amounts,Product? p=null)
    {
        Require(amounts != null && amounts.Length<=3 && amounts.All(a=>a!=null) && amounts.Select(a=>a.Currency).Distinct().Count()==amounts.Length,"Define un monto único por moneda.");
        foreach(var a in amounts!)
            Require(Currencies.Contains(a.Currency) && Nonnegative(a.BilledMinor) && (a.MinimumPaymentMinor==null || Nonnegative(a.MinimumPaymentMinor.Value)&&a.MinimumPaymentMinor<=a.BilledMinor) &&
                (p==null||p.CreditBalances.Any(b=>b.Currency==a.Currency)),"Monto facturado o pago mínimo inválido.");
    }
    static void ValidateStatement(CreditStatement s)
    {
        Require(Date(s.BillingDate)&&OptionalDate(s.DueDate)&&NotBefore(s.DueDate,s.BillingDate),"Fechas de facturación inválidas.");
        ValidateAmounts(s.Amounts);
    }
    static void ValidateProduct(Product p,FinancialData d)
    {
        Require(OptionalDate(p.BalanceReferenceDate),"Fecha de referencia inválida.");
        Require(Id(p.Id)&&Text(p.Name,70)&&Optional(p.Alias,40)&&Optional(p.InstitutionName,60)&&Optional(p.InstitutionCode,80)&&p.Country=="CL"&&Types.Contains(p.Type)&&(p.Source=="manual"||p.Source=="okaname"&&Id(p.OkanameKey)),"Producto inválido.");
        Require(p.Last4==null || Regex.IsMatch(p.Last4,@"^\d{4}$"),"Solo se admiten los últimos cuatro dígitos.");
        Require(p.AccountKind==null || new[]{"checking","sight","savings","wallet","other"}.Contains(p.AccountKind),"Clase de cuenta inválida.");
        Require(p.CardDelinquency is null or "automatic" or "overdue" or "current","Estado de mora inválido.");
        Require(p.Type=="credit-card"||p.CardBlocked==null&&p.CardDelinquency==null,"Los estados de tarjeta solo corresponden a tarjetas de crédito.");
        Require(p.CardBrand==null || new[]{"VISA","MASTERCARD","AMEX","UNKNOWN"}.Contains(p.CardBrand),"Marca inválida.");
        if(p.Appearance is {} a) Require((a.BackgroundColor==null||Color(a.BackgroundColor))&&(a.AccentColor==null||Color(a.AccentColor))&&(a.TextColor==null||Color(a.TextColor))&&
            (a.TextColorMode==null||a.TextColorMode=="custom"&&Color(a.TextColor))&&(a.Pattern==null||Patterns.Contains(a.Pattern)),"Apariencia inválida.");
        Require(p.CreditBalances!=null&&p.CreditBalances.All(b=>b!=null),"Cupos inválidos.");
        if(Credit(p))
        {
            Require(p.AvailableBalance==null&&(p.Source=="okaname"||p.CreditBalances!.Length>0)&&p.CreditBalances!.Length<=3&&p.CreditBalances.Select(b=>b.Currency).Distinct().Count()==p.CreditBalances.Length,"Define un cupo por moneda; el crédito no es saldo líquido.");
            foreach(var b in p.CreditBalances!)Require(Currencies.Contains(b.Currency)&&Nonnegative(b.LimitMinor)&&Nonnegative(b.UsedMinor)&&b.AvailableMinor==Math.Max(0,b.LimitMinor-b.UsedMinor),"Cupo inválido.");
        }
        else Require(p.CreditBalances!.Length==0&&(p.Source=="okaname"&&p.AvailableBalance==null||p.AvailableBalance!=null&&Currencies.Contains(p.AvailableBalance.Currency)&&p.AvailableBalance.Minor>=-MaxMinor&&p.AvailableBalance.Minor<=MaxMinor&&(p.AvailableBalance.Minor>=0||p.Source=="okaname"&&p.Type=="depositary"||HasLinkedCredit(p,d,p.AvailableBalance.Currency))),"Solo una cuenta de depósito con línea de crédito vinculada puede tener saldo negativo.");
        if(p.LinkedDepositAccountId!=null)Require(p.Type=="credit-line"&&d.Products.Any(o=>o.Id==p.LinkedDepositAccountId&&o.Active&&o.Type=="depositary"),"La línea requiere una cuenta de depósito activa propia.");
        if(p.Type!="credit-card")Require(p.BillingMode==null&&p.PaymentMode==null&&p.BillingDay==null&&p.PaymentDay==null&&p.LastBillingDate==null&&p.NextBillingDate==null&&p.PaymentDueDate==null&&p.NextPaymentDueDate==null&&
            (p.StatementAmounts?.Length??0)==0&&(p.StatementHistory?.Length??0)==0,"La facturación solo corresponde a tarjetas.");
        else
        {
            Require((p.BillingDay==null||p.BillingDay is >=1 and <=31)&&(p.PaymentDay==null||p.PaymentDay is >=1 and <=31)&&(p.BillingMode is null or "fixed" or "business" or "variable")&&(p.PaymentMode is null or "fixed" or "business" or "variable"),"Configuración de fechas inválida.");
            Require(OptionalDate(p.LastBillingDate)&&OptionalDate(p.NextBillingDate)&&OptionalDate(p.PaymentDueDate)&&OptionalDate(p.NextPaymentDueDate)&&
                NotBefore(p.PaymentDueDate,p.LastBillingDate)&&(p.NextBillingDate==null||p.LastBillingDate==null||string.CompareOrdinal(p.NextBillingDate,p.LastBillingDate)>0)&&
                (p.NextPaymentDueDate==null||p.NextBillingDate!=null&&NotBefore(p.NextPaymentDueDate,p.NextBillingDate)),"Fechas de tarjeta inválidas.");
            ValidateAmounts(p.StatementAmounts??[],p);
            var dates=new HashSet<string>();
            foreach(var s in p.StatementHistory??[]){ValidateStatement(Need(s));Require(p.LastBillingDate!=null&&string.CompareOrdinal(s.BillingDate,p.LastBillingDate)<0&&dates.Add(s.BillingDate),"Cierres anteriores duplicados o inválidos.");}
        }
    }
    static FinancialData SaveProductWithLine(FinancialData d,Product p,bool reconcile,Product? line)
    {
        if(line==null)return SaveProduct(d,p,reconcile);
        Require(p.Type=="depositary"&&line.Type=="credit-line"&&line.LinkedDepositAccountId==p.Id&&line.Id!=p.Id&&!d.Products.Any(x=>x.Id==line.Id),"La línea nueva debe pertenecer a la cuenta de depósito que se está guardando.");
        ValidateProduct(line,d with{Products=[..d.Products,p]});
        // Validate the negative opening balance against the line being created in the same command.
        var updated=SaveProduct(d,p,reconcile,validationData:d with{Products=[..d.Products,line]});
        return SaveProduct(updated,line,false,allowCreateLine:true);
    }
    static FinancialData SaveProduct(FinancialData d,Product p,bool reconcile,bool allowCreateLine=false,FinancialData? validationData=null)
    {
        Require(p.Source=="manual"&&p.OkanameKey==null&&p.ObservedAt==null&&p.ArtworkUrl==null&&p.CalculatedBalance==null,
            "Los datos observados de Okaname se actualizan desde la conexión bancaria.");
        ValidateProduct(p,validationData??d);
        var old=d.Products.SingleOrDefault(x=>x.Id==p.Id);
        if(p.InstitutionCode!=null&&(p.InstitutionCode!=old?.InstitutionCode||p.InstitutionName!=old?.InstitutionName))
            Require(InstitutionNames.Value.TryGetValue(p.InstitutionCode,out var name)&&name==p.InstitutionName,"Selecciona una institución válida del catálogo.");
        Require(p.Active,"El producto debe estar activo.");
        if(old==null)
        {
            Require(p.Type!="cash"&&p.SystemManaged!=true,"El efectivo base es único.");
            Require(p.Type!="credit-line"||allowCreateLine&&p.LinkedDepositAccountId!=null,"Agrega la línea de crédito desde su cuenta de depósito.");
            Require(!Credit(p)||p.CreditBalances.Any(b=>b.Currency=="CLP"),"Define el cupo nacional en CLP.");
            Require((p.StatementHistory?.Length??0)==0,"Registra el historial desde Facturación.");
        }
        else
        {
            Require(reconcile||p.BalanceReferenceDate==old.BalanceReferenceDate,"Confirma la conciliación del saldo.");
            if(old.BalanceReferenceDate!=null&&!reconcile)Require(Same(p.AvailableBalance,old.AvailableBalance)&&p.CreditBalances.All(b=>b.UsedMinor==(old.CreditBalances.SingleOrDefault(x=>x.Currency==b.Currency)?.UsedMinor??0)),"Confirma la conciliación para modificar el saldo o cupo utilizado.");
            if(reconcile)Require(p.BalanceReferenceDate!=null&&NotBefore(p.BalanceReferenceDate,old.BalanceReferenceDate)&&!d.Transactions.Any(t=>t.ProductId==p.Id&&string.CompareOrdinal(t.Date,p.BalanceReferenceDate)>0),"La referencia debe cubrir todos los movimientos registrados.");
            Require(old.Active&&p.Type==old.Type&&p.Source==old.Source&&p.SystemManaged==old.SystemManaged,"No se puede cambiar el tipo, origen o propiedad del producto.");
            if(old.Type=="credit-line"&&old.LinkedDepositAccountId!=null)Require(p.LinkedDepositAccountId==old.LinkedDepositAccountId,"La línea debe permanecer vinculada a su cuenta de depósito.");
            Require(Same(old.StatementHistory,p.StatementHistory),"Edita los cierres desde Facturación.");
            if(old.Type=="cash")Require(p.Name==old.Name&&(reconcile||Same(p.AvailableBalance,old.AvailableBalance))&&p.InstitutionCode==null&&p.InstitutionName==null&&p.Last4==null,"El saldo y nombre del efectivo se conservan.");
            foreach(var b in old.CreditBalances)
                if(!p.CreditBalances.Any(n=>n.Currency==b.Currency))
                    Require(b.UsedMinor==0&&!(old.StatementAmounts??[]).Any(a=>a.Currency==b.Currency&&a.BilledMinor>0)&&!d.Transactions.Any(t=>t.ProductId==old.Id&&t.Amount.Currency==b.Currency),"No se puede retirar una moneda con deuda, facturación o movimientos.");
            if(old.AvailableBalance!=null)Require(p.AvailableBalance?.Currency==old.AvailableBalance.Currency,"No se puede cambiar la moneda del saldo.");
        }
        return d with {Products=old==null?[..d.Products,p]:d.Products.Select(x=>x.Id==p.Id?p:x).ToArray(), Transactions=reconcile?d.Transactions.Select(t=>t.ProductId==p.Id?t with{IncludedOnReferenceDate=t.Date==p.BalanceReferenceDate?true:null}:t).ToArray():d.Transactions};
    }
    static FinancialData RecordStatement(FinancialData d,string? id,CreditStatement statement,string? editingDate)
    {
        var p=FindProduct(d,id);
        Require(p.Type=="credit-card"&&p.Active,"Selecciona una tarjeta activa.");
        ValidateStatement(statement);
        var previous=(p.StatementHistory??[]).ToList();
        if(p.LastBillingDate!=null)previous.Add(new(p.LastBillingDate,p.StatementAmounts??[],p.PaymentDueDate));
        var undated=p.LastBillingDate==null&&(p.PaymentDueDate!=null||(p.StatementAmounts?.Length??0)>0);
        Require(!undated||editingDate=="","Completa primero el estado sin fecha.");
        Require(editingDate==null||editingDate==""&&undated||previous.Any(s=>s.BillingDate==editingDate),"Estado no disponible para editar.");
        previous.RemoveAll(s=>s.BillingDate==editingDate);
        Require(!previous.Any(s=>s.BillingDate==statement.BillingDate),"Ya existe un cierre en esa fecha.");
        previous.Add(statement);
        var ordered=previous.OrderByDescending(s=>s.BillingDate,StringComparer.Ordinal).ToArray();var latest=ordered[0];
        ValidateAmounts(latest.Amounts,p);
        var nextDate=p.NextBillingDate!=null&&string.CompareOrdinal(p.NextBillingDate,latest.BillingDate)>0?p.NextBillingDate:null;
        var next=p with{LastBillingDate=latest.BillingDate,PaymentDueDate=latest.DueDate,StatementAmounts=latest.Amounts.Length==0?null:latest.Amounts,
            StatementHistory=ordered.Length==1?null:ordered[1..],NextBillingDate=nextDate,NextPaymentDueDate=nextDate==null?null:p.NextPaymentDueDate};
        return d with {Products=d.Products.Select(x=>x.Id==id?next:x).ToArray()};
    }
}
