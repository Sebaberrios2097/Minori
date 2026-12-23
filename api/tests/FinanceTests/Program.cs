using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Npgsql;
using Minori.Api.Finance;
using Minori.Api.Accounts;
using Minori.Api.Okaname;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

var owner=Guid.NewGuid();
var other=Guid.NewGuid();
var d=FinanceRules.Initial(owner);
var count=0;
void Check(bool value,string message){if(!value)throw new Exception(message);count++;}
void Reject(Func<FinancialData> action,string message){try{action();throw new Exception(message);}catch(FinanceException){count++;}}
FinancialData Apply(FinanceCommand command)=>FinanceRules.Apply(d,owner,command);
var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?> {
    ["DATABASE_URL"] = "postgresql://minori:synthetic%3B%40%3A@private-db:5432/minori"
}).Build();
var connection = new NpgsqlConnectionStringBuilder(DatabaseConnection.Resolve(config));
Check(connection.Host == "private-db" && connection.Database == "minori" && connection.Port == 5432 && connection.Password == "synthetic;@:" && connection.MaxPoolSize == 20, "Render URL translation");
Check(connection.GssEncryptionMode == GssEncryptionMode.Disable && connection.SslMode == SslMode.Prefer, "Render password authentication without optional Kerberos library");
config["DATABASE_URL"] = null;
config["ConnectionStrings:Minori"] = "Host=localhost;Database=minori";
Check(DatabaseConnection.Resolve(config) == "Host=localhost;Database=minori", "Compose connection");
var privateAccount = new Account { Email = "synthetic@example.invalid", Alias = "Semilla", PasswordHash = "" };
Check(privateAccount.AdultVersion == "" && privateAccount.TermsVersion == "" && privateAccount.PrivacyVersion == "" && privateAccount.LegalAcceptedAt is null && !privateAccount.AnalyticsActive, "Private accounts have no fabricated legal evidence");
var cash=d.Products.Single();
var importCard = new Product("import-card", "Tarjeta ficticia", "CL", "credit-card", "manual", true,
    [new("CLP", 10000, 1000, 9000), new("USD", 2000, 500, 1500)]) { BillingDay = 19, PaymentDay = 5, BalanceReferenceDate = "2026-12-19" };
var beforeImport = d with { Products = [cash, importCard] };
var kaneClp = new Transaction("kane-test-clp", importCard.Id, "Gasto ficticio", "Gasto ficticio",
    new("CLP", -200), "2026-12-18", "expense", "kane");
var kaneUsd = kaneClp with { Id = "kane-test-usd", Amount = new("USD", -350), Date = "2026-12-19", IncludedOnReferenceDate = true };
var kaneLater = kaneUsd with { Id = "kane-test-later", Amount = new("USD", -100), Date = "2026-12-20", IncludedOnReferenceDate = null };
var importCommand = new FinanceCommand(0, "import-kane-expenses") { Transactions = [kaneClp, kaneUsd, kaneLater] };
var imported = FinanceRules.Apply(beforeImport, owner, importCommand);
Check(imported.Transactions.Length == 3 && imported.Products[1].CreditBalances.Select(b => b.UsedMinor).SequenceEqual([1000L, 600L]), "Kane import preserves historical amounts and applies later expense in its own currency");
var replay = FinanceRules.Apply(imported, owner, importCommand);
Check(replay.Transactions.Length == 3 && replay.Products[1].CreditBalances[1].UsedMinor == 600, "Kane import replay does not charge twice");
var newKaneCard = importCard with { Id = "kane-card-fixture", InstitutionName = "Institución ficticia", Last4 = "0123" };
var newCardCommand = importCommand with { KaneCards = [newKaneCard], Transactions = [kaneClp with { ProductId = newKaneCard.Id }, kaneUsd with { ProductId = newKaneCard.Id }] };
var withNewKaneCard = FinanceRules.Apply(d, owner, newCardCommand);
Check(withNewKaneCard.Products.Length == 2 && withNewKaneCard.Transactions.All(t => t.ProductId == newKaneCard.Id)
    && withNewKaneCard.Products[1].CreditBalances.Select(b => b.UsedMinor).SequenceEqual([1000L, 500L]), "Kane creates a card and its historical expenses atomically");
var newCardReplay = FinanceRules.Apply(withNewKaneCard, owner, newCardCommand);
Check(newCardReplay.Products.Length == 2 && newCardReplay.Transactions.Length == 2, "Kane card and expenses are stable on replay");
var duplicateKaneCard = newKaneCard with { Id = "kane-card-duplicate" };
Reject(() => FinanceRules.Apply(withNewKaneCard, owner, newCardCommand with { KaneCards = [duplicateKaneCard],
    Transactions = [kaneClp with { Id = "kane-duplicate", ProductId = duplicateKaneCard.Id }] }), "Existing card must be selected rather than recreated");
Reject(() => FinanceRules.Apply(d, owner, newCardCommand with { Transactions = [kaneClp] }), "Kane card requires linked expenses");
Reject(() => FinanceRules.Apply(d, owner, newCardCommand with { Transactions = [kaneClp with { ProductId = newKaneCard.Id },
    kaneLater with { ProductId = newKaneCard.Id, Amount = new("USD", -2500) }] }), "Invalid expense prevents the entire new-card batch");
var kaneAccount = new Product("kane-account-fixture", "Cuenta ficticia", "CL", "depositary", "manual", true, [])
    { InstitutionName = "Banco ficticio", AvailableBalance = new("CLP", -300), BalanceReferenceDate = "2026-12-19" };
var kaneLine = new Product("kane-line-fixture", "Línea ficticia", "CL", "credit-line", "manual", true, [new("CLP", 1000, 0, 1000)])
    { InstitutionName = "Banco ficticio", LinkedDepositAccountId = kaneAccount.Id, BalanceReferenceDate = "2026-12-19" };
var depositImport = importCommand with { KaneDeposits = [new(kaneAccount, kaneLine)], Transactions = [kaneClp with { ProductId = kaneAccount.Id }] };
var withKaneDeposit = FinanceRules.Apply(d, owner, depositImport);
Check(withKaneDeposit.Products.Length == 3 && withKaneDeposit.Transactions.Single().ProductId == kaneAccount.Id
    && withKaneDeposit.Products.Single(p => p.Id == kaneAccount.Id).AvailableBalance?.Minor == -300, "Kane deposit links line and imports historical expense without changing the observed balance");
