import type { FinancialProduct } from './models.ts';
import { isCommitmentDate } from './commitments.ts';
import { addMonths, moneyDate } from './finance.ts';

export const isMonthlyDay=(day:unknown):day is number=>typeof day==='number'&&Number.isInteger(day)&&day>=1&&day<=31;
export const hasCardSchedule=(p:FinancialProduct)=>p.type==='credit-card'&&isMonthlyDay(p.billingDay);

export function monthlyDate(month:string,day:number):string {
  const following=addMonths(month,1);
  const lastDay=new Date(new Date(following+'-01T00:00:00Z').getTime()-86400000).getUTCDate();
  return month+'-'+String(Math.min(day,lastDay)).padStart(2,'0');
}

export function shiftDate(date:string,days:number):string {
  return new Date(new Date(date+'T00:00:00Z').getTime()+days*86400000).toISOString().slice(0,10);
}
// Base national calendar: fixed dates plus published movable dates for 2026/2027.
// This is an estimate, not a bank settlement guarantee.
const fixedHolidays=new Set(['01-01','05-01','05-21','07-16','08-15','09-18','09-19','11-01','12-08','12-25','12-31']);
const movableHolidays=new Set(['2026-04-03','2026-04-04','2026-06-21','2026-06-29','2026-10-12','2026-10-31','2027-03-26','2027-03-27','2027-06-21','2027-06-28','2027-09-17','2027-10-11','2027-10-31']);
export function nextBusinessDate(date:string):string {
  while([0,6].includes(new Date(date+'T00:00:00Z').getUTCDay())||fixedHolidays.has(date.slice(5))||movableHolidays.has(date))date=shiftDate(date,1);
  return date;
}
function closingForMonth(p:FinancialProduct,month:string):string {
  const reportedMonth=(date:string|undefined)=>{
    if(!date)return undefined;
    const reported=date.slice(0,7),prior=addMonths(reported,-1);
    if(p.billingMode==='business'&&isMonthlyDay(p.billingDay)&&nextBusinessDate(monthlyDate(prior,p.billingDay))===date)return prior;
    return reported;
  };
  if(p.lastBillingDate&&reportedMonth(p.lastBillingDate)===month)return p.lastBillingDate;
  if(p.nextBillingDate&&reportedMonth(p.nextBillingDate)===month)return p.nextBillingDate;
  const date=monthlyDate(month,p.billingDay!);
  return p.billingMode==='business'?nextBusinessDate(date):date;
}
export function scheduledPayment(product:FinancialProduct,closingDate:string):string|undefined {
  if(!isCommitmentDate(closingDate))return;
  if(product.nextBillingDate===closingDate&&isCommitmentDate(product.nextPaymentDueDate))return product.nextPaymentDueDate;
  if(!isMonthlyDay(product.paymentDay))return;
  let month=closingDate.slice(0,7);
  if(product.billingMode==='business'&&isMonthlyDay(product.billingDay)){const prior=addMonths(month,-1);if(nextBusinessDate(monthlyDate(prior,product.billingDay))===closingDate)month=prior;}
  const offset=product.paymentDay! < (product.billingDay??Number(closingDate.slice(-2))) ? 1 : 0;
  const nominal=monthlyDate(addMonths(month,offset),product.paymentDay!);
  const date=product.paymentMode==='business'?nextBusinessDate(nominal):nominal;
  // A reported exceptional closing date can be later than the nominal payment.
  return date>=closingDate?date:undefined;
}

export interface BillingCycle {start:string;end:string;closingDate:string}

/** A closing day begins the next cycle. A confirmed close supersedes that month's nominal boundary. */
export function scheduledCycle(product:FinancialProduct,date:string):BillingCycle|undefined {
  if(!hasCardSchedule(product)||!isCommitmentDate(date))return;
  const actual=isCommitmentDate(product.lastBillingDate)?product.lastBillingDate:undefined;
  const inclusive=product.billingMode==='variable';
  if(actual&&(inclusive?date<=actual:date<actual))return;
  const month=date.slice(0,7);
  // Scan neighboring nominal months: a business-day shift may cross a month boundary.
  const closes=[...new Set(Array.from({length:6},(_,i)=>closingForMonth(product,addMonths(month,i-3))))].sort();
  const closingDate=closes.find(c=>inclusive?c>=date:c>date);
  if(!closingDate)return;
  const previous=closes.filter(c=>c<closingDate).at(-1);
  if(!previous)return;
  const anchor=actual&&actual>previous?actual:previous;
  const start=inclusive?shiftDate(anchor,1):anchor;
  if(date<start)return;
  const end=inclusive?closingDate:shiftDate(closingDate,-1);
  return {start,end,closingDate};
}

/** Upcoming date for display; legacy dates remain reported until the schedule is configured. */
export function upcomingCardClose(product:FinancialProduct,today=moneyDate()):{date:string;estimated:boolean}|undefined {
  if(hasCardSchedule(product)){
    const reference=isCommitmentDate(product.lastBillingDate)&&product.lastBillingDate>today?product.lastBillingDate:today;
    const cycle=scheduledCycle(product,product.billingMode==='variable'&&reference===product.lastBillingDate?shiftDate(reference,1):reference);
    return cycle?{date:cycle.closingDate,estimated:cycle.closingDate!==product.nextBillingDate}:undefined;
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
