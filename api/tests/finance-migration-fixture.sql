-- Disposable PostgreSQL only. Run after ProductionLegalAcceptance, before NormalizeFinance.
INSERT INTO accounts ("Id", "Email", "Alias", "PasswordHash", "CreatedAt", "AdultVersion", "TermsVersion", "PrivacyVersion", "AnalyticsActive") VALUES
('00000000-0000-4000-8000-000000000001','migration-a@example.invalid','Fixture A','not-a-real-hash',now(),'','','',false),
('00000000-0000-4000-8000-000000000002','migration-b@example.invalid','Fixture B','not-a-real-hash',now(),'','','',false);

INSERT INTO financial_profiles ("AccountId", "Revision", "DataJson") VALUES
('00000000-0000-4000-8000-000000000001',7,$json$
{
  "products": [
    {"id":"cash-base-00000000-0000-4000-8000-000000000001","name":"Efectivo","country":"CL","type":"cash","source":"manual","active":true,"creditBalances":[],"availableBalance":{"currency":"CLP","minor":1000},"systemManaged":true},
    {"id":"card","name":"Fixture tarjeta","country":"CL","type":"credit-card","source":"manual","active":true,"creditBalances":[{"currency":"CLP","limitMinor":10000,"usedMinor":500,"availableMinor":9500}],"appearance":{"pattern":"japan","textColor":"#FFFFFF","textColorMode":"custom"},"billingDay":19,"paymentDay":5,"lastBillingDate":"2026-12-19","paymentDueDate":"2027-01-05","statementAmounts":[{"currency":"CLP","billedMinor":500,"minimumPaymentMinor":100}],"statementHistory":[{"billingDate":"2026-11-19","dueDate":"2026-12-05","amounts":[{"currency":"CLP","billedMinor":100}]}]},
    {"id":"deposit","name":"Fixture cuenta","country":"CL","type":"depositary","source":"manual","active":true,"creditBalances":[],"availableBalance":{"currency":"CLP","minor":0}},
    {"id":"line","name":"Fixture línea","country":"CL","type":"credit-line","source":"manual","active":true,"linkedDepositAccountId":"deposit","creditBalances":[{"currency":"CLP","limitMinor":100,"usedMinor":200,"availableMinor":0}],"statementHistory":[],"statementAmounts":[]}
  ],
  "instruments":[{"id":"instrument","productId":"card","type":"card","name":"Fixture"}],
  "categories":[{"id":"parent","name":"Fixture","color":"#FFFFFF","uses":"all"},{"id":"child","name":"Hija","color":"#FFFFFF","uses":"all","parentId":"parent"}],
  "transactions":[{"id":"a","productId":"deposit","name":"Transferencia","description":"Fixture","amount":{"currency":"CLP","minor":-100},"date":"2026-12-19","kind":"transfer","source":"manual","categoryId":"child","counterpartId":"b"},{"id":"b","productId":"cash-base-00000000-0000-4000-8000-000000000001","name":"Transferencia","description":"Fixture","amount":{"currency":"CLP","minor":100},"date":"2026-12-19","kind":"transfer","source":"manual","categoryId":"child","counterpartId":"a"}],
  "commitments":[{"id":"scheduled","name":"Cuota","direction":"payable","currency":"CLP","type":"installments","dueItems":[{"id":"due1","date":"2027-01-31","amountMinor":100,"paidMinor":20}],"categoryId":"child","schedule":{"firstDate":"2027-01-31","frequency":{"every":1,"unit":"month"},"end":{"kind":"count","count":1}}},{"id":"balance","name":"Saldo","direction":"receivable","currency":"CLP","type":"balance","dueItems":[{"id":"due2","date":null,"amountMinor":200,"paidMinor":0}]}],
  "defaultMovementProductId":"card"
}
$json$::jsonb),
('00000000-0000-4000-8000-000000000002',0,'{"products":[{"id":"cash-base-00000000-0000-4000-8000-000000000002","name":"Efectivo","country":"CL","type":"cash","source":"manual","active":true,"creditBalances":[],"availableBalance":{"currency":"CLP","minor":0},"systemManaged":true}],"instruments":[],"transactions":[],"categories":[],"commitments":[]}');
