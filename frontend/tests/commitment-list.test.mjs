import test from 'node:test';
import assert from 'node:assert/strict';
import { commitmentListRows, filterCommitmentRows, groupCommitmentRows, ALL_COMMITMENTS, UNCATEGORIZED_COMMITMENTS } from '../src/domain/commitment-list.ts';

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
