import type { Currency, FinancialData, FinancialProduct, Transaction, TransactionKind, CommitmentLink } from './models';
import { isAssignableCategory } from './categories.ts';
import { isCommitmentDate } from './commitments.ts';
import { currencyFactors, isInternalTransfer, isSupportedProduct, moneyDate, spendable } from './finance.ts';
import { clpInputDigits } from './money-input.ts';

export type MovementKind = Exclude<TransactionKind, 'card-payment' | 'unclassified'>;
export interface MovementDraft {
  kind: MovementKind; productId: string; toId: string; amount: string; name: string; date: string; category: string; note: string;
  includedOnReferenceDate?:boolean; destinationIncluded?:boolean; installmentCount?:string; paidCount?:string; financed?:string; firstPaymentDate?:string; commitmentId?:string; linkedAmount?:string; refund?:boolean;
}
export function impactsBalance(product:FinancialProduct|undefined,date:string,included?:boolean){return product?.source!=='okaname'&&(!product?.balanceReferenceDate||date>product.balanceReferenceDate||date===product.balanceReferenceDate&&!included);}
export const isMovementProduct = (product: FinancialProduct, kind: MovementKind, currency:Currency='CLP') => product.active && isSupportedProduct(product) && ((spendable(product) && product.availableBalance?.currency === currency) || ((kind === 'expense' && product.type === 'credit-card' || (kind === 'expense' || kind === 'transfer') && product.type === 'credit-line') && product.creditBalances.some(b => b.currency === currency)));
export const movementSources = (data: FinancialData, kind: MovementKind) => data.products.filter(p => isMovementProduct(p,kind));
export const movementDestinations = (data: FinancialData, sourceId: string) => data.products.filter(p => p.id !== sourceId && isMovementProduct(p,'expense'));
// Suggest only a linked overdraft, up to the reported remaining credit in the line.
export function suggestedOverdraftTransfer(data:FinancialData, sourceId:string) {
  const line=data.products.find(p=>p.id===sourceId&&p.type==='credit-line'&&isMovementProduct(p,'transfer'));
  const account=data.products.find(p=>p.id===line?.linkedDepositAccountId&&p.type==='depositary'&&isMovementProduct(p,'income'));
  const amount=Math.min(Math.max(0,-(account?.availableBalance?.minor??0)),line?.creditBalances.find(b=>b.currency==='CLP')?.availableMinor??0);
  return account&&amount>0?{destinationId:account.id,amount}:undefined;
}
export function defaultMovementProduct(data: FinancialData, kind: MovementKind, initialId?: string) {
  const eligible = movementSources(data,kind);
  return eligible.find(p => p.id === initialId)?.id ?? eligible.find(p => p.id === data.defaultMovementProductId)?.id ?? eligible.find(p => p.type === 'cash')?.id ?? eligible[0]?.id ?? '';
}
export function newMovementDraft(data: FinancialData, initialId?: string): MovementDraft {
  return { kind:'expense', productId:defaultMovementProduct(data,'expense',initialId), toId:'', amount:'', name:'', date:moneyDate(), category:'', note:'' };
}
export function setDefaultMovementProduct(data: FinancialData, productId: string): FinancialData {
  if (!movementSources(data,'expense').some(p => p.id === productId)) throw new Error('Selecciona un producto activo compatible con gastos en CLP.');
  return { ...data, defaultMovementProductId:productId };
}
export function groupMovementsByDate(transactions: Transaction[]) {
  const groups = new Map<string,Transaction[]>();
  for (const t of [...transactions].sort((a,b)=>b.date.localeCompare(a.date))) {
    const group = groups.get(t.date) ?? [];
    group.push(t); groups.set(t.date,group);
  }
  return Array.from(groups, ([date,records])=>({date,records}));
}
export const movementKindLabel: Record<TransactionKind,string> = {expense:'Gasto',income:'Ingreso',transfer:'Transferencia', 'card-payment':'Pago de crédito',unclassified:'Bancario sin clasificar'};

export interface MovementEdit {
  name: string;
  note?: string;
  categoryId?: string;
  financial?: { date:string; minor:number; kind:MovementKind; productId:string; destinationId?:string };
  updateCommitmentLink?: boolean;
  commitmentLink?: CommitmentLink;
  classifyAs?: 'expense' | 'income';
}

/** Imported financial facts and unpaired/internal or installment records cannot be rebooked manually. */
export function movementEditContext(data:FinancialData,t:Transaction) {
  const internal=isInternalTransfer(t);
  const counterpart=internal?data.transactions.find(m=>m.id===t.counterpartId&&m.counterpartId===t.id):undefined;
  const paired=!!(counterpart&&counterpart.id!==t.id&&counterpart.kind===t.kind&&counterpart.amount.currency===t.amount.currency&&Number.isSafeInteger(t.amount.minor)&&t.amount.minor!==0&&counterpart.amount.minor===-t.amount.minor&&counterpart.productId!==t.productId);
  const source=internal&&t.amount.minor>0&&paired?counterpart!:t;
  const destination=paired?(source.id===t.id?counterpart:t):undefined;
  const financialEditable=t.source==='manual'&&!t.okanameKey&&!t.installments&&!t.installmentPlan&&(!internal?['expense','income'].includes(t.kind):paired&&counterpart?.source==='manual'&&!counterpart.okanameKey&&!counterpart.installments);
  return {internal,source,destination,financialEditable};
}