Check(FinanceRules.Apply(withKaneDeposit, owner, depositImport).Products.Length == 3, "Kane deposit replay preserves the account and credit line");
Reject(() => FinanceRules.Apply(d, owner, depositImport with { KaneDeposits = [new(kaneAccount)] }), "Kane negative deposit requires a line");
Reject(() => FinanceRules.Apply(d, owner, depositImport with { KaneDeposits = [new(kaneAccount, kaneLine with { InstitutionName = "Otro banco ficticio" })] }), "Kane credit line must belong to the same institution");
Reject(() => FinanceRules.Apply(beforeImport, owner, importCommand with { Transactions = [kaneClp, kaneUsd with { IncludedOnReferenceDate = null }] }), "Kane import requires a same-day decision");
Reject(() => FinanceRules.Apply(beforeImport, owner, importCommand with { Transactions = [kaneClp, kaneUsd with { ProductId = FinanceRules.Initial(other).Products[0].Id }] }), "Kane import rejects another owner's product");
Reject(() => FinanceRules.Apply(imported, owner, importCommand with { Transactions = [kaneUsd with { Amount = new("USD", -351) }] }), "Kane import rejects a conflicting replay");
Reject(() => FinanceRules.Apply(beforeImport, owner, new(0, "create-movement") { Transactions = [kaneUsd with { Source = "manual" }] }), "Manual USD entry is still rejected");
var editedImport = FinanceRules.Apply(imported, owner, new(0, "edit-movement") { MovementId = kaneUsd.Id, Edit = new("Nombre ficticio") });
Check(editedImport.Transactions.Single(t => t.Id == kaneUsd.Id).Name == "Nombre ficticio", "Kane import stays editable for descriptive fields");
Reject(() => FinanceRules.Apply(imported, owner, new(0, "edit-movement") { MovementId = kaneUsd.Id,
    Edit = new("Gasto ficticio", Financial: new("2026-12-18", 350, "expense", importCard.Id)) }), "Imported financial facts cannot be edited");
