using System.Globalization;
using System.Numerics;

namespace Minori.Api.Finance;

public static partial class FinanceRules
{
    static void ValidateLink(FinancialData d,Transaction t,CommitmentLink link)
    {
        var c=d.Commitments.SingleOrDefault(c=>c.Id==link.CommitmentId)??throw new FinanceException("Compromiso no disponible.");
        Require(c.Schedule?.End.Kind!="indefinite"||c.Schedule.End.Date==null||string.CompareOrdinal(c.Schedule.End.Date,c.Schedule.FirstDate)>=0,"La suscripción se canceló antes de su primer vencimiento.");
        var expense=(c.Direction=="payable")!=link.Refund;
        Require(t.Kind==(expense?"expense":"income")&&t.Amount.Currency==c.Currency&&Positive(link.Minor)&&link.Minor<=Math.Abs(t.Amount.Minor),"El abono o devolución no es compatible con el movimiento.");
    }
    static FinancialData LinkMovement(FinancialData d,string? id,CommitmentLink? link)
    {
        var t=d.Transactions.SingleOrDefault(t=>t.Id==id)??throw new FinanceException("Movimiento no disponible.");
        if(link!=null)ValidateLink(d,t,link);
        return d with{Transactions=d.Transactions.Select(x=>x.Id==id?x with{CommitmentLink=link}:x).ToArray()};
    }
    static FinancialData RecalculateCommitments(FinancialData d)
    {
        var links=d.Transactions.Where(t=>t.CommitmentLink!=null).ToArray();
        foreach(var t in links)ValidateLink(d,t,t.CommitmentLink!);
        return d with{Commitments=d.Commitments.Select(c=>{
            c=ExpandRecurring(c,Today());
            var total=c.DueItems.Aggregate(BigInteger.Zero,(s,i)=>s+i.AmountMinor);
            BigInteger net=0;
            foreach(var t in links.Where(t=>t.CommitmentLink!.CommitmentId==c.Id).OrderBy(t=>t.Date,StringComparer.Ordinal).ThenBy(t=>t.CommitmentLink!.Refund))
            {
                var l=t.CommitmentLink!;
                var dueAtPayment=c.Schedule?.End.Kind=="indefinite"?c.DueItems.Where(i=>i.Date!=null&&string.CompareOrdinal(i.Date,t.Date)<=0).Aggregate(BigInteger.Zero,(sum,i)=>sum+i.AmountMinor):total;
                if(l.Refund)Require(net-dueAtPayment>=l.Minor,"La devolución supera el excedente disponible.");
                net+=l.Refund?-l.Minor:l.Minor;
                Require(net<=MaxMinor,"El total de abonos supera el rango permitido.");
            }
            var left=net;
            return c with{DueItems=c.DueItems.Select(i=>{var paid=BigInteger.Min(left,i.AmountMinor);left-=paid;return i with{PaidMinor=(long)paid};}).ToArray()};
        }).ToArray()};
    }
    internal static FinancialData RefreshRecurring(FinancialData d) => d.Commitments.Any(c=>c.Schedule?.End.Kind=="indefinite")?RecalculateCommitments(d):d;
    static DateOnly? Occurrence(DateOnly start,Frequency f,int index)
    {
        try {var step=checked(f.Every*index);return f.Unit switch{"day"=>start.AddDays(step),"week"=>start.AddDays(checked(step*7)),"month"=>start.AddMonths(step),"year"=>start.AddYears(step),_=>null};}
        catch(ArgumentOutOfRangeException){return null;}
    }
    static void ValidateCommitment(Commitment c,FinancialData d)
    {
        Require(Id(c.Id)&&Text(c.Name,90)&&Optional(c.Description,200)&&(c.Direction is "payable" or "receivable")&&c.Currency=="CLP"&&(c.Type is "balance" or "installments" or "recurring"),"Compromiso inválido.");
        CategoryAllowed(d,c.CategoryId,c.Direction=="payable"?"expense":"income");
        ValidateCommitmentCard(c,d);
        Require(c.DueItems!=null&&c.DueItems.Length is >=1 and <=1000&&c.DueItems.All(i=>i!=null)&&c.DueItems.Select(i=>i.Id).Distinct().Count()==c.DueItems.Length,"Vencimientos inválidos.");
        BigInteger total=0;
        foreach(var item in c.DueItems!){Require(Id(item.Id)&&Positive(item.AmountMinor)&&item.PaidMinor==0&&(Date(item.Date)||item.Date==null&&c.Type=="balance"),"Monto, abono o vencimiento inválido.");total+=item.AmountMinor;}
        Require(total<=MaxMinor,"El total del compromiso supera el rango permitido.");
        if(c.Type=="balance"){Require(c.Schedule==null&&c.DueItems!.Length==1,"Un saldo tiene un único vencimiento.");return;}
        var s=Need(c.Schedule);var f=Need(s.Frequency);var end=Need(s.End);
        Require(Date(s.FirstDate)&&f.Every is >=1 and <=1000&&(f.Unit is "day" or "week" or "month" or "year"),"Frecuencia inválida.");
        var start=DateOnly.ParseExact(s.FirstDate,"yyyy-MM-dd",CultureInfo.InvariantCulture);
        if(end.Kind=="indefinite"){
            Require(c.Type=="recurring"&&end.Count==null&&end.Date==null&&c.DueItems!.Length==1&&c.DueItems[0].Date==s.FirstDate,"Recurrencia indefinida inválida.");
            return;
        }
        Require(end.Kind=="count"&&end.Count is >=1 and <=1000||end.Kind=="date"&&Date(end.Date)&&NotBefore(end.Date,s.FirstDate),"Término del plan inválido.");
        var dates=new List<string>();
        for(int i=0;i<=1000;i++)
        {
            if(end.Kind=="count"&&i>=end.Count)break;
            var occurrence=Occurrence(start,f,i);
            if(end.Kind=="date"&&(occurrence==null||string.CompareOrdinal(occurrence.Value.ToString("yyyy-MM-dd",CultureInfo.InvariantCulture),end.Date)>0))break;
            Require(i<1000&&occurrence!=null,"El plan supera el rango de fechas o cantidad.");
            dates.Add(occurrence!.Value.ToString("yyyy-MM-dd",CultureInfo.InvariantCulture));
        }
        Require(c.DueItems!.Length==dates.Count&&c.DueItems.Select(i=>i.Date).SequenceEqual(dates)&&c.DueItems.All(i=>i.AmountMinor==c.DueItems[0].AmountMinor),"Los vencimientos no coinciden con el plan.");
    }
    static void ValidateCommitmentCard(Commitment c,FinancialData d)
    {
        if(c.CardProductId!=null)
            Require(d.Products.Any(p=>p.Id==c.CardProductId&&p.Type=="credit-card"&&p.Active&&p.CreditBalances.Any(b=>b.Currency==c.Currency)),"Selecciona una tarjeta de crédito activa y propia.");
    }
    static DateOnly Today()=>DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTime.UtcNow,"America/Santiago"));
    static Commitment ExpandRecurring(Commitment c,DateOnly through)
    {
        if(c.Schedule?.End.Kind!="indefinite")return c;
        var start=DateOnly.ParseExact(c.Schedule.FirstDate,"yyyy-MM-dd",CultureInfo.InvariantCulture);
        if(c.Schedule.End.Date is {} stop && DateOnly.ParseExact(stop,"yyyy-MM-dd",CultureInfo.InvariantCulture)<through)through=DateOnly.ParseExact(stop,"yyyy-MM-dd",CultureInfo.InvariantCulture);
        var items=c.DueItems.ToList();
        for(var index=items.Count;index<100000;index++){
            var date=Occurrence(start,c.Schedule.Frequency,index);
            if(date==null||date>through)break;
            var formatted=date.Value.ToString("yyyy-MM-dd",CultureInfo.InvariantCulture);
            var id="recurring-"+Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(c.Id+"|"+formatted))).ToLowerInvariant();
            items.Add(new DueItem(id,formatted,items[0].AmountMinor,0));
        }
        Require(items.Aggregate(BigInteger.Zero,(sum,i)=>sum+i.AmountMinor)<=MaxMinor,"El total generado supera el rango permitido.");
        return c with{DueItems=items.ToArray()};
    }
    static FinancialData EndCommitment(FinancialData d,string? id)
    {
        var c=d.Commitments.SingleOrDefault(c=>c.Id==id)??throw new FinanceException("Compromiso no disponible.");
        Require(c.Schedule?.End.Kind=="indefinite"&&c.Schedule.End.Date==null,"La recurrencia no está activa.");
        var today=Today();
        c=ExpandRecurring(c,today);
        if(DateOnly.ParseExact(c.Schedule!.FirstDate,"yyyy-MM-dd",CultureInfo.InvariantCulture)>today)
            Require(!d.Transactions.Any(t=>t.CommitmentLink?.CommitmentId==c.Id),"Desvincula los abonos antes de finalizar una suscripción que aún no comienza.");
        c=c with{Schedule=c.Schedule with{End=new ScheduleEnd("indefinite",Date:today.ToString("yyyy-MM-dd",CultureInfo.InvariantCulture))}};
        return d with{Commitments=d.Commitments.Select(x=>x.Id==id?c:x).ToArray()};
    }
    static FinancialData UpdateCommitment(FinancialData d,Commitment c)
    {
        var old=d.Commitments.SingleOrDefault(x=>x.Id==c.Id)??throw new FinanceException("Compromiso no disponible.");
        var linked=d.Transactions.Any(t=>t.CommitmentLink?.CommitmentId==old.Id);
        Require(!linked||old.Direction==c.Direction,"Desvincula los movimientos antes de cambiar el tipo de compromiso.");
        var locked=old.Schedule?.End.Kind=="indefinite"&&(old.Schedule.End.Date!=null||string.CompareOrdinal(old.Schedule.FirstDate,Today().ToString("yyyy-MM-dd",CultureInfo.InvariantCulture))<=0||linked);
        if(locked)
        {
            Require(c.Type==old.Type&&Same(c.Schedule,old.Schedule)&&c.DueItems!=null&&c.DueItems.Length>0&&c.DueItems[0]!=null&&c.DueItems[0].AmountMinor==old.DueItems[0].AmountMinor,"La suscripción ya generó obligaciones o tiene abonos; solo se pueden editar sus datos generales.");
            var seed=old.DueItems[0] with{PaidMinor=0};
            ValidateCommitment(c with{DueItems=[seed],Schedule=old.Schedule! with{End=new ScheduleEnd("indefinite")}},d);
            c=old with{Name=c.Name,Description=c.Description,CategoryId=c.CategoryId,Direction=c.Direction,CardProductId=c.CardProductId};
        }
        else
        {
            ValidateCommitment(c,d);
            Require(!c.DueItems.Any(i=>d.Commitments.Any(x=>x.Id!=old.Id&&x.DueItems.Any(other=>other.Id==i.Id))),"Vencimiento duplicado.");
        }
        return d with{Commitments=d.Commitments.Select(x=>x.Id==old.Id?c:x).ToArray()};
    }
    static FinancialData DeleteCommitment(FinancialData d,string? id)
    {
        Require(d.Commitments.Any(x=>x.Id==id),"Compromiso no disponible.");
        // Keep the original expenses, income, and their impact on balances.
        return d with{Commitments=d.Commitments.Where(c=>c.Id!=id).ToArray(),Transactions=d.Transactions.Select(t=>t.CommitmentLink?.CommitmentId==id?t with{CommitmentLink=null}:t).ToArray()};
    }
    static FinancialData CreateCommitment(FinancialData d,Commitment c)
    {
        Require(!d.Commitments.Any(x=>x.Id==c.Id),"Compromiso duplicado.");
        ValidateCommitment(c,d);
        Require(!c.DueItems.Any(i=>d.Commitments.Any(x=>x.DueItems.Any(old=>old.Id==i.Id))),"Vencimiento duplicado.");
        return d with{Commitments=[..d.Commitments,c]};
    }
}
