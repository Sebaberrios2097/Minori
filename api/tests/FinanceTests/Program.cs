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
var okanameOptions = new OkanameOptions { OwnerId = owner, Environment = "live", PublicKey = "pk_live_fixture", SecretKey = "sk_live_fixture",
    Institution = "CL_FIXTURE", LinkTokens = ["link_token_fixture"], ImageOrigins = ["https://assets.example.invalid"] };
Check(okanameOptions.IsConfigured && !new OkanameOptions { OwnerId = owner, Environment = "live", PublicKey = "pk_live_fixture", SecretKey = "sk_test_fixture" }.IsConfigured
    && !new OkanameOptions { OwnerId = owner, PublicKey = "pk_live_fixture", SecretKey = "sk_live_fixture" }.IsConfigured,
    "Okaname keys must match the configured environment, and live keys never run under the default sandbox");
using var connectorHttp = new HttpClient(new SyntheticConnectorHandler()) { BaseAddress = new("https://api.okaname.ai/") };
var connector = new OkanameClient(connectorHttp, Options.Create(okanameOptions));
var connectorIntent = await connector.CreateLinkIntent(CancellationToken.None);
Check(connectorIntent.Id == SyntheticConnectorHandler.IntentId && connectorIntent.ConnectorToken == "connector_token_fixture",
    "The server creates a live connector intent and receives the short-lived SDK token");
try { await connector.ExchangeLinkIntent(connectorIntent.Id, CancellationToken.None); throw new Exception("Incomplete initial sync was accepted"); }
catch (OkanameLinkPendingException) { count++; }
var connectorLink = await connector.ExchangeLinkIntent(connectorIntent.Id, CancellationToken.None);
Check(connectorLink.LinkIntentId == connectorIntent.Id && connectorLink.Token == "link_token_fixture",
    "A server-created intent can be exchanged after initial sync without a browser exchange token");
var handler = new SyntheticOkanameHandler();
using var okanameHttp = new HttpClient(handler) { BaseAddress = new("https://api.okaname.ai/") };
var okaname = new OkanameClient(okanameHttp, Options.Create(okanameOptions));
var okanameNow = DateTimeOffset.Parse("2026-12-22T01:00:00Z", System.Globalization.CultureInfo.InvariantCulture);
var bankSnapshot = await okaname.Read(okanameNow, CancellationToken.None);
Check(bankSnapshot.To == new DateOnly(2026, 12, 21) && bankSnapshot.Movements.Length == 200 && bankSnapshot.OmittedMovements == 1,
    "Okaname reads all pages for the configured institution in Chilean dates");
Check(bankSnapshot.Products.Single().ArtworkUrl == "https://assets.example.invalid/card.png"
    && bankSnapshot.Products.Single().LogoUrl is null && bankSnapshot.Movements[0].Amount == new Money("USD", -1633),
    "Okaname artwork follows its origin allowlist and Persona decimal amounts convert exactly");
Check(handler.Requests.All(uri => uri.AbsolutePath is "/api/me/products" or "/api/me/transactions" or "/api/products"
        or "/api/products/card-synthetic/credit-card-bills" or "/api/products/card-synthetic/transactions")
    && handler.Requests.Count(uri => uri.Query.Contains("offset=")) == 2, "Okaname uses read-only endpoints and explicit pagination");
Check(bankSnapshot.HasBillingAccess && bankSnapshot.Bills is [
        { ProductId: "card-synthetic", Currency: "USD", BilledMinor: 184057, MinimumPaymentMinor: 12010 } current,
        { BilledMinor: 90000, MinimumPaymentMinor: null } previous]
    && current.BillingDate == new DateOnly(2026, 12, 5) && current.DueDate == new DateOnly(2026, 12, 20)
    && previous.BillingDate == new DateOnly(2026, 11, 5) && previous.DueDate is null,
    "Okaname billing converts decimals, falls back to the closing date and discards impossible dues and currencies");
Check(bankSnapshot.Movements.Single(m => m.Id == "fixture-0").IsTransfer == true
    && bankSnapshot.Movements.Single(m => m.Id == "fixture-1").IsTransfer == false
    && bankSnapshot.Movements.Single(m => m.Id == "fixture-2").IsTransfer is null,
    "Okaname enrichment marks only the transfers it knows, leaving the rest to be classified in Minori");
