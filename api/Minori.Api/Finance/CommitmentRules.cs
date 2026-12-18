using System.Globalization;
using System.Numerics;

namespace Minori.Api.Finance;

public static partial class FinanceRules
{
    static DateOnly? Occurrence(DateOnly start,Frequency f,int index)
    {
        try {var step=checked(f.Every*index);return f.Unit switch{"day"=>start.AddDays(step),"week"=>start.AddDays(checked(step*7)),"month"=>start.AddMonths(step),"year"=>start.AddYears(step),_=>null};}
        catch(ArgumentOutOfRangeException){return null;}
    }
    static void ValidateCommitment(Commitment c,FinancialData d)
    {
        Require(Id(c.Id)&&Text(c.Name,90)&&Optional(c.Description,200)&&(c.Direction is "payable" or "receivable")&&c.Currency=="CLP"&&(c.Type is "balance" or "installments" or "recurring"),"Compromiso inválido.");
        CategoryAllowed(d,c.CategoryId,c.Direction=="payable"?"expense":"income");
        Require(c.DueItems!=null&&c.DueItems.Length is >=1 and <=1000&&c.DueItems.All(i=>i!=null)&&c.DueItems.Select(i=>i.Id).Distinct().Count()==c.DueItems.Length,"Vencimientos inválidos.");
        BigInteger total=0;
        foreach(var item in c.DueItems!){Require(Id(item.Id)&&Positive(item.AmountMinor)&&item.PaidMinor==0&&(Date(item.Date)||item.Date==null&&c.Type=="balance"),"Monto, abono o vencimiento inválido.");total+=item.AmountMinor;}
        Require(total<=MaxMinor,"El total del compromiso supera el rango permitido.");
        if(c.Type=="balance"){Require(c.Schedule==null&&c.DueItems!.Length==1,"Un saldo tiene un único vencimiento.");return;}
        var s=Need(c.Schedule);var f=Need(s.Frequency);var end=Need(s.End);
        Require(Date(s.FirstDate)&&f.Every is >=1 and <=1000&&(f.Unit is "day" or "week" or "month" or "year"),"Frecuencia inválida.");
        var start=DateOnly.ParseExact(s.FirstDate,"yyyy-MM-dd",CultureInfo.InvariantCulture);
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
    static FinancialData CreateCommitment(FinancialData d,Commitment c)
    {
        Require(!d.Commitments.Any(x=>x.Id==c.Id),"Compromiso duplicado.");
        ValidateCommitment(c,d);
        Require(!c.DueItems.Any(i=>d.Commitments.Any(x=>x.DueItems.Any(old=>old.Id==i.Id))),"Vencimiento duplicado.");
        return d with{Commitments=[..d.Commitments,c]};
    }
}