Check(cash.AvailableBalance!.Minor==0&&d.Categories.Length==56,"Initial profile");
Check(FinanceRules.Initial(other).Products[0].Id!=cash.Id,"Owner ids");
Check(JsonSerializer.Deserialize<FinancialData>(JsonSerializer.Serialize(d,FinanceRules.Json),FinanceRules.Json)!.Categories.Length==56,"API contract roundtrip");
Reject(()=>Apply(new(0,"save-product"){Product=cash with{AvailableBalance=new("CLP",123)}}),"Cash correction");
Reject(()=>Apply(new(0,"default-product"){ProductId=FinanceRules.Initial(other).Products[0].Id}),"Foreign ID");
var income=new Transaction("income",cash.Id,"Ingreso","Ingreso ficticio",new("CLP",150000),"2026-12-18","income","manual");
d=Apply(new(0,"create-movement"){Transactions=[income]});
Check(d.Products[0].AvailableBalance!.Minor==150000,"Income");
Reject(()=>Apply(new(0,"create-movement"){Transactions=[income]}),"Duplicate transaction");
var card=new Product("card","Tarjeta ficticia","CL","credit-card","manual",true,[new("CLP",50000,60000,0)]) {BillingDay=19,PaymentDay=5};
d=Apply(new(0,"save-product"){Product=card});
Reject(()=>Apply(new(0,"save-product"){Product=card with{CreditBalances=[new("CLP",50000,60000,-10000)]}}),"Negative availability");
var charge=new Transaction("charge","card","Compra","Compra ficticia",new("CLP",-1000),"2026-12-18","expense","manual");
Reject(()=>Apply(new(0,"create-movement"){Transactions=[charge]}),"Above limit");
var payment=new Transaction("payment",cash.Id,"Pago","Pago ficticio",new("CLP",-15000),"2026-12-18","card-payment","manual",CounterpartId:"receiver");
var receiver=payment with{Id="receiver",ProductId="card",Amount=new("CLP",15000),CounterpartId=payment.Id};
Reject(()=>Apply(new(0,"create-movement"){Transactions=[payment]}),"Unpaired payment");
d=Apply(new(0,"create-movement"){Transactions=[payment,receiver]});
Check(d.Products[0].AvailableBalance!.Minor==135000&&d.Products[1].CreditBalances[0].UsedMinor==45000&&d.Products[1].CreditBalances[0].AvailableMinor==5000,"Atomic payment");
d=Apply(new(0,"edit-movement"){MovementId="payment",Edit=new("Pago corregido",Financial:new("2026-12-18",12000,"transfer",cash.Id,"card"))});
Check(d.Products[0].AvailableBalance!.Minor==138000&&d.Products[1].CreditBalances[0].UsedMinor==48000&&d.Transactions.Single(t=>t.Id=="receiver").Amount.Minor==12000,"Atomic edit");
Reject(()=>Apply(new(0,"edit-movement"){MovementId="payment",Edit=new("Pago",Financial:new("2026-12-18",999999,"transfer",cash.Id,"card"))}),"Insufficient balance");
var root=d.Categories.First(c=>c.ParentId==null&&c.Uses=="expense");
var child=d.Categories.First(c=>c.ParentId==root.Id);
var expense=new Transaction("expense",cash.Id,"Gasto","Gasto",new("CLP",-2500),"2026-12-18","expense","manual",CategoryId:child.Id);
Reject(()=>Apply(new(0,"create-movement"){Transactions=[expense with{CategoryId=root.Id}]}),"Root assignment");
d=Apply(new(0,"create-movement"){Transactions=[expense]});
Reject(()=>Apply(new(0,"save-category"){Category=root with{Uses="income"}}),"Incompatible category change");
d=Apply(new(0,"delete-category"){CategoryId=root.Id});
Check(d.Transactions.Single(t=>t.Id=="expense").CategoryId==null&&d.Products[0].AvailableBalance!.Minor==135500,"Category deletion preserves balance");
var schedule=new Schedule("2027-01-31",new(1,"month"),new("count",3));
var c=new Commitment("commitment","Plan","payable","CLP","installments",[new("due1","2027-01-31",100,0),new("due2","2027-02-28",100,0),new("due3","2027-03-31",100,0)],Schedule:schedule);
Reject(()=>Apply(new(0,"create-commitment"){Commitment=c with{DueItems=[new("due1","2027-01-31",100,0)]}}),"Mismatched schedule");
d=Apply(new(0,"create-commitment"){Commitment=c});
d=Apply(new(0,"create-commitment"){Commitment=new("balance","Sin fecha","payable","CLP","balance",[new("due4",null,1000,0)])});
Check(JsonSerializer.Serialize(d,FinanceRules.Json).Contains("\"date\":null"),"Explicit null date");
d=Apply(new(0,"record-statement"){ProductId=card.Id,Statement=new("2026-11-19",[new("CLP",30000,1000)],"2026-12-05")});
d=Apply(new(0,"record-statement"){ProductId=card.Id,Statement=new("2026-12-19",[new("CLP",40000,1000)],"2027-01-05")});
Check(d.Products[1].StatementHistory?.Length==1&&d.Products[1].CreditBalances[0].UsedMinor==48000,"History without changing credit balance");
Reject(()=>Apply(new(0,"record-statement"){ProductId=card.Id,Statement=new("2026-12-19",[new("CLP",40000,1000)])}),"Duplicate statement");
d=Apply(new(0,"reset"));
Check(d.Products.Length==1&&d.Transactions.Length==0&&d.Commitments.Length==0&&d.Categories.Length==0&&d.Products[0].AvailableBalance!.Minor==0,"Reset");
var account=new Product("account","Cuenta ficticia","CL","depositary","manual",true,[]) {AvailableBalance=new("CLP",50000),BalanceReferenceDate="2026-12-19"};
d=Apply(new(0,"save-product"){Product=account});
var historical=new Transaction("historical",account.Id,"Gasto histórico","Gasto",new("CLP",-80000),"2026-11-10","expense","manual");
d=Apply(new(0,"create-movement"){Transactions=[historical]});
Check(d.Products.Single(p=>p.Id==account.Id).AvailableBalance!.Minor==50000,"Historical expense ignores current balance and funds limit");
var sameDay=historical with{Id="same-day",Date="2026-12-19",Amount=new("CLP",-10000),IncludedOnReferenceDate=true};
d=Apply(new(0,"create-movement"){Transactions=[sameDay]});
d=Apply(new(0,"reference-inclusion"){MovementId=sameDay.Id,IncludedOnReferenceDate=false});
Check(d.Products.Single(p=>p.Id==account.Id).AvailableBalance!.Minor==40000,"Same-day inclusion correction");
d=Apply(new(0,"save-product"){Product=card with{CreditBalances=[new("CLP",500000,0,500000)],BalanceReferenceDate="2026-12-19"}});
var installment=charge with{Id="installment",Date="2026-12-20",Amount=new("CLP",-100000),InstallmentPlan=new(3,0,120001,"2027-02-05")};
d=Apply(new(0,"create-movement"){Transactions=[installment]});
Check(d.Products.Single(p=>p.Id==card.Id).CreditBalances[0].UsedMinor==120001,"Financed amount affects credit once");
d=Apply(new(0,"update-installments"){MovementId=installment.Id,InstallmentPlan=installment.InstallmentPlan! with{PaidCount=1}});
Check(d.Products.Single(p=>p.Id==card.Id).CreditBalances[0].UsedMinor==120001,"Recording paid count does not recreate bank payment");
d=Apply(new(0,"create-commitment"){Commitment=new("linked","Compromiso ficticio","payable","CLP","balance",[new("linked-due",null,7000,0)])});
d=Apply(new(0,"link-movement"){MovementId=sameDay.Id,Link=new("linked",9000)});
Check(d.Commitments.Single().DueItems[0].PaidMinor==7000&&d.Products.Single(p=>p.Id==account.Id).AvailableBalance!.Minor==40000,"Linked movement settles only once and retains excess");
var refund=new Transaction("refund",account.Id,"Devolución","Devolución",new("CLP",2000),"2026-12-20","income","manual"){CommitmentLink=new("linked",2000,true)};
d=Apply(new(0,"create-movement"){Transactions=[refund]});
Check(d.Commitments.Single().DueItems[0].PaidMinor==7000&&d.Products.Single(p=>p.Id==account.Id).AvailableBalance!.Minor==42000,"Refund settles excess without changing paid principal");
Reject(()=>Apply(new(0,"link-movement"){MovementId=sameDay.Id}),"Cannot orphan refund by unlinking original payment");
d=Apply(new(0,"link-movement"){MovementId=refund.Id});
d=Apply(new(0,"link-movement"){MovementId=sameDay.Id});
Check(d.Commitments.Single().DueItems[0].PaidMinor==0,"Unlink restores pending principal");
var historicalPlan=installment with{Id="historical-plan",Date="2026-11-20",InstallmentPlan=new(3,1,90000,"2026-12-05"),Amount=new("CLP",-90000)};
d=Apply(new(0,"create-movement"){Transactions=[historicalPlan]});
Check(d.Products.Single(p=>p.Id==card.Id).CreditBalances[0].UsedMinor==120001,"Historical installments already included in reported utilization");
var destination=new Product("destination","Otra cuenta","CL","depositary","manual",true,[]){AvailableBalance=new("CLP",0),BalanceReferenceDate="2026-12-01"};
d=Apply(new(0,"save-product"){Product=destination});
var outgoing=historical with{Id="outgoing",Date="2026-12-10",Amount=new("CLP",-5000),Kind="transfer",CounterpartId="incoming"};
var incoming=outgoing with{Id="incoming",CounterpartId=outgoing.Id,ProductId=destination.Id,Amount=new("CLP",5000)};
d=Apply(new(0,"create-movement"){Transactions=[outgoing,incoming]});
Check(d.Products.Single(p=>p.Id==account.Id).AvailableBalance!.Minor==42000&&d.Products.Single(p=>p.Id==destination.Id).AvailableBalance!.Minor==5000,"Transfer applies each leg against its own reference");
using(var db=new MinoriDb(new DbContextOptionsBuilder<MinoriDb>().UseNpgsql("Host=localhost;Database=synthetic;Username=synthetic;Password=synthetic").Options))
{
    Check(db.Database.GetMigrations().Contains("20261219150000_FinancialFlows"),"Financial migration is discoverable");
    var sql=db.GetService<IMigrator>().GenerateScript("20261219140000_NormalizeFinance","20261219150000_FinancialFlows");
    Check(sql.Contains("balance_reference_date")&&sql.Contains("fk_transaction_commitment")&&sql.Contains("minori_read_finance_base"),"Financial migration generates relational SQL");
}
var currentCash=d.Products.Single(p=>p.Type=="cash");
d=Apply(new(0,"save-product"){Product=currentCash with{AvailableBalance=new("CLP",123456),BalanceReferenceDate="2026-12-19"},Reconcile=true});
Check(d.Products.Single(p=>p.Type=="cash").AvailableBalance!.Minor==123456,"Cash can be reconciled without creating a movement");
var recurringStart=DateOnly.FromDateTime(DateTime.UtcNow).AddMonths(-2).ToString("yyyy-MM-dd");
d=Apply(new(0,"create-commitment"){Commitment=new("subscription","Suscripción ficticia","payable","CLP","recurring",[new("sub-due",recurringStart,500,0)],Schedule:new(recurringStart,new(1,"month"),new("indefinite")))});
Check(d.Commitments.Single(c=>c.Id=="subscription").DueItems.Length>=2,"Indefinite recurrence expands accrued periods server-side");
var countBefore=d.Commitments.Single(c=>c.Id=="subscription").DueItems.Length;
d=Apply(new(0,"end-commitment"){CommitmentId="subscription"});
Check(d.Commitments.Single(c=>c.Id=="subscription").Schedule!.End.Date!=null&&d.Commitments.Single(c=>c.Id=="subscription").DueItems.Length==countBefore,"Ending recurrence preserves existing obligations");
using(var db=new MinoriDb(new DbContextOptionsBuilder<MinoriDb>().UseNpgsql("Host=localhost;Database=synthetic;Username=synthetic;Password=synthetic").Options))
{
    Check(db.Database.GetMigrations().Contains("20261219170000_LinkedOverdrafts"),"Overdraft migration discoverable");
    var sql=db.GetService<IMigrator>().GenerateScript("20261219160000_FlexibleSchedules","20261219170000_LinkedOverdrafts");
    Check(sql.Contains("ck_overdraft_balance")&&sql.Contains("DEFERRABLE INITIALLY DEFERRED"),"Overdraft migration generates deferred constraints");
}
var overdraftAccount=new Product("overdraft","Cuenta ficticia","CL","depositary","manual",true,[]){AvailableBalance=new("CLP",0)};
var overdraftLine=new Product("overdraft-line","Línea ficticia","CL","credit-line","manual",true,[new("CLP",50000,0,50000)]){LinkedDepositAccountId=overdraftAccount.Id};
Reject(()=>Apply(new(0,"save-product"){Product=overdraftAccount with{AvailableBalance=new("CLP",-1)}}),"Negative balance without line");
Reject(()=>Apply(new(0,"save-product"){Product=overdraftLine}),"Standalone line forbidden");
d=Apply(new(0,"save-product"){Product=overdraftAccount,LinkedLine=overdraftLine});
var overdraftPurchase=new Transaction("overdraft-purchase",overdraftAccount.Id,"Gasto","Compra ficticia",new("CLP",-40000),"2026-12-19","expense","manual");
d=Apply(new(0,"create-movement"){Transactions=[overdraftPurchase]});
Check(d.Products.Single(p=>p.Id==overdraftAccount.Id).AvailableBalance!.Minor==-40000&&d.Products.Single(p=>p.Id==overdraftLine.Id).CreditBalances[0].AvailableMinor==50000,"Overdraft leaves bank line untouched");
Reject(()=>Apply(new(0,"create-movement"){Transactions=[overdraftPurchase with{Id="over-limit",Amount=new("CLP",-10001)}]}),"Combined availability limit");
Reject(()=>Apply(new(0,"create-movement"){Transactions=[overdraftPurchase with{Id="line-over-limit",ProductId=overdraftLine.Id,Amount=new("CLP",-10001)}]}),"Direct line use also respects combined availability");
Reject(()=>Apply(new(0,"save-product"){Product=overdraftLine with{LinkedDepositAccountId=null}}),"Linked line cannot detach");
d=Apply(new(0,"create-movement"){Transactions=[overdraftPurchase with{Id="remaining-limit",Amount=new("CLP",-10000)}]});
Check(d.Products.Single(p=>p.Id==overdraftAccount.Id).AvailableBalance!.Minor==-50000,"Exact combined availability");
var draw=new Transaction("draw-line",overdraftLine.Id,"Regularización","Regularización ficticia",new("CLP",-40000),"2026-12-19","transfer","manual",CounterpartId:"draw-deposit");
var depositDraw=draw with{Id="draw-deposit",ProductId=overdraftAccount.Id,Amount=new("CLP",40000),CounterpartId=draw.Id};
Reject(()=>Apply(new(0,"create-movement"){Transactions=[draw]}),"Line draw requires counterpart");
Reject(()=>Apply(new(0,"create-movement"){Transactions=[draw with{Amount=new("CLP",-50001)},depositDraw with{Amount=new("CLP",50001)}]}),"Draw above line limit");
d=Apply(new(0,"create-movement"){Transactions=[draw,depositDraw]});
Check(d.Products.Single(p=>p.Id==overdraftAccount.Id).AvailableBalance!.Minor==-10000&&d.Products.Single(p=>p.Id==overdraftLine.Id).CreditBalances[0].UsedMinor==40000,"Partial overdraft reconciliation consumes line and restores deposit");
d=Apply(new(0,"edit-movement"){MovementId=depositDraw.Id,Edit=new("Regularización total",Financial:new("2026-12-19",50000,"transfer",overdraftLine.Id,overdraftAccount.Id))});
Check(d.Products.Single(p=>p.Id==overdraftAccount.Id).AvailableBalance!.Minor==0&&d.Products.Single(p=>p.Id==overdraftLine.Id).CreditBalances[0].AvailableMinor==0,"Editing both sides reconciles remaining overdraft");
var repay=draw with{Id="repay-line",ProductId=cash.Id,Amount=new("CLP",-10000),Kind="card-payment",CounterpartId="repay-receiver"};
var repayReceiver=repay with{Id="repay-receiver",ProductId=overdraftLine.Id,Amount=new("CLP",10000),CounterpartId=repay.Id};
d=Apply(new(0,"create-movement"){Transactions=[repay,repayReceiver]});
Check(d.Products.Single(p=>p.Id==overdraftLine.Id).CreditBalances[0].AvailableMinor==10000,"Repayment restores line availability");
var linePayment=draw with{Id="line-card-pay",Kind="card-payment",Amount=new("CLP",-2000),CounterpartId="line-card-receiver"};
var lineReceiver=linePayment with{Id="line-card-receiver",ProductId=card.Id,Amount=new("CLP",2000),CounterpartId=linePayment.Id};
var cardUsedBefore=d.Products.Single(p=>p.Id==card.Id).CreditBalances[0].UsedMinor;
d=Apply(new(0,"create-movement"){Transactions=[linePayment,lineReceiver]});
Check(d.Products.Single(p=>p.Id==overdraftLine.Id).CreditBalances[0].AvailableMinor==8000&&d.Products.Single(p=>p.Id==card.Id).CreditBalances[0].UsedMinor==cardUsedBefore-2000,"Line can fund credit card payment");
Reject(()=>Apply(new(0,"create-movement"){Transactions=[draw with{Id="card-draw",ProductId=card.Id,Amount=new("CLP",-1000),CounterpartId="card-draw-receiver"},depositDraw with{Id="card-draw-receiver",Amount=new("CLP",1000),CounterpartId="card-draw"}]}),"Credit card cannot originate transfer");
var statusCard=d.Products.Single(p=>p.Id==card.Id);
d=Apply(new(0,"save-product"){Product=statusCard with{CardBlocked=true,CardDelinquency="overdue"}});
var marked=d.Products.Single(p=>p.Id==card.Id);
Check(marked.CardBlocked==true&&marked.CardDelinquency=="overdue"&&marked.CreditBalances.SequenceEqual(statusCard.CreditBalances),"Card status does not alter limits");
Reject(()=>Apply(new(0,"save-product"){Product=marked with{CardDelinquency="invalid"}}),"Invalid delinquency rejected");
Reject(()=>Apply(new(0,"save-product"){Product=d.Products.Single(p=>p.Id==overdraftAccount.Id) with{CardBlocked=true}}),"Only credit cards have card statuses");
d=Apply(new(0,"save-product"){Product=marked with{CardBlocked=null,CardDelinquency="current"}});
Check(d.Products.Single(p=>p.Id==card.Id).CardBlocked==null&&d.Products.Single(p=>p.Id==card.Id).CardDelinquency=="current","Unblock and manual current status");
using(var db=new MinoriDb(new DbContextOptionsBuilder<MinoriDb>().UseNpgsql("Host=localhost;Database=synthetic;Username=synthetic;Password=synthetic").Options))
{
    Check(db.Database.GetMigrations().Contains("20261219180000_CardStatuses"),"Card status migration discoverable");
    var sql=db.GetService<IMigrator>().GenerateScript("20261219170000_LinkedOverdrafts","20261219180000_CardStatuses");
    Check(sql.Contains("card_blocked")&&sql.Contains("card_delinquency")&&sql.Contains("ck_card_status_type"),"Card status migration generates relational SQL");
}
var editable=new Commitment("editable","Compromiso ficticio","payable","CLP","balance",[new("editable-due","2027-01-05",20000,0)]);
Reject(()=>Apply(new(0,"create-commitment"){Commitment=editable with{CardProductId="foreign-card"}}),"Missing or foreign card rejected");
Reject(()=>Apply(new(0,"create-commitment"){Commitment=editable with{CardProductId=cash.Id}}),"Liquid product cannot be associated as a credit card");
d=Apply(new(0,"create-commitment"){Commitment=editable with{CardProductId=card.Id}});
Check(d.Commitments.Single(c=>c.Id=="editable").CardProductId==card.Id,"Commitment can reference own credit card");
var editingMovement=new Transaction("editing-payment",currentCash.Id,"Abono","Abono ficticio",new("CLP",-1000),"2026-12-19","expense","manual"){CommitmentLink=new("editable",1000)};
d=Apply(new(0,"create-movement"){Transactions=[editingMovement]});
var beforeEdit=d.Products.Single(p=>p.Id==currentCash.Id).AvailableBalance!.Minor;
d=Apply(new(0,"update-commitment"){Commitment=editable with{Name="Compromiso editado",DueItems=[new("editable-due","2027-02-05",25000,0)]}});
Check(d.Commitments.Single(c=>c.Id=="editable").DueItems[0].PaidMinor==1000&&d.Commitments.Single(c=>c.Id=="editable").DueItems[0].Date=="2027-02-05"&&d.Products.Single(p=>p.Id==currentCash.Id).AvailableBalance!.Minor==beforeEdit,"Commitment edit recomputes abonos without altering accounts");
Check(d.Commitments.Single(c=>c.Id=="editable").CardProductId==null,"Optional card can be removed");
Reject(()=>Apply(new(0,"edit-movement"){MovementId=editingMovement.Id,Edit=new("Abono",UpdateCommitmentLink:true,CommitmentLink:new("editable",1001))}),"Atomic edit rejects excess link");
d=Apply(new(0,"edit-movement"){MovementId=editingMovement.Id,Edit=new("Abono",UpdateCommitmentLink:true)});
Check(d.Commitments.Single(c=>c.Id=="editable").DueItems[0].PaidMinor==0&&d.Products.Single(p=>p.Id==currentCash.Id).AvailableBalance!.Minor==beforeEdit,"Movement edit unlinks and preserves balance");
d=Apply(new(0,"edit-movement"){MovementId=editingMovement.Id,Edit=new("Abono",UpdateCommitmentLink:true,CommitmentLink:new("editable",800))});
Check(d.Commitments.Single(c=>c.Id=="editable").DueItems[0].PaidMinor==800&&d.Products.Single(p=>p.Id==currentCash.Id).AvailableBalance!.Minor==beforeEdit,"Movement edit links and recomputes obligation atomically");
Reject(()=>Apply(new(0,"update-commitment"){Commitment=editable with{Direction="receivable"}}),"Cannot change direction with linked payment");
Reject(()=>Apply(new(0,"update-commitment"){Commitment=editable with{Id="unknown"}}),"Cannot update unknown commitment");
d=Apply(new(0,"delete-commitment"){CommitmentId="editable"});
Check(!d.Commitments.Any(c=>c.Id=="editable")&&d.Transactions.Single(t=>t.Id==editingMovement.Id).CommitmentLink==null&&d.Products.Single(p=>p.Id==currentCash.Id).AvailableBalance!.Minor==beforeEdit,"Delete unlinks and preserves financial movement");
Reject(()=>Apply(new(0,"delete-commitment"){CommitmentId="unknown"}),"Cannot delete unknown commitment");
var stopped=d.Commitments.Single(c=>c.Id=="subscription");
d=Apply(new(0,"update-commitment"){Commitment=stopped with{Name="Suscripción editada",CardProductId=card.Id,DueItems=stopped.DueItems.Select(i=>i with{PaidMinor=0}).ToArray()}});
Check(d.Commitments.Single(c=>c.Id=="subscription").DueItems.SequenceEqual(stopped.DueItems)&&d.Commitments.Single(c=>c.Id=="subscription").CardProductId==card.Id,"Edit stopped subscription preserves generated obligations and sets card");
Reject(()=>Apply(new(0,"update-commitment"){Commitment=stopped with{Schedule=stopped.Schedule! with{End=new("indefinite")}}}),"Cannot rewrite stopped subscription");
using(var db=new MinoriDb(new DbContextOptionsBuilder<MinoriDb>().UseNpgsql("Host=localhost;Database=synthetic;Username=synthetic;Password=synthetic").Options))
{
    Check(db.Database.GetMigrations().Contains("20261219190000_CommitmentCards"),"Commitment card migration discoverable");
    var sql=db.GetService<IMigrator>().GenerateScript("20261219180000_CardStatuses","20261219190000_CommitmentCards");
    Check(sql.Contains("card_product_id")&&sql.Contains("FOREIGN KEY (account_id,card_product_id)")&&sql.Contains("cardProductId"),"Commitment cards SQL with owner-scoped reference and read/write");
    Check(db.Database.GetMigrations().Contains("20261223130000_OkanameLedger"),"Okaname ledger migration discoverable");
    var ledger=db.GetService<IMigrator>().GenerateScript("20261223120000_OkanameSnapshots","20261223130000_OkanameLedger");
    Check(ledger.Contains("ux_financial_products_okaname")&&ledger.Contains("ux_transactions_okaname")
        &&ledger.Contains("okanameKey")&&ledger.Contains("billingStatus"),"Okaname ledger SQL pairs owner-scoped keys with read/write");
}
var okanameOptions = new OkanameOptions { OwnerId = owner, Environment = "live", PublicKey = "pk_live_fixture", SecretKey = "sk_live_fixture", Institution = "CL_FIXTURE" };
Check(okanameOptions.IsConfigured && !new OkanameOptions { OwnerId = owner, Environment = "live", PublicKey = "pk_live_fixture", SecretKey = "sk_test_fixture" }.IsConfigured,
    "Okaname keys must match the configured environment");
