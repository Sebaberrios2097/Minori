import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyFinancialData, createFinancialRepository } from '../src/data/repository.ts';
import { newProductDraft, saveManualProduct } from '../src/domain/products.ts';
import { datedStatements, hasUndatedStatement, recordCardStatement, statementRows, statementBreakdown, paymentDateStatus, validateStatementHistory } from '../src/domain/card-statements.ts';

const owner='statement-test';
function card(id,overrides={}){
  return {id,name:'Tarjeta ficticia '+id,country:'CL',type:'credit-card',source:'manual',active:true,creditBalances:[{currency:'CLP',limitMinor:1000000,usedMinor:123000,availableMinor:877000},{currency:'USD',limitMinor:10000,usedMinor:0,availableMinor:10000}],...overrides};
}
const capture=(billingDate,billedMinor,dueDate,currency='CLP')=>({billingDate,dueDate,amounts:[{currency,billedMinor}]});
const withCards=(...products)=>({...emptyFinancialData(owner),products:[...emptyFinancialData(owner).products,...products]});

test('último cierre o mes de facturación, sin sumar fechas de pago ni mezclar monedas o tipos',()=>{
  const a=card('a',{lastBillingDate:'2026-12-03',paymentDueDate:'2027-01-02',statementAmounts:[{currency:'CLP',billedMinor:20000},{currency:'USD',billedMinor:500}],statementHistory:[capture('2026-11-03',13000,'2026-12-02')]});
  const b=card('b',{lastBillingDate:'2026-11-27',paymentDueDate:'2026-12-10',statementAmounts:[{currency:'CLP',billedMinor:30000}]});
  const without=card('undated',{statementAmounts:[{currency:'CLP',billedMinor:999}]});
  const inactive=card('inactive',{...b,id:'inactive',active:false});
  const line=card('line',{...b,id:'line',type:'credit-line'});
  const products=[a,b,without,inactive,line];
  const latest=statementRows(products,'latest');
  assert.deepEqual(latest.map(r=>r.product.id),['a','b']);
  assert.equal(statementBreakdown(latest,'CLP').totalMinor,50000);
  assert.equal(statementBreakdown(latest,'USD').totalMinor,500);
  assert.equal(statementBreakdown(latest,'CLP',new Set(['a'])).totalMinor,30000);
  assert.equal(statementBreakdown(latest,'CLP',new Set(['a','b'])).includedCount,0);
  assert.equal(statementBreakdown(statementRows(products,'2026-11'),'CLP').totalMinor,43000);
  assert.equal(statementBreakdown(statementRows(products,'2026-12'),'CLP').totalMinor,20000);
  assert.equal(statementRows(products,'2027-01').length,0);
  assert.equal(hasUndatedStatement(without),true);
});

test('registrar nuevos cierres conserva anteriores, corrige por fecha e ignora cupos y movimientos',()=>{
  const initial=withCards(card('a',{lastBillingDate:'2026-11-10',nextBillingDate:'2026-12-10',paymentDueDate:'2026-12-05',statementAmounts:[{currency:'CLP',billedMinor:30000}]}));
  const old=initial.products.find(p=>p.id==='a');
  const updated=recordCardStatement(initial,'a',capture('2026-12-10',40000,'2027-01-03'));
  const saved=updated.products.find(p=>p.id==='a');
  assert.deepEqual(datedStatements(saved).map(s=>s.billingDate),['2026-12-10','2026-11-10']);
  assert.equal(saved.statementHistory[0].amounts[0].billedMinor,30000);
  assert.equal(saved.nextBillingDate,undefined);
  assert.deepEqual(saved.creditBalances,old.creditBalances);
  assert.deepEqual(updated.transactions,initial.transactions);
  const corrected=recordCardStatement(updated,'a',capture('2026-11-10',31000,'2026-12-05'),'2026-11-10');
  assert.equal(corrected.products.find(p=>p.id==='a').statementHistory[0].amounts[0].billedMinor,31000);
  assert.equal(corrected.products.find(p=>p.id==='a').statementAmounts[0].billedMinor,40000);
  const older=recordCardStatement(corrected,'a',capture('2026-10-10',20000,'2026-11-05'));
  assert.equal(datedStatements(older.products.find(p=>p.id==='a')).length,3);
  assert.throws(()=>recordCardStatement(older,'a',capture('2026-12-10',99)),/Ya existe/);
  assert.throws(()=>recordCardStatement(older,'a',capture('2026-10-10',99),'2026-12-10'),/Ya existe/);
  assert.throws(()=>recordCardStatement(older,'missing',capture('2026-12-10',99)),/tarjeta de crédito manual activa/);
  assert.throws(()=>recordCardStatement(withCards(card('import',{source:'okaname'})),'import',capture('2026-12-10',99)),/tarjeta de crédito manual activa/);
  assert.throws(()=>recordCardStatement(older,'a',capture('2026-12-11',99,'2026-12-09')),/anterior al cierre/);
  assert.throws(()=>recordCardStatement(older,'a',{billingDate:'2026-12-12',amounts:[{currency:'CLP',billedMinor:50,minimumPaymentMinor:51}]}),/mínimo/);
  assert.throws(()=>recordCardStatement(older,'a',capture('2026-02-30',99)),/fecha de facturación/);
});

