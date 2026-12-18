import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlyCalendar, forecastEntries, forecastTotals, undatedProjectionCandidates, sumMinor } from '../src/domain/cashflow.ts';
import { emptyFinancialData } from '../src/data/repository.ts';

const tx=(id,date,kind,minor,productId='bank',currency='CLP')=>({id,date,kind,amount:{currency,minor},productId,name:'Movimiento ficticio',description:'Prueba',source:'manual'});
const commitment=(id,direction,date,amountMinor,paidMinor=0,currency='CLP')=>({id,name:'Compromiso ficticio',currency,direction,type:'balance',dueItems:[{id:'item',date,amountMinor,paidMinor}]});

test('calendario lunes a domingo, separa monedas y no duplica traslados ni pagos de tarjeta',()=>{
  const data=emptyFinancialData('test-owner');
  data.transactions=[tx('income','2026-12-01','income',100000),tx('cash-expense','2026-12-01','expense',-2000,'cash'),tx('card-expense','2026-12-18','expense',-15000,'card'),tx('transfer-out','2026-12-18','transfer',-5000),tx('transfer-in','2026-12-18','transfer',5000,'cash'),tx('card-payment-out','2026-12-19','card-payment',-10000),tx('card-payment-in','2026-12-19','card-payment',10000,'card'),tx('usd','2026-12-01','expense',-1500,'card','USD'),tx('other-month','2027-01-01','expense',-1000)];
  const calendar=monthlyCalendar(data,'2026-12','CLP');
  assert.equal(calendar.cells[0],null); // Tuesday 1 December.
  assert.equal(calendar.cells[1].date,'2026-12-01');
  assert.equal(calendar.cells.length%7,0);
  assert.equal(calendar.days.length,31);
  assert.equal(calendar.income,100000);assert.equal(calendar.expenses,17000);assert.equal(calendar.net,83000);
  assert.equal(calendar.days[17].transactions.length,3);assert.equal(calendar.days[18].net,0);
  assert.equal(calendar.byProduct.find(p=>p.productId==='card').expenses,15000);
  assert.equal(monthlyCalendar(data,'2026-12','USD').expenses,1500);
  assert.equal(monthlyCalendar(data,'2024-02','CLP').days.length,29);
  assert.equal(monthlyCalendar(data,'2027-02','CLP').transactions.length,0);
});

test('simulación usa el saldo impago una sola vez, solo en el mes elegido, sin cambiar datos',()=>{
  const data=emptyFinancialData('test-owner');
  data.commitments=[commitment('dated','payable','2026-12-22',20000,5000),commitment('undated-pay','payable',null,50000,10000),commitment('undated-receive','receivable',null,12000),commitment('settled','payable',null,100,100),commitment('usd','payable',null,200,0,'USD')];
  const before=structuredClone(data);
  const candidates=undatedProjectionCandidates(data);
  assert.deepEqual(candidates.map(c=>c.minor),[40000,12000]);
  const base=forecastEntries(data,[],new Set(),{});
  assert.equal(base.length,1);
  const scenarios={[candidates[0].id]:{month:'2026-12',mode:'full'},[candidates[1].id]:{month:'2027-01',mode:'full'}};
  const entries=forecastEntries(data,[],new Set(),scenarios);
  const december=forecastTotals(entries.filter(e=>e.month==='2026-12'));
  assert.equal(december.baselinePayable,15000);assert.equal(december.total,55000);assert.equal(december.net,-55000);
  assert.equal(forecastTotals(entries.filter(e=>e.month==='2027-01')).net,12000);
  assert.equal(entries.find(e=>e.id===candidates[0].id).date,null);
  scenarios[candidates[0].id]={month:'2027-01',mode:'full'};
  const shifted=forecastEntries(data,[],new Set(),scenarios);
  assert.equal(shifted.filter(e=>e.id===candidates[0].id).length,1);
  assert.equal(forecastTotals(shifted.filter(e=>e.month==='2026-12')).total,15000);
  assert.equal(forecastEntries(data,[],new Set(),{[candidates[0].id]:{month:'2026-13',mode:'full'}}).length,1);
  assert.deepEqual(data,before);
});

test('el abono simulado solo suma el monto elegido y calcula el saldo restante sin generar vencimientos',()=>{
  const data=emptyFinancialData('test-owner');
  data.commitments=[commitment('debt','payable',null,65000,15000),commitment('receive','receivable',null,30000)];
  const before=structuredClone(data);
  const [debt,receive]=undatedProjectionCandidates(data);
  const scenario={[debt.id]:{month:'2026-12',mode:'partial',minor:10000},[receive.id]:{month:'2026-12',mode:'partial',minor:5000}};
  const entries=forecastEntries(data,[],new Set(),scenario);
  assert.equal(entries.find(e=>e.id===debt.id).remainingMinor,40000);
  assert.equal(entries.find(e=>e.id===receive.id).remainingMinor,25000);
  assert.equal(forecastTotals(entries).net,-5000);
  assert.equal(forecastTotals(entries).total,10000);
  assert.equal(forecastTotals(entries).totalReceivable,5000);
  for(const minor of [0,-1,50001,1.5,NaN,Number.MAX_SAFE_INTEGER+1]){
    assert.equal(forecastEntries(data,[],new Set(),{[debt.id]:{month:'2026-12',mode:'partial',minor}}).length,0);
  }
  assert.equal(forecastEntries(data,[],new Set(),{[debt.id]:{month:'2026-12',mode:'partial',minor:50000}})[0].remainingMinor,0);
  assert.equal(forecastEntries(data,[],new Set(),{[debt.id]:{month:'2026-12-01',mode:'full'}}).length,0);
  assert.deepEqual(data,before);
});

test('proyección conserva estimaciones por fecha de pago y exclusión de tarjeta; detecta desbordes',()=>{
  const data=emptyFinancialData('test-owner');
  const cycle={product:{id:'credit',name:'Tarjeta ficticia'},cycle:{closingDate:'2026-12-19'},payment:{date:'2027-01-05',estimated:true},amounts:[{currency:'CLP',minor:15000},{currency:'USD',minor:500}]};
  assert.equal(forecastTotals(forecastEntries(data,[cycle],new Set(),{})).cards,15000);
  assert.equal(forecastEntries(data,[cycle],new Set(['credit']),{}).length,0);
  assert.equal(forecastTotals(forecastEntries(data,[{...cycle,amounts:[{currency:'CLP',minor:null}]}],new Set(),{})).total,null);
  assert.equal(sumMinor([Number.MAX_SAFE_INTEGER,1]),null);
  assert.equal(sumMinor([Number.MAX_SAFE_INTEGER,1,-1]),Number.MAX_SAFE_INTEGER);
});
