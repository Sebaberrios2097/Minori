import type { Currency, FinancialData, FinancialProduct } from './models.ts';
import { isCommitmentDate } from './commitments.ts';
import { addMonths, moneyDate } from './finance.ts';
import { isCreditCard } from './card-statements.ts';
import { hasCardSchedule, scheduledCycle, scheduledPayment, type BillingCycle } from './card-schedule.ts';

const monthNumber=(date:string)=>Number(date.slice(0,4))*12+Number(date.slice(5,7))-1;
const safeMinor=(value:bigint)=>value<=BigInt(Number.MAX_SAFE_INTEGER)?Number(value):null;

/** Reuse the previous payment day and offset only for consecutive monthly closes. */
export function expectedCardPayment(product:FinancialProduct,today=moneyDate()):{date:string;estimated:boolean}|undefined {
  if(hasCardSchedule(product)){
    const cycle=scheduledCycle(product,today);
    const date=cycle&&scheduledPayment(product,cycle.closingDate);
    return date?{date,estimated:true}:undefined;
  }
  const {lastBillingDate:last,nextBillingDate:next,paymentDueDate:previous,nextPaymentDueDate:reported}=product;
  if(!isCommitmentDate(last)||!isCommitmentDate(next)||next<=last)return;
  if(isCommitmentDate(reported)&&reported>=next)return {date:reported,estimated:false};
  if(!isCommitmentDate(previous)||previous<last||monthNumber(next)-monthNumber(last)!==1)return;
  const offset=monthNumber(previous)-monthNumber(last);
  if(offset<0||offset>1)return;
  const target=addMonths(next.slice(0,7),offset);
  const following=addMonths(target,1);
  const end=new Date(new Date(following+'-01T00:00:00Z').getTime()-86400000).getUTCDate();
  const date=target+'-'+String(Math.min(end,Number(previous.slice(-2)))).padStart(2,'0');
  if(isCommitmentDate(date)&&date>=next)return {date,estimated:true};
}

export interface CardCycleEstimate {
  product:FinancialProduct;
  cycle?:BillingCycle;
  payment?:ReturnType<typeof expectedCardPayment>;
  amounts:{currency:Currency;minor:number|null}[];
  purchaseCount:number;
  skippedInstallments:number;
}

/** Current cycle plus estimated closes payable this month or later. Never register statements. */
export function cardCycleEstimates(data:FinancialData,today=moneyDate()):CardCycleEstimate[] {
  return data.products.filter(isCreditCard).flatMap<CardCycleEstimate>(product=>{
    if(hasCardSchedule(product)){
      const current=scheduledCycle(product,today);
      const groups=new Map<string,{cycle:BillingCycle;payment?:CardCycleEstimate['payment'];amounts:Map<Currency,bigint>;purchaseCount:number;skippedInstallments:number}>();
      function getGroup(cycle:BillingCycle){
        const date=scheduledPayment(product,cycle.closingDate);
        const existing=groups.get(cycle.closingDate);
        if(existing)return existing;
        if(cycle.closingDate!==current?.closingDate&&(!date||date.slice(0,7)<today.slice(0,7)))return;
        const item={cycle,payment:date?{date,estimated:true}:undefined,amounts:new Map<Currency,bigint>(),purchaseCount:0,skippedInstallments:0};
        groups.set(cycle.closingDate,item);
        return item;
      }
      if(current)getGroup(current);
      for(const t of data.transactions){
        if(t.productId!==product.id||t.kind!=='expense'||t.billingStatus==='billed'||!Number.isSafeInteger(t.amount.minor)||t.amount.minor>=0||!isCommitmentDate(t.date)||t.date>today)continue;
        const date=isCommitmentDate(t.processingDate)?t.processingDate:t.date;
        if(date>today)continue;
        const cycle=scheduledCycle(product,date);
        const group=cycle&&getGroup(cycle);
        if(!group)continue;
        if(t.installments&&t.installments.totalCount>1){group.skippedInstallments++;continue;}
        group.amounts.set(t.amount.currency,(group.amounts.get(t.amount.currency)??0n)-BigInt(t.amount.minor));
        group.purchaseCount++;
      }
      if(!groups.size)return [{product,amounts:[],purchaseCount:0,skippedInstallments:0}];
      return [...groups.values()].sort((a,b)=>a.cycle.closingDate.localeCompare(b.cycle.closingDate)).map(group=>({product,cycle:group.cycle,payment:group.payment,amounts:[...group.amounts].map(([currency,sum])=>({currency,minor:safeMinor(sum)})),purchaseCount:group.purchaseCount,skippedInstallments:group.skippedInstallments}));
    }
    const {lastBillingDate:start,nextBillingDate:closingDate}=product;
    if(!isCommitmentDate(start)||!isCommitmentDate(closingDate)||closingDate<=start)return [{product,amounts:[],purchaseCount:0,skippedInstallments:0}];
    const end=new Date(new Date(closingDate+'T00:00:00Z').getTime()-86400000).toISOString().slice(0,10);
    const amounts=new Map<Currency,bigint>();
    let purchaseCount=0,skippedInstallments=0;
    for(const t of data.transactions){
      if(t.productId!==product.id||t.kind!=='expense'||t.billingStatus==='billed'||!Number.isSafeInteger(t.amount.minor)||t.amount.minor>=0||!isCommitmentDate(t.date)||t.date>today)continue;
      const date=isCommitmentDate(t.processingDate)?t.processingDate:t.date;
      if(date<start||date>=closingDate||date>today)continue;
      if(t.installments&&t.installments.totalCount>1){skippedInstallments++;continue;}
      amounts.set(t.amount.currency,(amounts.get(t.amount.currency)??0n)-BigInt(t.amount.minor));
      purchaseCount++;
    }
    return [{product,cycle:{start,end,closingDate},payment:expectedCardPayment(product,today),amounts:[...amounts].map(([currency,sum])=>({currency,minor:safeMinor(sum)})),purchaseCount,skippedInstallments}];
  });
}

/** Payment month, not purchase/closing month; never mix currencies or double-count closed statements. */
export function estimatedPaymentsForMonth(cycles:CardCycleEstimate[],month:string,currency:Currency,excluded:ReadonlySet<string>=new Set()):number|null {
  let total=0n;
  for(const cycle of cycles){
    if(excluded.has(cycle.product.id)||cycle.payment?.date.slice(0,7)!==month)continue;
    const amount=cycle.amounts.find(a=>a.currency===currency);
    if(amount?.minor===null)return null;
    total+=BigInt(amount?.minor??0);
  }
  return safeMinor(total);
}
