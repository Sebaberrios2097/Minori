import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlyDate, scheduledCycle, scheduledPayment, upcomingCardClose, suggestedCardDays } from '../src/domain/card-schedule.ts';
import { cardCycleEstimates, estimatedPaymentsForMonth } from '../src/domain/card-projections.ts';
import { recordCardStatement, datedStatements } from '../src/domain/card-statements.ts';
import { newProductDraft, saveManualProduct } from '../src/domain/products.ts';
import { emptyFinancialData, createFinancialRepository } from './support/repository.ts';

const owner='schedule-test';
const card=(overrides={})=>({id:'card',name:'Tarjeta ficticia',type:'credit-card',source:'manual',country:'CL',active:true,billingDay:19,paymentDay:5,creditBalances:[{currency:'CLP',limitMinor:200000,usedMinor:50000,availableMinor:150000}],...overrides});
const purchase=(id,date,minor,overrides={})=>({id,date,productId:'card',name:'Compra ficticia',description:'Prueba',kind:'expense',source:'manual',amount:{currency:'CLP',minor:-minor},...overrides});
const data=(product,transactions=[])=>({...emptyFinancialData(owner),products:[product],transactions});

test('el calendario mensual avanza automáticamente; el día de cierre corresponde al nuevo ciclo',()=>{
  const p=card();
  assert.deepEqual(scheduledCycle(p,'2026-12-18'),{start:'2026-11-19',end:'2026-12-18',closingDate:'2026-12-19'});
  assert.deepEqual(scheduledCycle(p,'2026-12-19'),{start:'2026-12-19',end:'2027-01-18',closingDate:'2027-01-19'});
  assert.equal(scheduledPayment(p,'2026-12-19'),'2027-01-05');
  assert.equal(scheduledPayment(p,'2027-01-19'),'2027-02-05');
  assert.deepEqual(upcomingCardClose(p,'2027-02-20'),{date:'2027-03-19',estimated:true});
});

test('febrero, bisiesto y meses cortos se ajustan sin perder el día nominal',()=>{
  assert.equal(monthlyDate('2027-02',31),'2027-02-28');
  assert.equal(monthlyDate('2028-02',31),'2028-02-29');
  assert.equal(monthlyDate('2027-04',31),'2027-04-30');
  assert.equal(monthlyDate('2027-05',31),'2027-05-31');
  const p=card({billingDay:31,paymentDay:30});
  assert.equal(scheduledCycle(p,'2027-02-27').closingDate,'2027-02-28');
  assert.equal(scheduledCycle(p,'2027-02-28').closingDate,'2027-03-31');
  assert.equal(scheduledPayment(p,'2027-02-28'),'2027-03-30');
  assert.equal(scheduledPayment(card({billingDay:19,paymentDay:31}),'2027-02-19'),'2027-02-28');
});

test('el cierre estimado anterior no desaparece al cambiar de ciclo; los pagos se imputan al mes correspondiente',()=>{
  const d=data(card(),[purchase('a','2026-11-19',1000),purchase('b','2026-12-18',2000),purchase('c','2026-12-19',5000),purchase('d','2026-12-20',999)]);
  const cycles=cardCycleEstimates(d,'2026-12-19');
  assert.deepEqual(cycles.map(c=>c.cycle.closingDate),['2026-12-19','2027-01-19']);
  assert.equal(estimatedPaymentsForMonth(cycles,'2027-01','CLP'),3000);
  assert.equal(estimatedPaymentsForMonth(cycles,'2027-02','CLP'),5000);
  assert.equal(estimatedPaymentsForMonth(cycles,'2026-12','CLP'),0);
  assert.equal(estimatedPaymentsForMonth(cycles,'2027-01','CLP',new Set(['card'])),0);
  assert.equal(estimatedPaymentsForMonth(cardCycleEstimates(d,'2027-01-20'),'2027-01','CLP'),3000);
  assert.equal(estimatedPaymentsForMonth(cardCycleEstimates(d,'2027-02-01'),'2027-01','CLP'),0);
});

