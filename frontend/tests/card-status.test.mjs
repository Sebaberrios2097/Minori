import test from 'node:test';
import assert from 'node:assert/strict';
import { cardPaymentStatus, cardStatusDate } from '../src/domain/card-status.ts';
import { newProductDraft, saveManualProduct } from '../src/domain/products.ts';
import { emptyFinancialData } from './support/repository.ts';

const card={id:'card',name:'Tarjeta ficticia',type:'credit-card',active:true,source:'manual',lastBillingDate:'2026-11-20',paymentDueDate:'2026-12-05',statementAmounts:[{currency:'CLP',billedMinor:100000,minimumPaymentMinor:10000}]};
const payment=(minor,date='2026-12-04',extra={})=>({id:'payment',productId:'card',kind:'card-payment',amount:{currency:'CLP',minor},date,...extra});

test('la fecha de pago real es inclusiva; solo después del día de vencimiento aparece posible mora',()=>{
  assert.equal(cardPaymentStatus(card,[],'2026-12-05'),'pending');
  assert.equal(cardPaymentStatus(card,[],'2026-12-06'),'possible-overdue');
  assert.equal(cardPaymentStatus(card,[payment(9999)],'2026-12-06'),'possible-overdue');
  assert.equal(cardPaymentStatus(card,[payment(10000)],'2026-12-06'),'minimum-covered');
  assert.equal(cardPaymentStatus(card,[payment(5000),payment(5000,'2026-12-06')],'2026-12-07'),'minimum-covered');
});
test('excluye pagos previos al cierre, futuros, de otra moneda o producto y gastos',()=>{
  const unrelated=[payment(10000,'2026-11-19'),payment(10000,'2026-12-07'),payment(10000,'2026-12-04',{amount:{currency:'USD',minor:10000}}),payment(10000,'2026-12-04',{productId:'other'}),payment(10000,'2026-12-04',{kind:'income'})];
  assert.equal(cardPaymentStatus(card,unrelated,'2026-12-06'),'possible-overdue');
});
test('sin mínimo o vencimiento confirmado no se afirma mora; el estado informado prevalece',()=>{
  assert.equal(cardPaymentStatus({...card,statementAmounts:[{currency:'CLP',billedMinor:100000}]},[],'2026-12-06'),'verify');
  assert.equal(cardPaymentStatus({...card,paymentDueDate:undefined,paymentDay:5},[],'2026-12-06'),'unknown');
  assert.equal(cardPaymentStatus({...card,cardBlocked:true,cardDelinquency:'current'},[],'2026-12-06'),'confirmed-current');
  assert.equal(cardPaymentStatus({...card,cardDelinquency:'overdue'},[payment(100000)],'2026-12-06'),'confirmed-overdue');
  assert.equal(cardPaymentStatus({...card,type:'depositary'},[],'2026-12-06'),'unknown');
  assert.equal(cardStatusDate(new Date('2026-12-06T01:00:00Z')),'2026-12-05');
});
test('estado manual persiste al editar y desbloquear sin cambiar el cupo',()=>{
  const data=emptyFinancialData('synthetic');
  const initial=saveManualProduct(data,{...newProductDraft(undefined,'credit-card'),name:'Tarjeta ficticia',cardBlocked:true,cardDelinquency:'overdue',credits:[{currency:'CLP',limit:'100000',used:'10000',billed:'',minimum:''}]},'card',false);
  const product=initial.products.find(p=>p.id==='card');
  assert.equal(product.cardBlocked,true);assert.equal(product.cardDelinquency,'overdue');
  const edited=saveManualProduct(initial,{...newProductDraft(product),cardBlocked:false,cardDelinquency:'automatic'},'card',true).products.find(p=>p.id==='card');
  assert.equal(edited.cardBlocked,undefined);assert.equal(edited.cardDelinquency,undefined);assert.deepEqual(edited.creditBalances,product.creditBalances);
});