export function movementAmountInput(minor:number,currency:Currency) {
  const digits=Math.log10(currencyFactors[currency]);
  const absolute=String(Math.abs(minor)).padStart(digits+1,'0');
  return digits?absolute.slice(0,-digits)+'.'+absolute.slice(-digits):absolute;
}

export function parseMovementMinor(input:string,currency:Currency) {
  const digits=Math.log10(currencyFactors[currency]);
  const text=currency==='CLP'?clpInputDigits(input):input.trim().replace(',','.');
  const match=text?.match(/^(\d+)(?:\.(\d+))?$/);
  if(!match||((match[2]?.length??0)>digits)) return NaN;
  const result=Number(match[1]+(match[2]??'').padEnd(digits,'0'));
  return Number.isSafeInteger(result)&&result>0?result:NaN;
}

/** Build a replacement set, leaving original facts and linked record IDs intact. */
export function buildMovementEdit(data:FinancialData,id:string,edit:MovementEdit) {
  const t=data.transactions.find(m=>m.id===id);
  if(!t)throw new Error('El movimiento no está disponible.');
  const name=edit.name.trim(),note=edit.note?.trim()||undefined;
  if(!name||name.length>90||(note?.length??0)>200)throw new Error('Revisa el nombre y las notas del movimiento.');
  const context=movementEditContext(data,t);
  let before:Transaction[]=[t],after:Transaction[]=[{...t,name,note,categoryId:edit.categoryId||undefined}];
  if(edit.classifyAs){
    if(t.source!=='okaname'||t.kind!=='unclassified'||edit.classifyAs!==(t.amount.minor<0?'expense':'income'))throw new Error('La clasificación no corresponde al movimiento bancario.');
    after=[{...after[0],kind:edit.classifyAs}];
  }
  const financial=edit.financial;
  if(financial){
    if(!context.financialEditable)throw new Error('Los datos financieros originales de este registro no pueden editarse.');
    if(!isCommitmentDate(financial.date)||!Number.isSafeInteger(financial.minor)||financial.minor<=0)throw new Error('Indica una fecha y un monto válidos.');
    const currency=t.amount.currency;
    const source=data.products.find(p=>p.id===financial.productId);
    if(context.internal){
      const target=data.products.find(p=>p.id===financial.destinationId);
      if(financial.kind!=='transfer'||!source||!target||source.id===target.id||!isMovementProduct(source,'transfer',currency)||!isMovementProduct(target,'expense',currency)||!context.destination)throw new Error('Selecciona origen y destino compatibles y distintos.');
      const kind:TransactionKind=target.type==='credit-card'||target.type==='credit-line'?'card-payment':'transfer';
      before=[context.source,context.destination];
      after=[{...context.source,productId:source.id,kind,date:financial.date,amount:{currency,minor:-financial.minor}},
        {...context.destination,productId:target.id,kind,date:financial.date,amount:{currency,minor:financial.minor}}];
      after=after.map(m=>m.id===id?{...m,name,note,categoryId:edit.categoryId||undefined}:m);
    }else{
      if((financial.kind!=='expense'&&financial.kind!=='income')||!source||!isMovementProduct(source,financial.kind,currency))throw new Error('Selecciona un producto compatible con el movimiento.');
      after=[{...after[0],kind:financial.kind,productId:source.id,date:financial.date,amount:{currency,minor:financial.kind==='expense'?-financial.minor:financial.minor}}];
    }
  }
  if(edit.updateCommitmentLink)after=after.map(m=>m.id===id?{...m,commitmentLink:edit.commitmentLink}:m);
  for(const m of after){
    if(m.kind==='unclassified'){
      if(m.categoryId)throw new Error('Clasifica el movimiento bancario antes de asignarle una categoría.');
    }else if(!isAssignableCategory(data.categories,m.categoryId,m.kind==='card-payment'?'transfer':m.kind))throw new Error('Selecciona una subcategoría compatible con el movimiento.');
    if(m.commitmentLink){
      const l=m.commitmentLink,c=data.commitments.find(c=>c.id===l.commitmentId);
      if(!c||c.currency!==m.amount.currency||m.kind!==((c.direction==='payable')!==l.refund?'expense':'income')||!Number.isSafeInteger(l.minor)||l.minor<=0||l.minor>Math.abs(m.amount.minor))throw new Error('El vínculo no es compatible con el movimiento.');
    }
  }
  return {before,after};
}