test('un cierre real excepcional consume su ciclo sin cambiar los días habituales ni generar movimientos',()=>{
  const initial=data(card(),[purchase('a','2026-12-17',1000),purchase('b','2026-12-18',2000),purchase('c','2026-12-19',3000)]);
  const registered=recordCardStatement(initial,'card',{billingDate:'2026-12-18',dueDate:'2027-01-07',amounts:[{currency:'CLP',billedMinor:1000}]});
  const p=registered.products[0];
  assert.equal(p.billingDay,19);
  assert.equal(p.paymentDay,5);
  assert.deepEqual(datedStatements(p),[{billingDate:'2026-12-18',dueDate:'2027-01-07',amounts:[{currency:'CLP',billedMinor:1000}]}]);
  assert.deepEqual(registered.transactions,initial.transactions);
  assert.deepEqual(scheduledCycle(p,'2026-12-18'),{start:'2026-12-18',end:'2027-01-18',closingDate:'2027-01-19'});
  const cycles=cardCycleEstimates(registered,'2026-12-19');
  assert.equal(estimatedPaymentsForMonth(cycles,'2027-01','CLP'),0);
  assert.equal(estimatedPaymentsForMonth(cycles,'2027-02','CLP'),5000);
});

test('guardar cambia los días recurrentes sin reescribir estados ni historial; valida ambos días',()=>{
  const previous=card({lastBillingDate:'2026-11-19',paymentDueDate:'2026-12-06',statementAmounts:[{currency:'CLP',billedMinor:1000}],statementHistory:[{billingDate:'2026-10-18',dueDate:'2026-11-05',amounts:[{currency:'CLP',billedMinor:500}]}]});
  const initial=data(previous);
  const draft=newProductDraft(previous);
  assert.equal(draft.billingDay,'19');
  assert.equal(draft.paymentDay,'5');
  const saved=saveManualProduct(initial,{...draft,billingDay:'25',paymentDay:'10'},'card',true);
  assert.equal(saved.products[0].billingDay,25);
  assert.equal(saved.products[0].paymentDay,10);
  assert.deepEqual(datedStatements(saved.products[0]),datedStatements(previous));
  assert.throws(()=>saveManualProduct(initial,{...draft,billingDay:'32'},'card',true),/Día mensual/);
  assert.equal(saveManualProduct(initial,{...draft,paymentDay:''},'card',true).products[0].paymentDay,undefined);
  assert.throws(()=>saveManualProduct(initial,{...draft,paymentDay:'4.5'},'card',true),/Día mensual/);
});

test('tarjetas antiguas proponen días al editar, conservan el estado real y conservan fechas futuras informadas',()=>{
  const legacy=card({billingDay:undefined,paymentDay:undefined,lastBillingDate:'2026-11-19',nextBillingDate:'2026-12-19',paymentDueDate:'2026-12-05',nextPaymentDueDate:'2027-01-06'});
  assert.deepEqual(suggestedCardDays(legacy),{billingDay:'19',paymentDay:'6'});
  assert.deepEqual(upcomingCardClose(legacy,'2026-12-18'),{date:'2026-12-19',estimated:false});
  const saved=saveManualProduct(data(legacy),newProductDraft(legacy),'card',true).products[0];
  assert.equal(saved.nextBillingDate,legacy.nextBillingDate);
  assert.equal(saved.nextPaymentDueDate,legacy.nextPaymentDueDate);
  assert.equal(saved.lastBillingDate,legacy.lastBillingDate);
  assert.equal(saved.paymentDueDate,legacy.paymentDueDate);
  assert.equal(saved.billingDay,19);
  assert.equal(saved.paymentDay,6);
  assert.deepEqual(upcomingCardClose(saved,'2027-03-20'),{date:'2027-04-19',estimated:true});
});

test('el calendario se persiste por propietario y la validación del repositorio rechaza días fuera de rango',()=>{
  const storage=new Map();
  const repo=createFinancialRepository(()=>({getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}));
  const empty=repo.reset(owner);
  const draft={...newProductDraft(undefined,'credit-card'),name:'Tarjeta ficticia',billingDay:'19',paymentDay:'5',credits:[{currency:'CLP',limit:'200000',used:'50000',billed:'',minimum:''}]};
  const saved=saveManualProduct(empty,draft,'card',false);
  repo.save(owner,saved,empty);
  const reloaded=repo.load(owner);
  assert.equal(reloaded.products.find(p=>p.id==='card').billingDay,19);
  assert.equal(reloaded.products.find(p=>p.id==='card').paymentDay,5);
  assert.equal(repo.load('another-owner').products.some(p=>p.id==='card'),false);
  assert.throws(()=>repo.save(owner,{...reloaded,products:reloaded.products.map(p=>p.id==='card'?{...p,billingDay:0}:p)},reloaded),/Día mensual/);
});
