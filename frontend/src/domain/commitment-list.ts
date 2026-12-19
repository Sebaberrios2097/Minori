import type { Category, Commitment, DueItem, Transaction } from './models.ts';
import { commitmentItemsThrough, futureCommitmentItems, commitmentMonthEnd } from './commitments.ts';

export const ALL_COMMITMENTS=':all';
export const UNCATEGORIZED_COMMITMENTS=':uncategorized';
export type CommitmentStatusFilter='all'|'pending'|'settled'|'excess';
export type CommitmentListRow={commitment:Commitment;category?:Category;subcategory?:Category;items:DueItem[];next?:DueItem;nextFuture?:DueItem;pending:number;total:number;paid:number;excess:number;activeSubscription:boolean};

export function commitmentListRows(commitments:readonly Commitment[],categories:readonly Category[],transactions:readonly Transaction[],today:string):CommitmentListRow[]{
  const byId=new Map(categories.map(c=>[c.id,c]));
  const net=new Map<string,number>();
  for(const t of transactions){
    const link=t.commitmentLink;if(!link)continue;
    net.set(link.commitmentId,(net.get(link.commitmentId)??0)+(link.refund?-1:1)*link.minor);
  }
  return commitments.map(commitment=>{
    const assigned=commitment.categoryId?byId.get(commitment.categoryId):undefined;
    const root=assigned?.parentId?byId.get(assigned.parentId):assigned;
    const category=root&&!root.parentId?root:undefined;
    const subcategory=category&&assigned?.parentId===category.id?assigned:undefined;
    const activeSubscription=commitment.schedule?.end.kind==='indefinite'&&!commitment.schedule.end.date;
    const materialized=commitmentItemsThrough(commitment,today);
    const items=activeSubscription?materialized.filter(i=>i.date===null||i.date<=today):materialized;
    const total=items.reduce((sum,i)=>sum+i.amountMinor,0);
    const pending=items.reduce((sum,i)=>sum+Math.max(0,i.amountMinor-i.paidMinor),0);
    const excess=Math.max(0,(net.get(commitment.id)??0)-materialized.reduce((sum,i)=>sum+i.amountMinor,0));
    const nextFuture=futureCommitmentItems(commitment,today).sort((a,b)=>a.date!.localeCompare(b.date!))[0];
    const next=items.filter(i=>i.date!==null&&i.paidMinor<i.amountMinor).sort((a,b)=>a.date!.localeCompare(b.date!))[0]??nextFuture;
    return {commitment,category,subcategory,items,next,nextFuture,pending,total,paid:total-pending,excess,activeSubscription};
  });
}
export function filterCommitmentRows(rows:readonly CommitmentListRow[],filters:{direction:'all'|Commitment['direction'];category:string;subcategory:string;status:CommitmentStatusFilter}){
  return rows.filter(row=>(filters.direction==='all'||row.commitment.direction===filters.direction)
    &&(filters.category===ALL_COMMITMENTS||(row.category?.id??UNCATEGORIZED_COMMITMENTS)===filters.category)
    &&(filters.subcategory===ALL_COMMITMENTS||row.subcategory?.id===filters.subcategory)
    &&(filters.status==='all'||(filters.status==='excess'?row.excess>0:filters.status==='pending'?row.pending>0||row.activeSubscription:row.pending===0&&!row.activeSubscription&&row.excess===0)));
}
export type CommitmentPeriod='month'|'overdue'|'undated'|'upcoming';
export type CommitmentPeriodRow=CommitmentListRow&{period:CommitmentPeriod;periodItems:DueItem[]};

/** One card per plan; monthly obligations take precedence over past and future periods. */
export function partitionCommitmentRows(rows:readonly CommitmentListRow[],month:string){
  const end=commitmentMonthEnd(month),start=month+'-01';
  const sections:{period:CommitmentPeriod;rows:CommitmentPeriodRow[]}[]=(['month','overdue','undated','upcoming'] as const).map(period=>({period,rows:[]}));
  for(const row of rows){
    const items=commitmentItemsThrough(row.commitment,end);
    const monthly=items.filter(i=>i.date!==null&&i.date>=start&&i.date<=end);
    const earlier=items.filter(i=>i.date!==null&&i.date<start&&i.paidMinor<i.amountMinor);
    const undated=items.filter(i=>i.date===null);
    const future=futureCommitmentItems(row.commitment,end).sort((a,b)=>a.date!.localeCompare(b.date!));
    const period:CommitmentPeriod|undefined=monthly.length?'month':earlier.length?'overdue':undated.length?'undated':future.length?'upcoming':row.excess>0?'overdue':undefined;
    if(!period)continue;
    const periodItems=period==='month'?monthly:period==='overdue'?earlier:period==='undated'?undated:future.slice(0,1);
    sections.find(s=>s.period===period)!.rows.push({...row,period,periodItems});
  }
  return sections.map(s=>({...s,rows:s.rows.sort((a,b)=>(a.periodItems[0]?.date??'').localeCompare(b.periodItems[0]?.date??'')||a.commitment.name.localeCompare(b.commitment.name,'es-CL'))}));
}
type Subgroup<T extends CommitmentListRow>={subcategory?:Category;rows:T[]};
export function groupCommitmentRows<T extends CommitmentListRow>(rows:readonly T[]){
  const groups=new Map<string,{category?:Category;subgroups:Map<string,Subgroup<T>>}>();
  for(const row of rows){
    const key=row.category?.id??UNCATEGORIZED_COMMITMENTS;
    const group=groups.get(key)??{category:row.category,subgroups:new Map<string,Subgroup<T>>()};
    const subkey=row.subcategory?.id??UNCATEGORIZED_COMMITMENTS;
    const sub=group.subgroups.get(subkey)??{subcategory:row.subcategory,rows:[]};
    sub.rows.push(row);group.subgroups.set(subkey,sub);groups.set(key,group);
  }
  const order=(a?:Category,b?:Category)=>a&&b?a.name.localeCompare(b.name,'es-CL'):a?-1:b?1:0;
  return [...groups.values()].sort((a,b)=>order(a.category,b.category)).map(group=>({category:group.category,subgroups:[...group.subgroups.values()].sort((a,b)=>order(a.subcategory,b.subcategory))}));
}
