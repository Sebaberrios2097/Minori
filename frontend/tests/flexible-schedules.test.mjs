import test from 'node:test';
import assert from 'node:assert/strict';
import { availableWithCreditLines, commitmentMonthItems, summarizeMonth } from '../src/domain/finance.ts';
import { commitmentDates, commitmentItemsThrough } from '../src/domain/commitments.ts';
import { scheduledCycle, scheduledPayment, nextBusinessDate } from '../src/domain/card-schedule.ts';
import { cardCycleEstimates } from '../src/domain/card-projections.ts';

test('saldo real más líneas CLP activas, excluye tarjetas y líneas inactivas',()=>{
  const products=[{type:'cash',active:true,availableBalance:{currency:'CLP',minor:100}},
    {type:'depositary',active:true,availableBalance:{currency:'CLP',minor:200}},
    {type:'credit-line',active:true,creditBalances:[{currency:'CLP',availableMinor:400}]},
    {type:'credit-card',active:true,creditBalances:[{currency:'CLP',availableMinor:999}]},
    {type:'credit-line',active:false,creditBalances:[{currency:'CLP',availableMinor:999}]}];
  assert.deepEqual(availableWithCreditLines({products}),{real:300,credit:400,creditAfterOverdraft:400,reserved:0,total:700,hasLines:true});
  assert.deepEqual(availableWithCreditLines({products:products.slice(0,2)}),{real:300,credit:0,creditAfterOverdraft:0,reserved:0,total:300,hasLines:false});
});

test('una cuenta sobregirada aporta cero efectivo y reserva únicamente su crédito',()=>{
  const products=[{id:'a',type:'depositary',active:true,availableBalance:{currency:'CLP',minor:-40000}},{id:'l',linkedDepositAccountId:'a',type:'credit-line',active:true,creditBalances:[{currency:'CLP',availableMinor:50000}]}];
  assert.deepEqual(availableWithCreditLines({products}),{real:0,credit:50000,creditAfterOverdraft:10000,reserved:40000,total:10000,hasLines:true});
});

test('la disponibilidad de líneas se ajusta por cuenta vinculada y no duplica el sobregiro al conciliar',()=>{
  const products=[
    {id:'a',type:'depositary',active:true,availableBalance:{currency:'CLP',minor:-60000}},
    {id:'b',type:'depositary',active:true,availableBalance:{currency:'CLP',minor:20000}},
    {id:'l1',type:'credit-line',active:true,linkedDepositAccountId:'a',creditBalances:[{currency:'CLP',availableMinor:30000}]},
    {id:'l2',type:'credit-line',active:true,linkedDepositAccountId:'a',creditBalances:[{currency:'CLP',availableMinor:20000}]},
    {id:'l3',type:'credit-line',active:true,linkedDepositAccountId:'b',creditBalances:[{currency:'CLP',availableMinor:70000}]},
  ];
  assert.deepEqual(availableWithCreditLines({products}),{real:20000,credit:120000,creditAfterOverdraft:70000,reserved:50000,total:90000,hasLines:true});
  const reconciled=products.map(p=>p.id==='a'?{...p,availableBalance:{currency:'CLP',minor:-10000}}:p.id==='l1'||p.id==='l2'?{...p,creditBalances:[{currency:'CLP',availableMinor:0}]}:p);
  assert.deepEqual(availableWithCreditLines({products:reconciled}),{real:20000,credit:70000,creditAfterOverdraft:70000,reserved:0,total:90000,hasLines:true});
  assert.equal(products[2].creditBalances[0].availableMinor,30000);
});