var observedAt = DateTimeOffset.Parse("2026-12-21T01:00:00Z", System.Globalization.CultureInfo.InvariantCulture);
OkanameProduct Feed(string id, string type, string name, string? last4, OkanameBalance[] balances, string? connection = null) =>
    new(id, type, name, "Banco ficticio", last4, observedAt, "active", balances,
        type == "credit-card" ? "https://assets.example.invalid/card.png" : null, null, connection);
OkanameSnapshot Snapshot(OkanameProduct[] sources, OkanameMovement[] moves, OkanameBill[]? bills = null) =>
    new(observedAt, new DateOnly(2026, 11, 22), new DateOnly(2026, 12, 21), sources, moves, 0, false, bills, bills != null);
var feedCard = Feed("card-okaname", "credit-card", "Tarjeta Okaname", "4321", [new("CLP", 400000, 1000000, null, false)]);
var feedDeposit = Feed("deposit-okaname", "depositary", "Cuenta Okaname", "1111", [new("CLP", -50000, null, null, false)], "conn-1");
var feedLine = Feed("line-okaname", "credit-line", "Línea Okaname", null, [new("CLP", 200000, 300000, null, false)], "conn-1");
var feedExpense = new OkanameMovement("move-expense", "card-okaname", new DateOnly(2026, 12, 18), "Compra ficticia", new("CLP", -15000), "unbilled", false);
var feedTransfer = new OkanameMovement("move-transfer", "deposit-okaname", new DateOnly(2026, 12, 18), "Traspaso ficticio", new("CLP", -25000), null, true);
var feedBill = new OkanameBill("card-okaname", "CLP", new DateOnly(2026, 12, 5), new DateOnly(2026, 12, 20), 600000, 60000);
var wholeFeed = Snapshot([feedCard, feedDeposit, feedLine], [feedExpense, feedTransfer], [feedBill]);
var brought = FinanceRules.ReconcileOkaname(d, owner, "live", wholeFeed);
Check(brought.Data != null && (brought.NewProducts, brought.LinkedProducts, brought.NewMovements, brought.LinkedMovements, brought.Statements) == (3, 0, 2, 0, 1),
    "Bringing Okaname data registers its products, movements and statements in Minori without extra questions");
var broughtCard = brought.Data!.Products.Single(p => p.OkanameKey == "okaname-live-card-okaname");
Check(broughtCard is { Type: "credit-card", Source: "okaname", InstitutionName: "Banco ficticio", Last4: "4321",
        LastBillingDate: "2026-12-05", PaymentDueDate: "2026-12-20", ArtworkUrl: "https://assets.example.invalid/card.png" }
    && broughtCard.CreditBalances.Single() is { Currency: "CLP", LimitMinor: 1000000, UsedMinor: 600000, AvailableMinor: 400000 }
    && broughtCard.StatementAmounts!.Single() is { Currency: "CLP", BilledMinor: 600000, MinimumPaymentMinor: 60000 }
    && broughtCard.StatementHistory is null, "The imported card keeps its observed quota and its billing in Minori's own fields");
Check(brought.Data.Products.Single(p => p.OkanameKey == "okaname-live-deposit-okaname").AvailableBalance == new Money("CLP", -50000)
    && brought.Data.Products.Single(p => p.OkanameKey == "okaname-live-line-okaname").LinkedDepositAccountId == "okaname-live-deposit-okaname",
    "An observed deposit keeps its negative balance and the only line of its connection is linked to it");
Check(brought.Data.Transactions.Single(t => t.OkanameKey == "okaname-live-move-expense") is { Kind: "expense", Source: "okaname", BillingStatus: "unbilled" }
    && brought.Data.Transactions.Single(t => t.OkanameKey == "okaname-live-move-transfer").Kind == "unclassified",
    "Okaname movements arrive classified when the provider knows the kind and pending otherwise");
var replayed = FinanceRules.ReconcileOkaname(brought.Data, owner, "live", wholeFeed);
Check(replayed.Data != null && replayed.Data.Products.Length == brought.Data.Products.Length
    && replayed.Data.Transactions.Length == brought.Data.Transactions.Length
    && (replayed.NewProducts, replayed.NewMovements) == (0, 0), "Bringing the same data again updates in place and never duplicates");
