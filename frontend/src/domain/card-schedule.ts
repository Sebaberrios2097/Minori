import type { FinancialProduct } from './models.ts';
import { isCommitmentDate } from './commitments.ts';
import { addMonths, moneyDate } from './finance.ts';

export const isMonthlyDay=(day:unknown):day is number=>typeof day==='number'&&Number.isInteger(day)&&day>=1&&day<=31;
export const hasCardSchedule=(p:FinancialProduct)=>p.type==='credit-card'&&isMonthlyDay(p.billingDay)&&isMonthlyDay(p.paymentDay);

export function monthlyDate(month:string,day:number):string {
  const following=addMonths(month,1);
  const lastDay=new Date(new Date(following+'-01T00:00:00Z').getTime()-86400000).getUTCDate();
  return month+'-'+String(Math.min(day,lastDay)).padStart(2,'0');
}

export function scheduledPayment(product:FinancialProduct,closingDate:string):string|undefined {
  if(!hasCardSchedule(product)||!isCommitmentDate(closingDate))return;
  const month=closingDate.slice(0,7);
  const offset=product.paymentDay! < product.billingDay! ? 1 : 0;
  const date=monthlyDate(addMonths(month,offset),product.paymentDay!);
  // A reported exceptional closing date can be later than the nominal payment.
  return date>=closingDate?date:undefined;
}

export interface BillingCycle {start:string;end:string;closingDate:string}

/** A closing day begins the next cycle. A confirmed close supersedes that month's nominal boundary. */
export function scheduledCycle(product:FinancialProduct,date:string):BillingCycle|undefined {
  if(!hasCardSchedule(product)||!isCommitmentDate(date))return;
  const actual=isCommitmentDate(product.lastBillingDate)?product.lastBillingDate:undefined;
  if(actual&&date<actual)return;
  const month=date.slice(0,7);
  let closingMonth=date<monthlyDate(month,product.billingDay!)?month:addMonths(month,1);
  if(actual&&closingMonth<=actual.slice(0,7))closingMonth=addMonths(actual.slice(0,7),1);
  const startMonth=addMonths(closingMonth,-1);
  const start=actual?.slice(0,7)===startMonth?actual:monthlyDate(startMonth,product.billingDay!);
  const closingDate=monthlyDate(closingMonth,product.billingDay!);
  if(date<start||date>=closingDate)return;
  const end=new Date(new Date(closingDate+'T00:00:00Z').getTime()-86400000).toISOString().slice(0,10);
  return {start,end,closingDate};
}

/** Upcoming date for display; legacy dates remain reported until the schedule is configured. */
export function upcomingCardClose(product:FinancialProduct,today=moneyDate()):{date:string;estimated:boolean}|undefined {
  if(hasCardSchedule(product)){
    const reference=isCommitmentDate(product.lastBillingDate)&&product.lastBillingDate>today?product.lastBillingDate:today;
    const cycle=scheduledCycle(product,reference);
    return cycle?{date:cycle.closingDate,estimated:true}:undefined;
  }
  return isCommitmentDate(product.nextBillingDate)?{date:product.nextBillingDate,estimated:false}:undefined;
}

/** Suggest legacy days on edit only; the user confirms them by saving the recurring schedule. */
export function suggestedCardDays(product?:FinancialProduct):{billingDay:string;paymentDay:string}{
  const day=(value:unknown)=>isCommitmentDate(value)?String(Number(value.slice(8))):'';
  const legacy=isCommitmentDate(product?.nextBillingDate);
  return {
    billingDay:isMonthlyDay(product?.billingDay)?String(product.billingDay):legacy?day(product?.nextBillingDate):'',
    paymentDay:isMonthlyDay(product?.paymentDay)?String(product.paymentDay):legacy?day(product?.nextPaymentDueDate)||day(product?.paymentDueDate):'',
  };
}
