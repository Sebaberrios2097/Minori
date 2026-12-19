import test from 'node:test';
import assert from 'node:assert/strict';
import { cardCycleEstimates, estimatedPaymentsForMonth, expectedCardPayment } from '../src/domain/card-projections.ts';
import { recordCardStatement } from '../src/domain/card-statements.ts';
import { newProductDraft, saveManualProduct } from '../src/domain/products.ts';
import { emptyFinancialData } from './support/repository.ts';

const card=(overrides={})=>({id:'card',name:'Tarjeta ficticia',type:'credit-card',country:'CL',active:true,source:'manual',creditBalances:[{currency:'CLP',limitMinor:200000,usedMinor:50000,availableMinor:150000}],lastBillingDate:'2026-11-19',nextBillingDate:'2026-12-19',paymentDueDate:'2026-12-05',statementAmounts:[{currency:'CLP',billedMinor:35000}],...overrides});
const purchase=(id,date,minor,overrides={})=>({id,date,name:'Compra ficticia',description:'Prueba',destination:'',productId:'card',kind:'expense',source:'manual',amount:{currency:'CLP',minor:-minor},...overrides});
const data=(products,transactions=[])=>({...emptyFinancialData('test-owner'),products,transactions});

test('cuotas manuales: solo pendientes, reparto exacto y sin duplicar compra ni cierre',()=>{
  const p=card({billingDay:19,paymentDay:5,lastBillingDate:'2026-12-19',paymentDueDate:'2027-01-05'});
  const t=purchase('plan','2026-11-01',100,{installmentPlan:{totalCount:3,paidCount:1,financedMinor:101,firstPaymentDate:'2027-01-05'}});
  const cycles=cardCycleEstimates(data([p],[t]),'2026-12-19');
  assert.equal(estimatedPaymentsForMonth(cycles,'2027-01','CLP'),0);
  assert.equal(estimatedPaymentsForMonth(cycles,'2027-02','CLP'),33);
  assert.equal(estimatedPaymentsForMonth(cycles,'2027-03','CLP'),35);
  assert.equal(estimatedPaymentsForMonth(cycles,'2027-03','CLP',new Set(['card'])),0);
  const confirmed=cardCycleEstimates(data([{...p,lastBillingDate:'2027-01-19',paymentDueDate:'2027-02-05'}],[t]),'2027-01-20');
  assert.equal(estimatedPaymentsForMonth(confirmed,'2027-02','CLP'),0);
  assert.equal(estimatedPaymentsForMonth(confirmed,'2027-03','CLP'),35);
});

test('ciclo desde 19 de noviembre hasta 18 de diciembre: proyecta el pago en enero',()=>{
  const transactions=[purchase('before','2026-11-18',999),purchase('start','2026-11-19',1000),purchase('during','2026-12-04',2000),purchase('last','2026-12-18',3000),purchase('after','2026-12-19',999)];
  const cycles=cardCycleEstimates(data([card()],transactions),'2026-12-19');
  assert.deepEqual(cycles[0].cycle,{start:'2026-11-19',end:'2026-12-18',closingDate:'2026-12-19'});
  assert.deepEqual(cycles[0].payment,{date:'2027-01-05',estimated:true});
  assert.equal(cycles[0].purchaseCount,3);
  assert.equal(estimatedPaymentsForMonth(cycles,'2026-12','CLP'),0);
  assert.equal(estimatedPaymentsForMonth(cycles,'2027-01','CLP'),6000);
  assert.equal(estimatedPaymentsForMonth(cycles,'2027-01','CLP',new Set(['card'])),0);
});