var classified = FinanceRules.Apply(brought.Data, owner,
    new(0, "edit-movement") { MovementId = "okaname-live-move-transfer", Edit = new("Traspaso ficticio", ClassifyAs: "expense") });
Check(classified.Transactions.Single(t => t.Id == "okaname-live-move-transfer").Kind == "expense", "A pending bank movement is classified from Minori");
Reject(() => FinanceRules.Apply(brought.Data, owner, new(0, "edit-movement") { MovementId = "okaname-live-move-transfer", Edit = new("Traspaso ficticio", ClassifyAs: "income") }),
    "Classification cannot contradict the observed sign");
Reject(() => FinanceRules.Apply(brought.Data, owner, new(0, "edit-movement") { MovementId = "okaname-live-move-expense", Edit = new("Compra ficticia", ClassifyAs: "expense") }),
    "An already classified movement is not reclassified");
var manualCard = new Product("manual-card", "Tarjeta manual", "CL", "credit-card", "manual", true, [new("CLP", 900000, 0, 900000)])
    { InstitutionName = "Banco ficticio", Last4 = "4321", BillingDay = 5, PaymentDay = 20 };
var manualExpense = new Transaction("manual-expense", manualCard.Id, "Compra ficticia", "Compra ficticia", new("CLP", -15000), "2026-12-18", "expense", "manual");
var bare = d with { Commitments = [] };
var withManual = bare with { Products = [cash, manualCard], Transactions = [manualExpense] };
var manualDesign = new Appearance("#463078");
Check(FinanceRules.Apply(withManual, owner, new(0, "save-product") { Product = manualCard with { Appearance = manualDesign } })
        .Products.Single(p => p.Id == manualCard.Id).Appearance == manualDesign,
    "A manually created card can be customized");
Reject(() => FinanceRules.Apply(brought.Data, owner, new(0, "save-product")
    { Product = broughtCard with { Source = "manual", OkanameKey = null, ObservedAt = null, ArtworkUrl = null, Appearance = manualDesign } }),
    "An imported card cannot be customized by submitting it as manual");
var withoutArt = FinanceRules.ReconcileOkaname(bare, owner, "live", Snapshot([feedCard with { ArtworkUrl = null }], [])).Data!;
var artworkOnly = FinanceRules.ReconcileOkaname(withoutArt, owner, "live", Snapshot([feedCard with { ObservedAt = observedAt.AddDays(-1), Balances = [] }], [])).Data!;
Check(artworkOnly.Products.Single(p => p.Id == broughtCard.Id) is { ArtworkUrl: "https://assets.example.invalid/card.png" } recovered
    && recovered.ObservedAt == observedAt && recovered.CreditBalances.Single().AvailableMinor == 400000,
    "The linked artwork can fill a missing image without replacing a newer balance observation");
var adopted = FinanceRules.ReconcileOkaname(withManual, owner, "live", Snapshot([feedCard], [feedExpense]));
Check(adopted.Data != null && (adopted.LinkedProducts, adopted.NewProducts, adopted.LinkedMovements, adopted.NewMovements) == (1, 0, 1, 0)
    && adopted.Data!.Products.Single(p => p.Id == manualCard.Id) is { Source: "okaname", OkanameKey: "okaname-live-card-okaname", Name: "Tarjeta manual", BillingDay: 5 } reused
    && reused.CreditBalances.Single().UsedMinor == 600000
    && adopted.Data.Transactions.Single() is { Id: "manual-expense", Source: "manual", OkanameKey: "okaname-live-move-expense", BillingStatus: "unbilled" },
    "The card and the expense already recorded in Minori are reconciled, keeping their identity and gaining the observed data");
var twins = bare with { Products = [cash, manualCard with { Last4 = null }, manualCard with { Id = "manual-card-2", Name = "Otra tarjeta manual", Last4 = null }] };
var asked = FinanceRules.ReconcileOkaname(twins, owner, "live", Snapshot([feedCard], []));
Check(asked.Data is null && asked.Movements.Length == 0 && asked.Products.Single() is { Id: "card-okaname" } question && question.Options.Length == 2
    && question.Label.Contains("4321"), "Two plausible cards become a question instead of a silent link");