test('el estado sin fecha se completa explícitamente, los cierres se persisten por propietario y se rechazan duplicados',()=>{
  const storage=new Map();
  const repo=createFinancialRepository(()=>({getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}));
  const empty=repo.reset(owner);
  const draft={...newProductDraft(undefined,'credit-card'),name:'Tarjeta ficticia',credits:[{currency:'CLP',limit:'100000',used:'2500',billed:'2510',minimum:'1000'}],paymentDueDate:'2026-12-20'};
  const initial=saveManualProduct(empty,draft,'a',false);
  repo.save(owner,initial,empty);
  assert.throws(()=>recordCardStatement(initial,'a',capture('2026-12-01',2510,'2026-12-20')),/Completa primero/);
  const dated=recordCardStatement(initial,'a',{billingDate:'2026-12-01',dueDate:'2026-12-20',amounts:[{currency:'CLP',billedMinor:2510,minimumPaymentMinor:1000}]},'');
  const next=recordCardStatement(dated,'a',capture('2026-11-01',1500,'2026-11-20'));
  repo.save(owner,next,initial);
  const saved=repo.load(owner).products.find(p=>p.id==='a');
  assert.equal(datedStatements(saved).length,2);
  assert.equal(saved.statementAmounts[0].minimumPaymentMinor,1000);
  assert.equal(repo.load('another-owner').products.length,1);
  assert.throws(()=>validateStatementHistory({...saved,statementHistory:[...saved.statementHistory,...saved.statementHistory]}),/duplicadas/);
  const corrupt={...next,products:next.products.map(p=>p.id==='a'?{...p,statementHistory:[capture(p.lastBillingDate,99)]}:p)};
  assert.throws(()=>repo.save(owner,corrupt,next),/anteriores/);
  assert.deepEqual(repo.load(owner).products.find(p=>p.id==='a'),saved);
});

test('el calendario describe solamente la fecha y los totales fuera de rango no se redondean',()=>{
  assert.equal(paymentDateStatus('2026-12-01','2026-12-18'),'past');
  assert.equal(paymentDateStatus('2026-12-18','2026-12-18'),'today');
  assert.equal(paymentDateStatus('2026-12-20','2026-12-18'),'future');
  assert.equal(paymentDateStatus(undefined,'2026-12-18'),'unknown');
  const a=card('a',{lastBillingDate:'2026-12-03',statementAmounts:[{currency:'CLP',billedMinor:Number.MAX_SAFE_INTEGER}]});
  const b=card('b',{lastBillingDate:'2026-12-03',statementAmounts:[{currency:'CLP',billedMinor:1}]});
  const rows=statementRows([a,b],'latest');
  assert.equal(statementBreakdown(rows,'CLP').totalMinor,null);
  assert.equal(statementBreakdown(rows,'CLP',new Set(['b'])).totalMinor,Number.MAX_SAFE_INTEGER);
});