test('el sobregiro no consume el saldo positivo de otras cuentas ni se descuenta dos veces',()=>{
  const products=[
    {id:'a',type:'depositary',active:true,availableBalance:{currency:'CLP',minor:-25000}},
    {id:'b',type:'depositary',active:true,availableBalance:{currency:'CLP',minor:80000}},
    {id:'c',type:'cash',active:true,availableBalance:{currency:'CLP',minor:1000}},
    {id:'l',type:'credit-line',active:true,linkedDepositAccountId:'a',creditBalances:[{currency:'CLP',availableMinor:50000}]},
  ];
  assert.deepEqual(availableWithCreditLines({products}),{real:81000,credit:50000,creditAfterOverdraft:25000,reserved:25000,total:106000,hasLines:true});
  assert.equal(products[0].availableBalance.minor,-25000);
  assert.equal(products[3].creditBalances[0].availableMinor,50000);
  const reconciled=products.map(p=>p.id==='a'?{...p,availableBalance:{currency:'CLP',minor:0}}:p.id==='l'?{...p,creditBalances:[{currency:'CLP',availableMinor:25000}]}:p);
  assert.equal(availableWithCreditLines({products:reconciled}).total,106000);
});

test('facturación variable inclusiva prioriza fechas informadas y pago exacto',()=>{
  const card={id:'card',type:'credit-card',active:true,billingMode:'variable',paymentMode:'business',billingDay:25,paymentDay:5,lastBillingDate:'2026-11-25',nextBillingDate:'2026-12-24',nextPaymentDueDate:'2027-01-07'};
  assert.deepEqual(scheduledCycle(card,'2026-12-24'),{start:'2026-11-26',end:'2026-12-24',closingDate:'2026-12-24'});
  assert.equal(scheduledCycle(card,'2026-11-25'),undefined);
  assert.equal(scheduledCycle(card,'2026-12-25').closingDate,'2027-01-25');
  assert.equal(scheduledPayment(card,'2026-12-24'),'2027-01-07');
  assert.equal(nextBusinessDate('2026-12-25'),'2026-12-28');
  assert.equal(nextBusinessDate('2026-12-31'),'2027-01-04');
  const business={...card,billingMode:'business',billingDay:31,lastBillingDate:undefined,nextBillingDate:undefined,nextPaymentDueDate:undefined};
  assert.equal(scheduledCycle(business,'2027-01-02').closingDate,'2027-01-04');
  assert.equal(scheduledCycle({...business,lastBillingDate:'2027-01-04'},'2027-01-05').closingDate,'2027-02-01');
});

test('variable sin día nominal usa fechas de período y no inventa fecha siguiente',()=>{
  const card={id:'card',type:'credit-card',active:true,billingMode:'variable',lastBillingDate:'2026-11-25',nextBillingDate:'2026-12-24',nextPaymentDueDate:'2027-01-07'};
  const purchase={productId:'card',kind:'expense',date:'2026-12-24',amount:{currency:'CLP',minor:-100}};
  const cycles=cardCycleEstimates({products:[card],transactions:[purchase]},'2026-12-24');
  assert.equal(cycles[0].amounts[0].minor,100);
  assert.equal(cycles[0].payment.date,'2027-01-07');
  const unknown=cardCycleEstimates({products:[{...card,nextBillingDate:undefined,nextPaymentDueDate:undefined}],transactions:[purchase]},'2026-12-24');
  assert.equal(unknown[0].amounts[0].minor,100);
  assert.equal(unknown[0].payment,undefined);
});

test('suscripción genera solo períodos consultados y conserva pagos registrados',()=>{
  const schedule={firstDate:'2026-11-30',frequency:{every:1,unit:'month'},end:{kind:'indefinite'}};
  const c={id:'subscription',type:'recurring',currency:'CLP',direction:'payable',schedule,dueItems:[{id:'first',date:'2026-11-30',amountMinor:500,paidMinor:500}]};
  assert.deepEqual(commitmentDates(schedule),['2026-11-30']);
  assert.equal(commitmentMonthItems(c,'2027-02')[0].date,'2027-02-28');
  assert.equal(summarizeMonth({commitments:[c],transactions:[]},'2027-02').payable,500);
  assert.equal(commitmentItemsThrough(c,'2027-02-28')[0].paidMinor,500);
  assert.equal(c.dueItems.length,1);
  const stopped={...c,schedule:{...schedule,end:{kind:'indefinite',date:'2027-01-01'}}};
  assert.equal(commitmentMonthItems(stopped,'2027-02').length,0);
});
