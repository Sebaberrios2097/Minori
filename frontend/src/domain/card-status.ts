import type { FinancialProduct, Transaction } from './models.ts';
import { isCommitmentDate } from './commitments.ts';

export type CardPaymentStatus = 'unknown'|'pending'|'minimum-covered'|'possible-overdue'|'verify'|'confirmed-overdue'|'confirmed-current';
/** Civil date in Chile; no assumed bank cutoff time. */
export function cardStatusDate(now=new Date()):string {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const get=(part:string)=>parts.find(p=>p.type===part)?.value??'';
  return get('year')+'-'+get('month')+'-'+get('day');
}

/** Estimate current payment risk from the last reported statement, not a bank confirmation. */
export function cardPaymentStatus(card:FinancialProduct,transactions:readonly Transaction[],today=cardStatusDate()):CardPaymentStatus {
  if(card.type!=='credit-card')return 'unknown';
  if(card.cardDelinquency==='overdue')return 'confirmed-overdue';
  if(card.cardDelinquency==='current')return 'confirmed-current';
  const close=card.lastBillingDate,due=card.paymentDueDate,amounts=card.statementAmounts??[];
  if(!isCommitmentDate(today)||!isCommitmentDate(close)||!isCommitmentDate(due)||close>today||due<close||!amounts.length)return 'unknown';
  let possible=false,verify=false,unpaid=false;
  for(const amount of amounts){
    const paid=transactions.filter(t=>t.productId===card.id&&t.kind==='card-payment'&&t.amount.currency===amount.currency&&t.amount.minor>0&&isCommitmentDate(t.processingDate??t.date)&&(t.processingDate??t.date)>close&&(t.processingDate??t.date)<=today).reduce((sum,t)=>sum+BigInt(t.amount.minor),0n);
    if(paid>=BigInt(amount.billedMinor))continue;
    if(amount.minimumPaymentMinor===undefined){unpaid=true;verify=true;continue;}
    if(paid<BigInt(amount.minimumPaymentMinor)){unpaid=true;possible=true;}
  }
  if(!unpaid)return 'minimum-covered';
  if(today<=due)return 'pending';
  return possible?'possible-overdue':verify?'verify':'unknown';
}
export const cardPaymentLabels:Record<CardPaymentStatus,string>={
  unknown:'Sin datos de pago',pending:'Pago pendiente','minimum-covered':'Mínimo cubierto (según registros)','possible-overdue':'Posible mora',
  verify:'Verificar pago mínimo','confirmed-overdue':'En mora (informado)','confirmed-current':'Al día (informado)',
};
