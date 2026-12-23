using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace Minori.Api.Finance;

public sealed class FinanceException(string message) : Exception(message);

public static partial class FinanceRules
{
    public const long MaxMinor = 9_007_199_254_740_991;
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull, RespectNullableAnnotations = true, RespectRequiredConstructorParameters = true };
    static readonly string[] Types = ["cash", "depositary", "credit-card", "credit-line", "other"];
    static readonly string[] Patterns = ["solid","rings","diagonal","wave","grid","dots","facets","aurora","dragon","japan"];
    static readonly string[] Currencies = ["CLP","USD","CLF"];
    static readonly string[] Uses = ["expense","income","transfer","both","expense-transfer","income-transfer","all"];
    static readonly Regex Hex = new("^#[0-9a-fA-F]{6}$");
    static void Require(bool condition, string message) { if (!condition) throw new FinanceException(message); }
    static T Need<T>(T? value) where T : class => value ?? throw new FinanceException("Faltan datos de la operación.");
    static bool Text(string? s, int max) => !string.IsNullOrWhiteSpace(s) && s.Length <= max;
    static bool Optional(string? s, int max) => s is null || s.Length <= max;
    static bool Id(string? s) => Text(s,150) && Regex.IsMatch(s!, @"^[a-zA-Z0-9_-]+$");
    static bool Nonnegative(long n) => n is >= 0 and <= MaxMinor;
    static bool Positive(long n) => n is > 0 and <= MaxMinor;
    static bool Signed(long n) => n != 0 && n >= -MaxMinor && n <= MaxMinor;
    static bool Color(string? s) => s != null && Hex.IsMatch(s);
    static bool Date(string? s) => DateOnly.TryParseExact(s,"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out _);
    static bool OptionalDate(string? s) => s is null || Date(s);
    static bool NotBefore(string? a, string? b) => a == null || b == null || string.CompareOrdinal(a,b)>=0;
    static bool Credit(Product p) => p.Type is "credit-card" or "credit-line";
    static bool Liquid(Product p) => p.Type is "cash" or "depositary";
    static bool Eligible(Product p, string kind, string currency) => p.Active &&
        (Liquid(p) && p.AvailableBalance?.Currency == currency || (kind == "expense" && Credit(p) || kind == "transfer" && p.Type == "credit-line") && p.CreditBalances.Any(b=>b.Currency==currency));
    static bool Same<T>(T a,T b) => JsonSerializer.Serialize(a,Json)==JsonSerializer.Serialize(b,Json);
    static Product FindProduct(FinancialData d,string? id) => d.Products.SingleOrDefault(p=>p.Id==id) ?? throw new FinanceException("Producto no disponible.");
    static bool Allows(string uses,string kind) => uses=="all" || uses==kind || uses=="both" && (kind is "expense" or "income") ||
        uses=="expense-transfer" && (kind is "expense" or "transfer") || uses=="income-transfer" && (kind is "income" or "transfer");
    static void CategoryAllowed(FinancialData d,string? id,string kind)
    {
        if (string.IsNullOrEmpty(id)) return;
        var c=d.Categories.SingleOrDefault(c=>c.Id==id);
        Require(c?.ParentId != null && Allows(c.Uses,kind),"Selecciona una subcategoría compatible.");
    }
    static string? NullIfEmpty(string? s) => string.IsNullOrWhiteSpace(s)?null:s.Trim();

    public static FinancialData Empty(Guid owner) => new(
        [new Product("cash-base-"+owner,"Efectivo","CL","cash","manual",true,[]) { AvailableBalance=new("CLP",0),SystemManaged=true }],
        [],[],[],[]);
    public static FinancialData Initial(Guid owner) => AddBase(Empty(owner),owner);

    record SeedEntry(string Key,string Name,string Icon);
    record SeedGroup(string Key,string Name,string Icon,string Color,string Uses,SeedEntry[] Children);
    static readonly SeedGroup[] Seeds = LoadSeeds();
    static SeedGroup[] LoadSeeds()
    {
        using var resource=typeof(FinanceRules).Assembly.GetManifestResourceStream("Minori.Api.Finance.base-categories.json") ?? throw new InvalidOperationException("Catálogo base ausente.");
        return JsonSerializer.Deserialize<SeedGroup[]>(resource,Json)!;
    }
    static string Normalize(string name) => new string(name.Trim().Normalize(NormalizationForm.FormD).Where(c=>CharUnicodeInfo.GetUnicodeCategory(c)!=UnicodeCategory.NonSpacingMark).ToArray()).ToLowerInvariant();
    static FinancialData AddBase(FinancialData d,Guid owner)
    {
        var categories=d.Categories.ToList();
        Category? Add(string id,string name,string icon,string color,string uses,string? parent)
        {
            var old=categories.Find(c=>c.Id==id);
            if(old!=null && old.ParentId!=parent) return null;
            old ??= categories.Find(c=>c.ParentId==parent && Normalize(c.Name)==Normalize(name));
            if(old!=null)return old;
            var c=new Category(id,name,color,uses,parent,icon);categories.Add(c);return c;
        }
        foreach(var group in Seeds)
        {
            var id=$"base-category-{owner}-{group.Key}";
            var root=Add(id,group.Name,group.Icon,group.Color,group.Uses,null);
            if(root==null || root.Uses!=group.Uses)continue;
            foreach(var child in group.Children)Add(id+"-"+child.Key,child.Name,child.Icon,root.Color,root.Uses,root.Id);
        }
        return d with {Categories=categories.ToArray()};
    }

    public static FinancialData Apply(FinancialData data,Guid owner,FinanceCommand cmd)
    {
        var next=cmd.Kind switch
        {
            "save-product" => SaveProductWithLine(data,Need(cmd.Product),cmd.Reconcile,cmd.LinkedLine),
            "default-product" => SetDefault(data,cmd.ProductId),
            "save-category" => SaveCategory(data,Need(cmd.Category)),
            "delete-category" => DeleteCategory(data,cmd.CategoryId),
            "base-categories" => AddBase(data,owner),
            "create-movement" => CreateMovement(data,Need(cmd.Transactions)),
            "import-kane-expenses" => ImportKaneExpenses(data,Need(cmd.Transactions),cmd.KaneCards??[],cmd.KaneDeposits??[]),
            "edit-movement" => EditMovement(data,cmd.MovementId,Need(cmd.Edit)),
            "save-movement-rule" => SaveMovementRule(data,Need(cmd.Rule),cmd.ApplyToPast),
            "move-movement-rule" => MoveMovementRule(data,cmd.RuleId,cmd.RuleDirection),
            "delete-movement-rule" => DeleteMovementRule(data,cmd.RuleId),
            "create-commitment" => CreateCommitment(data,Need(cmd.Commitment)),
            "update-commitment" => UpdateCommitment(data,Need(cmd.Commitment)),
            "delete-commitment" => DeleteCommitment(data,cmd.CommitmentId),
            "end-commitment" => EndCommitment(data,cmd.CommitmentId),
            "link-movement" => LinkMovement(data,cmd.MovementId,cmd.Link),
            "update-installments" => UpdateInstallments(data,cmd.MovementId,Need(cmd.InstallmentPlan)),
            "reference-inclusion" => SetReferenceInclusion(data,cmd.MovementId,cmd.IncludedOnReferenceDate==true),
            "record-statement" => RecordStatement(data,cmd.ProductId,Need(cmd.Statement),cmd.EditingDate),
            "reset" => Empty(owner),
            _ => throw new FinanceException("Operación financiera desconocida.")
        };
        if (cmd.Kind is "create-movement" or "import-kane-expenses") next=ApplyRulesToNewMovements(data,next);
        next=RecalculateCommitments(next);
        Validate(next,owner);
        return next;
    }

    static FinancialData SetDefault(FinancialData d,string? id)
    {
        Require(Eligible(FindProduct(d,id),"expense","CLP"),"Selecciona un producto activo compatible con gastos en CLP.");
        return d with {DefaultMovementProductId=id};
    }
    static FinancialData SaveCategory(FinancialData d,Category c)
    {
        var old=d.Categories.SingleOrDefault(x=>x.Id==c.Id);
        Require(old==null||old.ParentId==c.ParentId,"No se puede cambiar la categoría superior.");
        var parent=c.ParentId==null?null:d.Categories.SingleOrDefault(x=>x.Id==c.ParentId&&x.ParentId==null&&x.Id!=c.Id);
        Require(c.ParentId==null||parent!=null,"Categoría principal inválida.");
        c=c with {Name=Need(c.Name).Trim(),Uses=parent?.Uses??c.Uses};
        var updated=d.Categories.Select(x=>x.Id==c.Id?c:x.ParentId==c.Id?x with {Uses=c.Uses}:x).ToArray();
        return d with {Categories=old==null?[..updated,c]:updated};
    }
    static FinancialData DeleteCategory(FinancialData d,string? id)
    {
        Require(d.Categories.Any(c=>c.Id==id),"Categoría no disponible.");
        var ids=d.Categories.Where(c=>c.Id==id||c.ParentId==id).Select(c=>c.Id).ToHashSet();
        return d with {Categories=d.Categories.Where(c=>!ids.Contains(c.Id)).ToArray(),
            Transactions=d.Transactions.Select(t=>t.CategoryId!=null&&ids.Contains(t.CategoryId)?t with{CategoryId=null}:t).ToArray(),
            Commitments=d.Commitments.Select(c=>c.CategoryId!=null&&ids.Contains(c.CategoryId)?c with{CategoryId=null}:c).ToArray(),
            MovementRules=d.MovementRules.Select(rule=>rule.Action.CategoryId is {} categoryId&&ids.Contains(categoryId)?rule with{Enabled=false}:rule).ToArray()};
    }
    public static void Validate(FinancialData d,Guid owner)
    {
        Require(d.Products.Length<=1000&&d.Categories.Length<=3000&&d.Transactions.Length<=50000&&d.Commitments.Length<=3000,"Perfil fuera del rango admitido.");
        Require(d.Products.Select(p=>p.Id).Distinct().Count()==d.Products.Length&&d.Categories.Select(c=>c.Id).Distinct().Count()==d.Categories.Length&&
            d.Transactions.Select(t=>t.Id).Distinct().Count()==d.Transactions.Length&&d.Commitments.Select(c=>c.Id).Distinct().Count()==d.Commitments.Length,"Identificadores duplicados.");
        Require(d.Products.Count(p=>p.Type=="cash")==1&&d.Products.Any(p=>p.Id=="cash-base-"+owner&&p.Type=="cash"&&p.Active&&p.SystemManaged==true&&p.Name=="Efectivo"&&p.AvailableBalance?.Currency=="CLP")&&d.Products.All(p=>p.Type=="cash"||p.SystemManaged!=true),"El efectivo base es único y permanente.");
        foreach(var p in d.Products)ValidateProduct(p,d);
        var cats=d.Categories.ToDictionary(c=>c.Id);
        var names=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach(var c in d.Categories)
        {
            Require(Id(c.Id)&&Text(c.Name,60)&&Color(c.Color)&&Uses.Contains(c.Uses)&&Optional(c.Icon,80)&&names.Add((c.ParentId??"")+"|"+c.Name.Trim()),"Categoría inválida o duplicada.");
            if(c.ParentId!=null)Require(cats.TryGetValue(c.ParentId,out var parent)&&parent.ParentId==null&&parent.Uses==c.Uses,"Subcategoría o uso heredado inválido.");
        }
        // Commands do not replace existing movements or obligations with client snapshots.
        foreach(var t in d.Transactions)CategoryAllowed(d,t.CategoryId,t.Kind=="card-payment"?"transfer":t.Kind);
        foreach(var c in d.Commitments){CategoryAllowed(d,c.CategoryId,c.Direction=="payable"?"expense":"income");ValidateCommitmentCard(c,d);}
        if(d.DefaultMovementProductId!=null)Require(Eligible(FindProduct(d,d.DefaultMovementProductId),"expense","CLP"),"Producto predeterminado incompatible.");
    }
}
