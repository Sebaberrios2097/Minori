import test from 'node:test';
import assert from 'node:assert/strict';
import { commitmentListRows, filterCommitmentRows, groupCommitmentRows, partitionCommitmentRows, ALL_COMMITMENTS, UNCATEGORIZED_COMMITMENTS } from '../src/domain/commitment-list.ts';

const categories=[{id:'home',name:'Hogar',color:'#663399'},{id:'rent',parentId:'home',name:'Arriendo',color:'#993366'},{id:'internet',parentId:'home',name:'Internet',color:'#334499'},{id:'work',name:'Trabajo',color:'#006633'},{id:'salary',parentId:'work',name:'Sueldo',color:'#44AA66'}];
const c=(id,categoryId,date,paidMinor=0,direction='payable')=>({id,name:id,categoryId,direction,currency:'CLP',type:'balance',dueItems:[{id:id+'-due',date,amountMinor:10000,paidMinor}]});
const commitments=[c('past','rent','2026-11-10'),c('future','rent','2027-01-05'),c('settled','internet','2026-12-01',10000),c('none',undefined,null),c('receive','salary','2027-01-08',0,'receivable')];
const filters={direction:'all',category:ALL_COMMITMENTS,subcategory:ALL_COMMITMENTS,status:'all'};
test('agrupa exactamente una vez por categoría y subcategoría sin depender del mes',()=>{
  const rows=commitmentListRows(commitments,categories,[],'2026-12-19');
  const groups=groupCommitmentRows(rows);
  assert.equal(groups.length,3);
  assert.deepEqual(groups[0].subgroups[0].rows.map(r=>r.commitment.id),['past','future']);
  assert.equal(groups[0].category.color,'#663399');
  assert.equal(groups[0].subgroups[0].subcategory.color,'#993366');
  assert.equal(groups.flatMap(g=>g.subgroups.flatMap(s=>s.rows)).length,commitments.length);
  assert.equal(rows.find(r=>r.commitment.id==='future').next.date,'2027-01-05');
});
test('combina filtros de categoría, subcategoría, dirección y estado',()=>{
  const rows=commitmentListRows(commitments,categories,[],'2026-12-19');
  const ids=(overrides)=>filterCommitmentRows(rows,{...filters,...overrides}).map(r=>r.commitment.id);
  assert.deepEqual(ids({category:'home',subcategory:'rent',status:'pending'}),['past','future']);
  assert.deepEqual(ids({category:'home',status:'settled'}),['settled']);
  assert.deepEqual(ids({category:UNCATEGORIZED_COMMITMENTS}),['none']);
  assert.deepEqual(ids({direction:'receivable'}),['receive']);
  assert.deepEqual(ids({category:'work',subcategory:'rent'}),[]);
});
test('prioriza el mes, conserva pendientes anteriores y sin fecha, y no duplica planes futuros',()=>{
  const multi={...c('multi','rent','2026-12-02'),type:'installments',dueItems:[{id:'m1',date:'2026-11-02',amountMinor:10000,paidMinor:0},{id:'m2',date:'2026-12-02',amountMinor:10000,paidMinor:2000},{id:'m3',date:'2027-01-02',amountMinor:10000,paidMinor:0}]};
  const historical=c('old-paid','rent','2026-11-01',10000);
  const rows=commitmentListRows([...commitments,multi,historical],categories,[],'2026-12-19');
  const sections=partitionCommitmentRows(rows,'2026-12');
  assert.deepEqual(sections.map(s=>s.period),['month','overdue','undated','upcoming']);
  assert.deepEqual(sections.map(s=>s.rows.map(r=>r.commitment.id)),[['settled','multi'],['past'],['none'],['future','receive']]);
  assert.equal(sections[0].rows[1].periodItems[0].paidMinor,2000);
  assert.ok(partitionCommitmentRows(rows,'2026-11')[0].rows.some(r=>r.commitment.id==='old-paid'));
});
test('calcula vencimientos de suscripción dentro del mes elegido aunque todavía no se materialicen',()=>{
  const sub={...c('sub','internet','2026-12-05',10000),type:'recurring',schedule:{firstDate:'2026-12-05',frequency:{every:1,unit:'month'},end:{kind:'indefinite'}}};
  const [row]=commitmentListRows([sub],categories,[],'2026-12-19');
  const [month]=partitionCommitmentRows([row],'2027-01');
  assert.equal(month.rows[0].periodItems[0].date,'2027-01-05');
  assert.equal(month.rows[0].periodItems[0].paidMinor,0);
});
test('las cuotas finitas suman el saldo total una vez y la suscripción al día muestra próximo pago sin deuda infinita',()=>{
  const finite={...c('plan','rent','2026-11-05'),type:'installments',dueItems:[{id:'p1',date:'2026-11-05',amountMinor:10000,paidMinor:1000},{id:'p2',date:'2027-01-05',amountMinor:10000,paidMinor:0}]};
  const sub={...c('sub','internet','2026-12-05',10000),type:'recurring',schedule:{firstDate:'2026-12-05',frequency:{every:1,unit:'month'},end:{kind:'indefinite'}}};
  const [plan,subscription]=commitmentListRows([finite,sub],categories,[],'2026-12-19');
  assert.equal(plan.pending,19000);assert.equal(plan.nextFuture.date,'2027-01-05');
  assert.equal(subscription.pending,0);assert.equal(subscription.next.date,'2027-01-05');assert.equal(subscription.total,10000);
  const excess=commitmentListRows([c('over','rent',null,10000)],categories,[{commitmentLink:{commitmentId:'over',minor:12000,refund:false}}],'2026-12-19');
  assert.equal(excess[0].excess,2000);
  assert.equal(filterCommitmentRows(excess,{...filters,status:'excess'}).length,1);
});