Check(FinanceRules.ReconcileOkaname(twins, owner, "live", Snapshot([feedCard], []), new Dictionary<string,string> { ["card-okaname"] = "manual-card-2" })
        .Data?.Products.Single(p => p.OkanameKey == "okaname-live-card-okaname").Id == "manual-card-2"
    && FinanceRules.ReconcileOkaname(twins, owner, "live", Snapshot([feedCard], []), new Dictionary<string,string> { ["card-okaname"] = "new" })
        .Data?.Products.Length == 4, "The answer decides between reusing the chosen card and registering a new one");
var renamed = manualExpense with { Id = "manual-renamed", Name = "Otro nombre", Description = "Otro nombre" };
var movementAsk = FinanceRules.ReconcileOkaname(bare with { Products = [cash, manualCard], Transactions = [renamed] }, owner, "live", Snapshot([feedCard], [feedExpense]));
Check(movementAsk.Data is null && movementAsk.Movements.Single() is { Id: "move-expense" } pending && pending.Options.Single().Id == "manual-renamed",
    "A same amount, date and product movement with another name is confirmed before being merged");
var kept = FinanceRules.ReconcileOkaname(bare with { Products = [cash, manualCard], Transactions = [renamed] }, owner, "live",
    Snapshot([feedCard], [feedExpense]), null, new Dictionary<string,string> { ["move-expense"] = "new" });
Check(kept.Data?.Transactions.Length == 2 && kept.NewMovements == 1 && kept.Data.Transactions.Any(t => t.Id == "manual-renamed" && t.OkanameKey == null),
    "Answering that it is a different movement keeps both records");
Reject(() => FinanceRules.ReconcileOkaname(withManual, owner, "live", Snapshot([feedCard, feedCard with { Id = "card-twin" }], [])).Data!,
    "Two Okaname products cannot claim the same Minori product");
Reject(() => FinanceRules.ReconcileOkaname(d, owner, "sandbox", wholeFeed).Data!, "Only the configured Okaname environments reconcile");
Check(FinanceRules.ReconcileOkaname(d, owner, "test", Snapshot([feedCard], [])).Data!.Products
        .Any(p => p.OkanameKey == "okaname-test-card-okaname"), "A sandbox trial is namespaced apart and never claims the live products");