var handler = new SyntheticOkanameHandler();
using var okanameHttp = new HttpClient(handler) { BaseAddress = new("https://api.okaname.ai/") };
var okaname = new OkanameClient(okanameHttp, Options.Create(okanameOptions));
var now = DateTimeOffset.Parse("2026-12-22T01:00:00Z", System.Globalization.CultureInfo.InvariantCulture);
var batch = await okaname.Read(now, CancellationToken.None);
Check(batch.Products.Single().Balances.Single().AvailableMinor == 5523 && batch.Movements.Length == 200 && batch.Omitted == 1
    && batch.Movements[0].Amount == new Money("USD", -1633), "Okaname reads products and all pages with exact amounts");
Check(handler.Requests.Select(uri => uri.AbsolutePath).SequenceEqual(["/api/me/products", "/api/me/transactions", "/api/me/transactions"]),
    "An import only reads Persona products and movements");
var bankFixture = FinanceRules.Initial(owner);
var bankImport = FinanceRules.ImportOkaname(bankFixture, owner, "live", batch);
var bankCard = bankImport.Data.Products.Single(p => p.OkanameKey == "okaname-live-card-synthetic");
Check(bankImport.ChangedProducts == 1 && bankImport.Imported == 200 && bankCard.CreditBalances.Single().AvailableMinor == 5523
    && bankCard.LastBillingDate is null && bankCard.ArtworkUrl is null, "The provider contributes product balances without artwork or statements");
