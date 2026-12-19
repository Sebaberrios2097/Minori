import test from 'node:test';
import assert from 'node:assert/strict';
import { futureCommitmentItems, commitmentMonthEnd, subscriptionPlanLocked } from '../src/domain/commitments.ts';
import { summarizeMonth } from '../src/domain/finance.ts';

const balance=(date,paidMinor=0)=>({id:'c',type:'balance',direction:'payable',currency:'CLP',dueItems:[{id:'d',date,amountMinor:10000,paidMinor}]});
test('compromiso de enero visible desde diciembre sin alterar el total de diciembre',()=>{
  const c=balance('2027-01-05');
  assert.equal(commitmentMonthEnd('2026-12'),'2026-12-31');
  assert.deepEqual(futureCommitmentItems(c,'2026-12-31'),c.dueItems);
  assert.equal(summarizeMonth({commitments:[c],transactions:[]},'2026-12').payable,0);
  assert.equal(summarizeMonth({commitments:[c],transactions:[]},'2027-01').payable,10000);
  assert.deepEqual(futureCommitmentItems(balance('2027-01-05',10000),'2026-12-31'),[]);
  assert.deepEqual(futureCommitmentItems(balance(null),'2026-12-31'),[]);
});
test('solo el siguiente vencimiento de una suscripción indefinida se anticipa',()=>{
  const c={...balance('2026-12-05'),type:'recurring',schedule:{firstDate:'2026-12-05',frequency:{every:1,unit:'month'},end:{kind:'indefinite'}}};
  assert.equal(futureCommitmentItems(c,'2026-12-31')[0].date,'2027-01-05');
  assert.equal(futureCommitmentItems(c,'2026-12-31').length,1);
  assert.deepEqual(futureCommitmentItems({...c,schedule:{...c.schedule,end:{kind:'indefinite',date:'2026-12-19'}}},'2026-12-31'),[]);
  assert.equal(subscriptionPlanLocked(c,false,'2026-12-19'),true);
  assert.equal(subscriptionPlanLocked(c,false,'2026-11-19'),false);
});