handler.RepeatLast = true;
try { await okaname.Read(okanameNow, CancellationToken.None); throw new Exception("Repeated provider data was accepted"); }
catch (OkanameReadException) { count++; }
if (Environment.GetEnvironmentVariable("MINORI_OKANAME_TEST_DATABASE") is { Length: > 0 } testDatabase)
{
    var testOwner = Guid.NewGuid();
    var today = TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, TimeZoneInfo.FindSystemTimeZoneById("America/Santiago"))
        .ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
    var storageKey = Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32));
    var pgOptions = Options.Create(new OkanameOptions { OwnerId = testOwner, Environment = "live", PublicKey = "pk_live_fixture", SecretKey = "sk_live_fixture",
        Institution = "CL_FIXTURE", LinkStorageKey = storageKey, ImageOrigins = ["https://assets.example.invalid"] });
    var pgHandler = new SyntheticOkanameHandler(today);
    var services = new ServiceCollection();
    services.AddDbContext<MinoriDb>(configuration => configuration.UseNpgsql(testDatabase));
    services.AddSingleton(pgOptions);
    services.AddTransient(_ => new OkanameClient(new HttpClient(pgHandler, disposeHandler:false) { BaseAddress = new("https://api.okaname.ai/") }, pgOptions));
    services.AddSingleton<OkanameSync>();
    services.AddScoped<OkanameLinkStore>();
    await using var provider = services.BuildServiceProvider();
    await using var scope = provider.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<MinoriDb>();
    await db.Database.MigrateAsync();
    var fixture = new Account { Id = testOwner, Email = $"{testOwner:N}@example.invalid", Alias = "Caso Okaname", PasswordHash = "synthetic" };
    db.Accounts.Add(fixture);
    await db.SaveChangesAsync();
    var sync = provider.GetRequiredService<OkanameSync>();
    var linkStore = scope.ServiceProvider.GetRequiredService<OkanameLinkStore>();
    try
    {
        await linkStore.Add(connectorIntent.Id, CancellationToken.None);
        Check((await linkStore.Find(connectorIntent.Id, CancellationToken.None))?.InstitutionCode is null
            && (await linkStore.ReadTokens(CancellationToken.None)).Length == 0, "A pending connector intent has no token");
        var otherStore = new OkanameLinkStore(db, Options.Create(new OkanameOptions
            { OwnerId = Guid.NewGuid(), Environment = "live", PublicKey = "pk_live_fixture", SecretKey = "sk_live_fixture", LinkStorageKey = storageKey }));
        Check(await otherStore.Find(connectorIntent.Id, CancellationToken.None) is null, "Connector intents are isolated by owner");
        Check(await linkStore.Complete(connectorIntent.Id, connectorLink.Id, connectorLink.InstitutionCode, connectorLink.Token, CancellationToken.None) == 1
            && await linkStore.Complete(connectorIntent.Id, connectorLink.Id, connectorLink.InstitutionCode, connectorLink.Token, CancellationToken.None) == 0,
            "Completing the same connector intent twice saves only one link");
        var encrypted = await db.Database.SqlQuery<string>($"""
            SELECT encrypted_token AS "Value" FROM okaname_connector_links WHERE account_id={testOwner}
            """).SingleAsync();
        Check(!encrypted.Contains(connectorLink.Token, StringComparison.Ordinal)
            && (await linkStore.ReadTokens(CancellationToken.None)).SequenceEqual([connectorLink.Token])
            && (await otherStore.ReadTokens(CancellationToken.None)).Length == 0, "Saved tokens are encrypted and only the owning service scope can read them");
        var first = await sync.Refresh(CancellationToken.None);
        var stored = await sync.ReadSaved(CancellationToken.None);
        Check(first != null && stored?.Movements.Length == 200 && first.UpdatedAt == stored.UpdatedAt
            && stored.Products.Single().ArtworkUrl == "https://assets.example.invalid/card.png",
            "A stored connector token enriches and persists the Persona snapshot without environment link tokens");
        pgHandler.RepeatLast = true;
        try { await sync.Refresh(CancellationToken.None); throw new Exception("Incomplete Okaname result was persisted"); }
        catch (OkanameReadException) { count++; }
        Check((await sync.ReadSaved(CancellationToken.None))?.UpdatedAt == stored!.UpdatedAt,
            "Failed Okaname read leaves the old PostgreSQL snapshot in place");
    }
    finally
    {
        db.Accounts.Remove(fixture);
        await db.SaveChangesAsync();
    }
    Check(await sync.ReadSaved(CancellationToken.None) is null && (await linkStore.List(CancellationToken.None)).Length == 0,
        "The Okaname snapshot and encrypted links are removed with the owner");
}
Console.WriteLine($"{count} financial domain assertions passed.");

sealed class SyntheticConnectorHandler : HttpMessageHandler
{
    public static readonly Guid IntentId = Guid.Parse("aaaaaaaa-0000-4000-8000-000000000001");
    static readonly Guid LinkId = Guid.Parse("aaaaaaaa-0000-4000-8000-000000000002");
    bool initialSyncComplete;

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (request.Method != HttpMethod.Post || request.Headers.Authorization?.Parameter != "pk_live_fixture"
            || !request.Headers.TryGetValues("X-Secret-Key", out var secret) || secret.Single() != "sk_live_fixture")
            throw new Exception("Connector requests must use server-side live authorization");
        using var body = System.Text.Json.JsonDocument.Parse(await request.Content!.ReadAsStringAsync(cancellationToken));
        if (request.RequestUri!.AbsolutePath == "/api/link-intents")
        {
            if (body.RootElement.GetProperty("mode").GetString() != "connect" || body.RootElement.GetProperty("country").GetString() != "CL"
                || body.RootElement.GetProperty("tokenFormat").GetString() != "typed-v1") throw new Exception("Incorrect connector intent request");
            return Reply(HttpStatusCode.OK, new { success = true, data = new { id = IntentId, connectorToken = "connector_token_fixture", expiresAt = DateTimeOffset.UtcNow.AddMinutes(15) } });
        }
        if (request.RequestUri.AbsolutePath != "/api/link-tokens/exchange" || body.RootElement.GetProperty("linkIntentId").GetGuid() != IntentId
            || body.RootElement.TryGetProperty("exchangeToken", out _)) throw new Exception("Exchange used an unbound connector token");
        if (!initialSyncComplete)
        {
            initialSyncComplete = true;
            return Reply(HttpStatusCode.Conflict, new { code = "LINK_NOT_READY" });
        }
        return Reply(HttpStatusCode.OK, new { success = true, data = new { id = LinkId, linkIntentId = IntentId, token = "link_token_fixture", institutionCode = "CL_FIXTURE" } });
    }

    static HttpResponseMessage Reply(HttpStatusCode status, object body) => new(status) { Content = System.Net.Http.Json.JsonContent.Create(body) };
}