Check(bankImport.Data.Transactions.Any(t => t.Kind == "income" && t.Amount.Minor > 0)
    && bankImport.Data.Transactions.Count(t => t.Kind == "expense") == 199
    && bankImport.Data.Transactions.All(t => t.CategoryId is null && t.Source == "okaname"),
    "New bank movements are confirmed by sign without assigning categories");
var repeated = FinanceRules.ImportOkaname(bankImport.Data, owner, "live", batch);
Check(repeated.Imported == 0 && repeated.AlreadyImported == 200 && repeated.ChangedProducts == 0, "Replaying a complete import is idempotent");
var deposit = new OkanameProduct("fixture-deposit", "depositary", "Depósito ficticio", "Banco ficticio", "1111", now,
    [new("CLP", -700, null, null, false)], "fixture-connection");
var line = new OkanameProduct("fixture-line", "credit-line", "Línea ficticia", "Banco ficticio", null, now,
    [new("CLP", 10000, 15000, null, false)], "fixture-connection");
var withOverdraft = FinanceRules.ImportOkaname(bankFixture, owner, "live", new([deposit, line], [], 0));
Check(withOverdraft.Data.Products.Single(p => p.OkanameKey == "okaname-live-fixture-deposit").AvailableBalance == new Money("CLP", -700)
    && withOverdraft.Data.Products.Single(p => p.OkanameKey == "okaname-live-fixture-line").LinkedDepositAccountId == "okaname-live-fixture-deposit",
    "Bank products retain an observed overdraft and a unique line can be paired");