test('considera fecha de procesamiento si se conoce; no incluye compras futuras, facturadas, cuotas sin calendario ni pagos',()=>{
  const transactions=[
    purchase('processed','2026-11-18',100,{processingDate:'2026-11-19'}),
    purchase('not-processed','2026-12-15',200,{processingDate:'2026-12-18'}),
    purchase('future','2026-12-17',300),
    purchase('billed','2026-12-02',400,{billingStatus:'billed'}),
    purchase('paid','2026-12-02',500,{kind:'card-payment'}),
    purchase('transfer','2026-12-02',600,{kind:'transfer'}),
    purchase('installments','2026-12-02',700,{installments:{currentCount:0,totalCount:3,remainingCount:3}}),
    purchase('another','2026-12-02',800,{productId:'line'}),
    purchase('usd','2026-12-02',0,{amount:{currency:'USD',minor:-2500}}),
  ];
  const cycles=cardCycleEstimates(data([card(),card({id:'line',type:'credit-line'}),card({id:'inactive',active:false})],transactions),'2026-12-16');
  assert.equal(cycles.length,1);
  assert.equal(cycles[0].purchaseCount,2);
  assert.equal(cycles[0].skippedInstallments,1);
  assert.equal(estimatedPaymentsForMonth(cycles,'2027-01','CLP'),100);
  assert.equal(estimatedPaymentsForMonth(cycles,'2027-01','USD'),2500);
});

test('vencimiento informado prevalece y la estimación mensual ajusta fin de mes y cambio de año',()=>{
  assert.deepEqual(expectedCardPayment(card({nextPaymentDueDate:'2027-01-10'})),{date:'2027-01-10',estimated:false});
  assert.deepEqual(expectedCardPayment(card({lastBillingDate:'2027-01-19',nextBillingDate:'2027-02-19',paymentDueDate:'2027-01-31'})),{date:'2027-02-28',estimated:true});
  assert.deepEqual(expectedCardPayment(card({lastBillingDate:'2028-01-19',nextBillingDate:'2028-02-19',paymentDueDate:'2028-01-31'})),{date:'2028-02-29',estimated:true});
  assert.equal(expectedCardPayment(card({nextBillingDate:'2027-01-19'})),undefined);
  assert.equal(expectedCardPayment(card({paymentDueDate:undefined})),undefined);
  assert.equal(expectedCardPayment(card({paymentDueDate:'2026-11-20',nextBillingDate:'2026-12-22'})),undefined);
});

test('sin fecha de pago el ciclo se muestra, pero no aporta a proyecciones; sin cierres no estima montos',()=>{
  const purchases=[purchase('one','2026-12-01',1000)];
  const cycles=cardCycleEstimates(data([card({paymentDueDate:undefined})],purchases),'2026-12-18');
  assert.equal(cycles[0].amounts[0].minor,1000);
  assert.equal(estimatedPaymentsForMonth(cycles,'2027-01','CLP'),0);
  assert.equal(cardCycleEstimates(data([card({lastBillingDate:undefined})],purchases),'2026-12-18')[0].cycle,undefined);
});

test('la fecha de próximo pago se valida y se limpia cuando se registra el cierre efectivo',()=>{
  const base=data([]);
  const draft={...newProductDraft(undefined,'credit-card'),name:'Tarjeta ficticia',lastBillingDate:'2026-11-19',paymentDueDate:'2026-12-05',nextBillingDate:'2026-12-19',nextPaymentDueDate:'2027-01-05',credits:[{currency:'CLP',limit:'200000',used:'100000',billed:'',minimum:''}]};
  const saved=saveManualProduct(base,draft,'card',false);
  assert.equal(newProductDraft(saved.products[0]).nextPaymentDueDate,'2027-01-05');
  assert.throws(()=>saveManualProduct(base,{...draft,nextPaymentDueDate:'2026-12-18'},'card',false),/no puede ser anterior/);
  assert.throws(()=>saveManualProduct(base,{...draft,nextBillingDate:''},'card',false),/requiere una fecha/);
  const closed=recordCardStatement(saved,'card',{billingDate:'2026-12-19',dueDate:'2027-01-05',amounts:[{currency:'CLP',billedMinor:90000}]});
  assert.equal(closed.products[0].nextPaymentDueDate,undefined);
  assert.equal(closed.products[0].nextBillingDate,undefined);
  assert.equal(cardCycleEstimates(closed,'2026-12-19')[0].cycle,undefined);
});

test('montos acumulados fuera de rango no se redondean ni se muestran como deuda estimada',()=>{
  const cycles=cardCycleEstimates(data([card()],[purchase('a','2026-12-01',Number.MAX_SAFE_INTEGER),purchase('b','2026-12-02',1)]),'2026-12-18');
  assert.equal(cycles[0].amounts[0].minor,null);
  assert.equal(estimatedPaymentsForMonth(cycles,'2027-01','CLP'),null);
});