sealed class SyntheticOkanameHandler(string today = "2026-12-21") : HttpMessageHandler
{
    public List<Uri> Requests { get; } = [];
    public bool RepeatLast { get; set; }

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var uri = request.RequestUri!;
        Requests.Add(uri);
        if (request.Method != HttpMethod.Get || request.Headers.Authorization?.Parameter != "pk_live_fixture"
            || !request.Headers.TryGetValues("X-Secret-Key", out var secret) || secret.Single() != "sk_live_fixture")
            throw new Exception("Okaname request lost the read-only authorization contract");
        object data;
        switch (uri.AbsolutePath)
        {
            case "/api/me/products":
                if (!uri.Query.Contains("institution=CL_FIXTURE")) throw new Exception("Okaname product query lost its scope");
                data = new { rows = new[] { new { id = "card-synthetic", type = "credit_card", name = "Tarjeta ficticia", last4 = "0123",
                    institution = new { name = "Banco ficticio", iconUrl = "https://unapproved.example.invalid/logo.png" }, updatedAt = "2026-12-21T01:00:00Z",
                    connectionStatus = "active", balances = new[] { new { currency = "USD", available = 55.23m, limit = 100m } } } }, total = 1 };
                break;
            case "/api/products":
                if (!request.Headers.TryGetValues("X-Link-Token", out var link) || link.Single() != "link_token_fixture")
                    throw new Exception("Okaname art query lost its link token");
                data = new { @new = new[] { new { id = "card-synthetic", classification = new { skin = new { artUrl = "https://assets.example.invalid/card.png" } } } } };
                break;
            case "/api/me/transactions":
                if (!uri.Query.Contains("institution=CL_FIXTURE") || !uri.Query.Contains($"to={today}"))
                    throw new Exception("Okaname movement query lost the institution or date");
                var offset = uri.Query.Contains("offset=200") ? 200 : 0;
                data = new { total = 201, rows = Enumerable.Range(offset, offset == 0 ? 200 : 1).Select(i => new
                    { id = $"fixture-{(i == 200 && RepeatLast ? 199 : i)}", productId = "card-synthetic", date = today,
                      description = "Movimiento ficticio", amount = -16.33m, currency = i < 200 ? "USD" : "XYZ" }).ToArray() };
                break;
            case "/api/products/card-synthetic/credit-card-bills":
                if (!request.Headers.TryGetValues("X-Link-Token", out var billLink) || billLink.Single() != "link_token_fixture")
                    throw new Exception("Okaname billing query lost its link token");
                data = new { @new = new object[] {
                    new { currency = "USD", currentBillDate = "2026-12-05", dueDate = "2026-12-20", totalBilledAmount = 1840.57m, minimumPaymentAmount = 120.10m },
                    new { currency = "USD", closingBillingDate = "2026-11-05", dueDate = "2026-11-01", totalBilledAmount = 900m, minimumPaymentAmount = 1200m },
                    new { currency = "XYZ", currentBillDate = "2026-10-05", dueDate = "2026-10-20", totalBilledAmount = 500m, minimumPaymentAmount = 10m } } };
                break;
            case "/api/products/card-synthetic/transactions":
                if (!request.Headers.TryGetValues("X-Link-Token", out var moveLink) || moveLink.Single() != "link_token_fixture")
                    throw new Exception("Okaname enrichment query lost its link token");
                data = new { @new = new[] { new { id = "fixture-0", enrichment = new { isTransfer = true } },
                    new { id = "fixture-1", enrichment = new { isTransfer = false } } } };
                break;
            default: throw new Exception("Unexpected Okaname endpoint");
        }
        return Task.FromResult(new HttpResponseMessage(System.Net.HttpStatusCode.OK)
        {
            Content = new StringContent(JsonSerializer.Serialize(new { success = true, data }), System.Text.Encoding.UTF8, "application/json")
        });
    }
}
