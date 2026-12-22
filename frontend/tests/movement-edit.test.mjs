import test from 'node:test';
import assert from 'node:assert/strict';
import { seedDemoData } from './support/financial-fixtures.ts';
import { editTransaction } from './support/repository.ts';
import { movementAmountInput, movementEditContext, parseMovementMinor } from '../src/domain/movements.ts';

const product=(data,id)=>data.products.find(p=>p.id===id);
const movement=(data,id)=>data.transactions.find(t=>t.id===id);
const balance=(data,id)=>product(data,id).availableBalance.minor;
const edit=(data,id,financial,metadata={})=>editTransaction(data,id,{name:movement(data,id).name,categoryId:movement(data,id).categoryId,note:movement(data,id).note,...metadata,financial});

test('editar notas y clasificación conserva saldos, glosa e identificador',()=>{
  const data=seedDemoData('demo-alex');
  const before=structuredClone(data);
  const next=edit(data,'t-3',undefined,{name:'Compra de prueba',note:'  Nota de prueba  ',categoryId:'food-restaurants'});
  assert.deepEqual(next.products,data.products);
  assert.equal(movement(next,'t-3').note,'Nota de prueba');
  assert.equal(movement(next,'t-3').description,movement(data,'t-3').description);
  assert.equal(movement(next,'t-3').categoryId,'food-restaurants');
  assert.equal(movement(next,'t-3').name,'Compra de prueba');
  assert.deepEqual(data,before);
});
test('editar monto y fecha modifica solo la diferencia, sin duplicar el gasto',()=>{
  const data=seedDemoData('demo-alex');
  const next=edit(data,'t-2',{kind:'expense',date:'2026-11-25',minor:280000,productId:'bank'});
  assert.equal(balance(next,'bank'),balance(data,'bank')-10000);
  assert.equal(next.transactions.length,data.transactions.length);
  assert.deepEqual(movement(next,'t-2').amount,{currency:'CLP',minor:-280000});
  assert.equal(movement(next,'t-2').date,'2026-11-25');
});
test('editar cuenta y tipo revierte el aporte anterior y aplica el nuevo',()=>{
  const data=seedDemoData('demo-alex');
  const next=edit(data,'t-5',{kind:'income',date:'2026-12-09',minor:30000,productId:'wallet'},{categoryId:'other-general'});
  assert.equal(balance(next,'bank'),balance(data,'bank')+24500);
  assert.equal(balance(next,'wallet'),balance(data,'wallet')+30000);
  assert.equal(movement(next,'t-5').kind,'income');
  assert.equal(movement(next,'t-5').amount.minor,30000);
});
test('editar transferencia desde el receptor conserva el vínculo y actualiza ambos lados',()=>{
  const data=seedDemoData('demo-alex');
  const next=edit(data,'tr-b',{kind:'transfer',date:'2026-12-14',minor:60000,productId:'bank',destinationId:'wallet'},{note:'Par de prueba'});
  assert.equal(balance(next,'bank'),balance(data,'bank')-10000);
  assert.equal(balance(next,'wallet'),balance(data,'wallet')+10000);
  assert.equal(movement(next,'tr-a').amount.minor,-60000);
  assert.equal(movement(next,'tr-b').amount.minor,60000);
  assert.equal(movement(next,'tr-a').counterpartId,'tr-b');
  assert.equal(movement(next,'tr-b').counterpartId,'tr-a');
  assert.equal(movement(next,'tr-a').date,'2026-12-14');
  assert.equal(movement(next,'tr-b').note,'Par de prueba');
  assert.equal(movement(next,'tr-a').note,undefined);
});
test('editar pago hacia crédito modifica deuda y restaura destino previo',()=>{
  const data=seedDemoData('demo-alex');
  const next=edit(data,'tr-a',{kind:'transfer',date:'2026-12-13',minor:60000,productId:'bank',destinationId:'credit'});
  assert.equal(balance(next,'bank'),balance(data,'bank')-10000);
  assert.equal(balance(next,'wallet'),balance(data,'wallet')-50000);
  assert.equal(product(next,'credit').creditBalances[0].usedMinor,product(data,'credit').creditBalances[0].usedMinor-60000);
  assert.equal(movement(next,'tr-a').kind,'card-payment');
  assert.equal(movement(next,'tr-b').kind,'card-payment');
});
test('ediciones incompatibles son rechazadas sin mutar los datos',()=>{
  const data=seedDemoData('demo-alex');
  const before=structuredClone(data);
  assert.throws(()=>edit(data,'t-2',{kind:'expense',date:'2026-12-02',minor:9999999,productId:'bank'}),/saldo/);
  assert.throws(()=>edit(data,'t-12',{kind:'expense',date:'2026-12-17',minor:9999999,productId:'credit'}),/cupo/);
  assert.throws(()=>edit(data,'t-2',undefined,{categoryId:'home'}),/subcategoría/);
  assert.throws(()=>edit(data,'tr-a',{kind:'transfer',date:'2026-12-13',minor:1000,productId:'bank',destinationId:'bank'}),/compatibles/);
  assert.deepEqual(data,before);
});
test('registros importados y transferencias sin par conservan sus hechos financieros',()=>{
  const data=seedDemoData('demo-alex');
  const imported={...data,transactions:data.transactions.map(t=>t.id==='t-3'?{...t,source:'okaname',externalId:'demo-import',originalAmount:t.amount}:t)};
  assert.equal(movementEditContext(imported,movement(imported,'t-3')).financialEditable,false);
  assert.throws(()=>edit(imported,'t-3',{kind:'expense',date:'2026-12-05',minor:2000,productId:'bank'}),/originales/);
  const next=edit(imported,'t-3',undefined,{note:'Nota propia'});
  assert.equal(movement(next,'t-3').externalId,'demo-import');
  assert.deepEqual(movement(next,'t-3').originalAmount,movement(imported,'t-3').originalAmount);
  const orphan={...data,transactions:data.transactions.filter(t=>t.id!=='tr-b')};
  assert.equal(movementEditContext(orphan,movement(orphan,'tr-a')).financialEditable,false);
});
test('montos editables conservan unidades menores exactas por moneda',()=>{
  assert.equal(parseMovementMinor('12,34','USD'),1234);
  assert.equal(parseMovementMinor('5.0001','CLF'),50001);
  assert.equal(parseMovementMinor('123','CLP'),123);
  assert.ok(Number.isNaN(parseMovementMinor('12.34','CLP')));
  assert.ok(Number.isNaN(parseMovementMinor('1.111','USD')));
  assert.ok(Number.isNaN(parseMovementMinor('0','CLP')));
  assert.equal(parseMovementMinor(movementAmountInput(Number.MAX_SAFE_INTEGER,'USD'),'USD'),Number.MAX_SAFE_INTEGER);
});
test('un movimiento bancario sin clasificar se resuelve según su signo y solo entonces admite categoría',()=>{
  const data=seedDemoData('demo-alex');
  const pending={...data,transactions:data.transactions.map(t=>t.id==='t-3'
    ?{...t,source:'okaname',okanameKey:'okaname-test-t-3',kind:'unclassified',categoryId:undefined}:t)};
  assert.throws(()=>edit(pending,'t-3',undefined,{categoryId:'food-market'}),/[Cc]lasifica/);
  const classified=edit(pending,'t-3',undefined,{classifyAs:'expense'});
  assert.equal(movement(classified,'t-3').kind,'expense');
  assert.equal(balance(classified,'bank'),balance(pending,'bank'));
  assert.equal(movement(edit(classified,'t-3',undefined,{categoryId:'food-market'}),'t-3').categoryId,'food-market');
  assert.throws(()=>edit(pending,'t-3',undefined,{classifyAs:'income'}),/clasificación/);
  assert.throws(()=>edit(data,'t-3',undefined,{classifyAs:'expense'}),/clasificación/);
});