var cardRef = batch.Products.Single();
var movement = batch.Movements[0];
var manual = new Product("manual-fixture-card", "Tarjeta manual", "CL", "credit-card", "manual", true, [new("USD", 10000, 0, 10000)])
    { InstitutionName = cardRef.Institution, Last4 = cardRef.Last4, BillingDay = 5 };
var manualExpense = new Transaction("manual-fixture-expense", manual.Id, movement.Description, movement.Description,
    movement.Amount, movement.Date.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture), "expense", "manual") { Note = "Nota ficticia" };
var existing = bankFixture with { Products = [..bankFixture.Products, manual], Transactions = [manualExpense] };
var oneMovement = batch with { Movements = [movement] };
var matched = FinanceRules.ImportOkaname(existing, owner, "live", oneMovement);
Check(matched.Matched == 1 && matched.Imported == 0
    && matched.Data.Products.Single(p => p.Id == manual.Id) is { OkanameKey: "okaname-live-card-synthetic", BillingDay: 5 }
    && matched.Data.Transactions.Single() is { Id: "manual-fixture-expense", Note: "Nota ficticia", OkanameKey: "okaname-live-fixture-0" },
    "Unique matches retain the existing product and movement identity");
var conflictingDescription = FinanceRules.ImportOkaname(existing, owner, "live", oneMovement with
    { Movements = [movement with { Description = "Otra glosa ficticia" }] });
Check(conflictingDescription.AmbiguousMovements == 1 && conflictingDescription.Imported == 0, "An uncertain duplicate is counted without writing a copy");
var conflictingProduct = FinanceRules.ImportOkaname(existing with
    { Products = [..existing.Products, manual with { Id = "manual-other-fixture-card" }] }, owner, "live", oneMovement);
Check(conflictingProduct.AmbiguousProducts == 1 && conflictingProduct.UnmatchedProducts == 1 && conflictingProduct.Imported == 0,
    "An ambiguous product cannot receive bank movements");
Check(FinanceRules.ImportOkaname(bankFixture, owner, "test", oneMovement).Data.Transactions.Single().OkanameKey == "okaname-test-fixture-0",
    "The provider identity is scoped by environment");
