import type { CreditStatement, Currency, FinancialData, FinancialProduct } from './models.ts';
import { isCommitmentDate } from './commitments.ts';
import { currencyFactors } from './finance.ts';

export type StatementRow={product:FinancialProduct;statement:CreditStatement};
export const isCreditCard=(p:FinancialProduct)=>p.active&&p.type==='credit-card';
const hasSnapshot=(p:FinancialProduct)=>!!(p.lastBillingDate||p.paymentDueDate||p.statementAmounts?.length);
export const hasUndatedStatement=(p:FinancialProduct)=>isCreditCard(p)&&!isCommitmentDate(p.lastBillingDate)&&hasSnapshot(p);
export function datedStatements(product:FinancialProduct):CreditStatement[]{
  if(product.type!=='credit-card')return [];
  const current=isCommitmentDate(product.lastBillingDate)?[{billingDate:product.lastBillingDate,dueDate:product.paymentDueDate,amounts:product.statementAmounts??[]}]:[];
  return [...(product.statementHistory??[]),...current].filter(s=>isCommitmentDate(s.billingDate)).sort((a,b)=>b.billingDate.localeCompare(a.billingDate));
}

export function validateStatement(statement:CreditStatement){
  if(!isCommitmentDate(statement.billingDate))throw new Error('Indica una fecha de facturación válida.');
  if(statement.dueDate!==undefined&&(!isCommitmentDate(statement.dueDate)||statement.dueDate<statement.billingDate))throw new Error('La fecha de pago no puede ser anterior al cierre.');
  if(!Array.isArray(statement.amounts)||new Set(statement.amounts.map(a=>a.currency)).size!==statement.amounts.length)throw new Error('El estado debe tener un monto único por moneda.');
  for(const amount of statement.amounts){
    if(!Object.hasOwn(currencyFactors,amount.currency)||!Number.isSafeInteger(amount.billedMinor)||amount.billedMinor<0||(amount.minimumPaymentMinor!==undefined&&(!Number.isSafeInteger(amount.minimumPaymentMinor)||amount.minimumPaymentMinor<0||amount.minimumPaymentMinor>amount.billedMinor)))throw new Error('El monto facturado y el pago mínimo deben ser válidos; el mínimo no puede superar lo facturado.');
  }
}

export function validateStatementHistory(product:FinancialProduct){
  const history=product.statementHistory??[];
  if(!Array.isArray(history))throw new Error('Historial de facturación inválido.');
  if(!history.length)return;
  if(product.type!=='credit-card'||!isCommitmentDate(product.lastBillingDate))throw new Error('El historial requiere una tarjeta y un último cierre válido.');
  const dates=new Set<string>([product.lastBillingDate]);
  for(const statement of history){
    validateStatement(statement);
    if(statement.billingDate>=product.lastBillingDate||dates.has(statement.billingDate))throw new Error('El historial debe contener cierres anteriores sin fechas duplicadas.');
    dates.add(statement.billingDate);
  }
}

/** Explicit registration/correction, not inferred from transactions or cup balances. */
export function recordCardStatement(data:FinancialData,productId:string,statement:CreditStatement,editingDate?:string):FinancialData {
  const product=data.products.find(p=>p.id===productId&&isCreditCard(p)&&p.source==='manual');
  if(!product)throw new Error('Selecciona una tarjeta de crédito manual activa.');
  validateStatement(statement);
  validateStatementHistory(product);
  const previous=datedStatements(product);
  const undated=hasUndatedStatement(product);
  if(undated&&editingDate!=='')throw new Error('Completa primero la fecha del estado de cuenta sin fechar.');
  if((editingDate===''&&!undated)||(editingDate!==undefined&&editingDate!==''&&!previous.some(s=>s.billingDate===editingDate)))throw new Error('El estado de cuenta no está disponible para editar.');
  const retained=previous.filter(s=>s.billingDate!==editingDate);
  if(retained.some(s=>s.billingDate===statement.billingDate))throw new Error('Ya existe un estado de cuenta para esta fecha de facturación.');
  const ordered=[...retained,{...statement,amounts:statement.amounts.map(a=>({...a}))}].sort((a,b)=>b.billingDate.localeCompare(a.billingDate));
  const [latest,...history]=ordered;
  // The current snapshot's amounts must match existing credit currencies; prior captures remain independent.
  if(latest.amounts.some(a=>!product.creditBalances.some(b=>b.currency===a.currency)))throw new Error('El último estado tiene monedas que no están configuradas en los cupos de la tarjeta.');
  const next:FinancialProduct={...product,lastBillingDate:latest.billingDate,paymentDueDate:latest.dueDate,statementAmounts:latest.amounts.length?latest.amounts:undefined,statementHistory:history.length?history:undefined,nextBillingDate:isCommitmentDate(product.nextBillingDate)&&product.nextBillingDate>latest.billingDate?product.nextBillingDate:undefined};
  if(!next.nextBillingDate||!isCommitmentDate(next.nextPaymentDueDate)||next.nextPaymentDueDate<next.nextBillingDate)next.nextPaymentDueDate=undefined;
  validateStatementHistory(next);
  return {...data,products:data.products.map(p=>p.id===productId?next:p)};
}

/** Filter by closing month, not payment month. Latest mode selects one dated capture per card. */
export function statementRows(products:FinancialProduct[],period:'latest'|string):StatementRow[]{
  return products.filter(isCreditCard).flatMap(product=>{
    const statements=datedStatements(product);
    const selected=period==='latest'?statements.slice(0,1):statements.filter(s=>s.billingDate.slice(0,7)===period);
    return selected.map(statement=>({product,statement}));
  }).sort((a,b)=>b.statement.billingDate.localeCompare(a.statement.billingDate)||a.product.id.localeCompare(b.product.id));
}

/** The label only describes the calendar; it never asserts the payment was missed. */
export function paymentDateStatus(dueDate:string|undefined,today:string):'past'|'today'|'future'|'unknown'{
  if(!isCommitmentDate(dueDate)||!isCommitmentDate(today))return 'unknown';
  return dueDate<today?'past':dueDate===today?'today':'future';
}

export function statementBreakdown(rows:StatementRow[],currency:Currency,excluded:ReadonlySet<string>=new Set()){
  const sums=new Map<string,{product:FinancialProduct;sum:bigint;count:number}>();
  for(const row of rows){
    const amount=row.statement.amounts.find(a=>a.currency===currency);
    if(!amount||!Number.isSafeInteger(amount.billedMinor)||amount.billedMinor<0)continue;
    const current=sums.get(row.product.id)??{product:row.product,sum:0n,count:0};
    current.sum+=BigInt(amount.billedMinor);current.count++;sums.set(row.product.id,current);
  }
  const included=[...sums.values()].filter(row=>!excluded.has(row.product.id));
  const total=included.reduce((sum,row)=>sum+row.sum,0n);
  const safe=(value:bigint)=>value<=BigInt(Number.MAX_SAFE_INTEGER)?Number(value):null;
  const entries=[...sums.values()].map(row=>({product:row.product,count:row.count,amountMinor:safe(row.sum),included:!excluded.has(row.product.id),share:excluded.has(row.product.id)||total===0n?0:Number(row.sum*1000000n/total)/10000}));
  return {entries,totalMinor:safe(total),includedCount:included.length,statementCount:included.reduce((n,row)=>n+row.count,0)};
}