handler.RepeatLast = true;
try { await okaname.Read(now, CancellationToken.None); throw new Exception("Repeated provider data was accepted"); }
catch (OkanameReadException) { count++; }

var ruleData = FinanceRules.Initial(owner);
var expenseCategories = ruleData.Categories.Where(c => c.ParentId is not null && c.Uses == "expense").Take(2).ToArray();
var firstRuleCategory = expenseCategories[0].Id;
var secondRuleCategory = expenseCategories[1].Id;
var sourceAccount = new Product("rule-source", "Cuenta de origen ficticia", "CL", "depositary", "manual", true, []) { AvailableBalance = new("CLP", 100000) };
var targetAccount = new Product("rule-target", "Cuenta de destino ficticia", "CL", "depositary", "manual", true, []) { AvailableBalance = new("CLP", 0) };
ruleData = ruleData with { Products = [..ruleData.Products, sourceAccount, targetAccount] };
var priorityRule = new MovementRule("rule-first", "Compras ficticias", true,
    [new("description", "contains", "cafeteria"), new("name", "equals", "COMPRA"), new("amount", "between", Amount: new("CLP", 2000), UpperMinor: 5000),
        new("product", "equals", sourceAccount.Id), new("source", "equals", "manual")],
    new(firstRuleCategory, "expense"));
var secondaryRule = new MovementRule("rule-secondary", "Compras generales", true, [new("name", "equals", "Compra")], new(secondRuleCategory));
FinancialData SaveRule(FinancialData data, MovementRule rule, bool history = false) => FinanceRules.Apply(data, owner, new(0, "save-movement-rule") { Rule = rule, ApplyToPast = history });
FinancialData RuleMovement(FinancialData data, Transaction entry) => FinanceRules.Apply(data, owner, new(0, "create-movement") { Transactions = [entry] });
var exactMovement = new Transaction("rule-exact", sourceAccount.Id, "Compra", "CAFETERÍA ficticia", new("CLP", -5000), "2026-12-10", "expense", "manual");
var twoRules = SaveRule(SaveRule(ruleData, priorityRule), secondaryRule);
Check(RuleMovement(twoRules, exactMovement).Transactions.Single().CategoryId == firstRuleCategory,
    "Rules combine separate normalized name, description, amount, product and source conditions in order");
Check(RuleMovement(twoRules, exactMovement with { Description = "Compra genérica" }).Transactions.Single().CategoryId == secondRuleCategory
    && RuleMovement(twoRules, exactMovement with { Amount = new("CLP", -5001) }).Transactions.Single().CategoryId == secondRuleCategory,
    "Description and amount conditions independently guard the match");
var reordered = FinanceRules.Apply(twoRules, owner, new(0, "move-movement-rule") { RuleId = secondaryRule.Id, RuleDirection = -1 });
Check(RuleMovement(reordered, exactMovement).Transactions.Single().CategoryId == secondRuleCategory, "Moving a rule changes precedence");
var paused = SaveRule(twoRules, priorityRule with { Enabled = false });
Check(RuleMovement(paused, exactMovement).Transactions.Single().CategoryId == secondRuleCategory, "Paused rules are ignored");
Check(RuleMovement(twoRules, exactMovement with { CategoryId = secondRuleCategory }).Transactions.Single().CategoryId == secondRuleCategory,
    "An explicit category takes precedence over an automatic assignment");
var oldPurchase = RuleMovement(ruleData, exactMovement);
Check(SaveRule(oldPurchase, priorityRule).Transactions.Single().CategoryId is null
    && SaveRule(oldPurchase, priorityRule, history: true).Transactions.Single().CategoryId == firstRuleCategory,
    "A rule applies to historical movements only when requested");
var wipedCategory = FinanceRules.Apply(RuleMovement(twoRules, exactMovement), owner, new(0, "edit-movement")
    { MovementId = exactMovement.Id, Edit = new(exactMovement.Name) });
Check(SaveRule(wipedCategory, priorityRule, history: true).Transactions.Single() is { CategoryId: null, RulesLocked: true },
    "Clearing a category manually remains effective through historical application");
Reject(() => SaveRule(ruleData, priorityRule with { Action = new("category-from-another-owner") }), "Rules must reference subcategories of their owner");
Reject(() => SaveRule(ruleData, priorityRule with { Action = new(Kind: "transfer", CounterpartProductId: "account-from-another-owner") }),
    "Rules must reference counterpart products of their owner");
var bankRule = new MovementRule("rule-bank", "Compras en dólares", true,
    [new("source", "equals", "okaname"), new("amount", "equals", Amount: new("USD", 1633))], new(firstRuleCategory));
var automatedBank = FinanceRules.ImportOkaname(SaveRule(bankFixture, bankRule), owner, "live", oneMovement);
Check(automatedBank.Data.Transactions.Single().CategoryId == firstRuleCategory && automatedBank.Data.Transactions.Single().Amount == movement.Amount,
    "Okaname imports apply rules using the original currency and amount");
var kaneRule = bankRule with { Id = "rule-kane", Conditions = [new("source", "equals", "kane")] };
var kanePurchase = exactMovement with { Id = "kane-rule-fixture", Source = "kane" };
Check(FinanceRules.Apply(SaveRule(ruleData, kaneRule), owner, new(0, "import-kane-expenses") { Transactions = [kanePurchase] })
    .Transactions.Single().CategoryId == firstRuleCategory, "Kane imports apply movement rules");

var transferRule = new MovementRule("rule-transfer", "Traspasos ficticios", true,
    [new("description", "equals", "Traspaso ficticio"), new("product", "equals", sourceAccount.Id)],
    new(Kind: "transfer", CounterpartProductId: targetAccount.Id));
var outward = exactMovement with { Id = "rule-out", Description = "Traspaso ficticio" };
var inward = new Transaction("rule-in", targetAccount.Id, "Abono", "Abono ficticio", new("CLP", 5000), outward.Date, "income", "manual");
var awaiting = RuleMovement(SaveRule(ruleData, transferRule), outward);
Check(awaiting.Transactions.Single().Kind == "expense", "Rules do not create a transfer without a real counterpart");
var paired = RuleMovement(awaiting, inward);
Check(paired.Transactions.Count(t => t.Kind == "transfer") == 2 && paired.Transactions.Single(t => t.Id == outward.Id).CounterpartId == inward.Id
    && paired.Products.Single(p => p.Id == sourceAccount.Id).AvailableBalance!.Minor == 95000
    && paired.Products.Single(p => p.Id == targetAccount.Id).AvailableBalance!.Minor == 5000,
    "A later opposite record pairs a transfer without moving money twice");
var rawPair = RuleMovement(RuleMovement(ruleData, outward), inward);
Check(SaveRule(rawPair, transferRule, history: true).Transactions.All(t => t.Kind == "transfer"), "Historical application can pair both recorded sides");
var ambiguousPair = RuleMovement(rawPair, inward with { Id = "rule-in-duplicate" });
Check(SaveRule(ambiguousPair, transferRule, history: true).Transactions.All(t => t.Kind != "transfer"), "A rule does not choose among ambiguous opposites");
Check(FinanceRules.Apply(paired, owner, new(0, "delete-movement-rule") { RuleId = transferRule.Id }).Transactions.All(t => t.Kind == "transfer"),
    "Deleting a rule leaves movements already classified by it");

if (Environment.GetEnvironmentVariable("MINORI_OKANAME_TEST_DATABASE") is { Length: > 0 } testDatabase)
{
    var fixtureOwner = Guid.NewGuid();
    await using var db = new MinoriDb(new DbContextOptionsBuilder<MinoriDb>().UseNpgsql(testDatabase).Options);
    var migrator = db.GetService<IMigrator>();
    await migrator.MigrateAsync("20261223140000_OkanameConnector");
    var fixture = new Account { Id = fixtureOwner, Email = $"{fixtureOwner:N}@example.invalid", Alias = "Caso Okaname", PasswordHash = "synthetic" };
    db.Accounts.Add(fixture);
    await db.SaveChangesAsync();
    var fixtureImport = FinanceRules.ImportOkaname(FinanceRules.Initial(fixtureOwner), fixtureOwner, "live",
        batch with { Movements = batch.Movements.Take(2).ToArray() });
    var legacy = fixtureImport.Data with { Transactions = fixtureImport.Data.Transactions.Select(t => t with { Kind = "unclassified" }).ToArray() };
    var json = JsonSerializer.Serialize(legacy, FinanceRules.Json);
    await using (var transaction = await db.Database.BeginTransactionAsync())
    {
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO financial_profiles ("AccountId", "Revision") VALUES ({fixtureOwner}, 0);
            SELECT minori_write_finance({fixtureOwner}, CAST({json} AS jsonb));
            """);
        await transaction.CommitAsync();
    }
    await db.Database.MigrateAsync();
    var kinds = await db.Database.SqlQuery<string>($"SELECT kind AS \"Value\" FROM transactions WHERE account_id={fixtureOwner} ORDER BY id").ToArrayAsync();
    var revision = await db.Database.SqlQuery<long>($"SELECT \"Revision\" AS \"Value\" FROM financial_profiles WHERE \"AccountId\"={fixtureOwner}").SingleAsync();
    Check(kinds.SequenceEqual(["expense", "income"]) && revision == 1, "PostgreSQL confirms prior Okaname movements and invalidates the old revision");
    var confirmed = fixtureImport.Data with
    {
        MovementRules = [transferRule with { Action = new(Kind: "expense"), Conditions = [new("source", "equals", "okaname")] }, bankRule],
        Transactions = fixtureImport.Data.Transactions.Select(t => t with { RulesLocked = true }).ToArray()
    };
    var updatedJson = JsonSerializer.Serialize(confirmed, FinanceRules.Json);
    await using (var transaction = await db.Database.BeginTransactionAsync())
    {
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT minori_write_finance({fixtureOwner}, CAST({updatedJson} AS jsonb));");
        await transaction.CommitAsync();
    }
    var reloadedJson = await db.Database.SqlQuery<string>($"SELECT minori_read_finance({fixtureOwner})::text AS \"Value\"").SingleAsync();
    var reloadedRules = JsonSerializer.Deserialize<FinancialData>(reloadedJson, FinanceRules.Json)!;
    Check(reloadedRules.MovementRules.Select(r => r.Id).SequenceEqual([transferRule.Id, bankRule.Id])
        && reloadedRules.Transactions.All(t => t.RulesLocked == true), "PostgreSQL preserves rule priority and manual overrides");
    var otherRules = await db.Database.SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM movement_rules WHERE account_id={Guid.NewGuid()}").SingleAsync();
    Check(otherRules == 0, "Stored movement rules are isolated by owner");
    db.Accounts.Remove(fixture);
    await db.SaveChangesAsync();
    var ownRules = await db.Database.SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM movement_rules WHERE account_id={fixtureOwner}").SingleAsync();
    Check(ownRules == 0, "Account deletion also removes movement rules");
}
Console.WriteLine($"{count} financial domain assertions passed.");

sealed class SyntheticOkanameHandler : HttpMessageHandler
{
    public List<Uri> Requests { get; } = [];
    public bool RepeatLast { get; set; }

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var uri = request.RequestUri!;
        Requests.Add(uri);
        if (request.Method != HttpMethod.Get || request.Headers.Authorization?.Parameter != "pk_live_fixture"
            || !request.Headers.TryGetValues("X-Secret-Key", out var secret) || secret.Single() != "sk_live_fixture"
            || request.Headers.Contains("X-Link-Token") || !uri.Query.Contains("institution=CL_FIXTURE"))
            throw new Exception("The import must use read-only Persona authorization and explicitly scoped queries");
        object data;
        switch (uri.AbsolutePath)
        {
            case "/api/me/products":
                data = new { rows = new[] { new { id = "card-synthetic", type = "credit_card", name = "Tarjeta ficticia", last4 = "0123",
                    institution = new { name = "Banco ficticio" }, updatedAt = "2026-12-21T01:00:00Z",
                    balances = new[] { new { currency = "USD", available = 55.23m, limit = 100m } } } }, total = 1 };
                break;
            case "/api/me/transactions":
                const string date = "2026-12-21";
                if (!uri.Query.Contains($"to={date}") || !uri.Query.Contains("limit=200"))
                    throw new Exception("The movement query lost its date or page size");
                var offset = uri.Query.Contains("offset=200") ? 200 : 0;
                data = new { total = 201, rows = Enumerable.Range(offset, offset == 0 ? 200 : 1).Select(i => new
                    { id = $"fixture-{(i == 200 && RepeatLast ? 199 : i)}", productId = "card-synthetic", date,
                      description = "Movimiento ficticio", amount = i == 1 ? 40.12m : -16.33m, currency = i < 200 ? "USD" : "XYZ" }).ToArray() };
                break;
            default: throw new Exception("Unexpected Okaname endpoint");
        }
        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(JsonSerializer.Serialize(new { success = true, data }), System.Text.Encoding.UTF8, "application/json")
        });
    }
}
