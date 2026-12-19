import test from 'node:test';
import assert from 'node:assert/strict';
import { availableWithCreditLines, summarizeMonth } from '../src/domain/finance.ts';
import { movementSources, movementDestinations, suggestedOverdraftTransfer, buildMovementEdit } from '../src/domain/movements.ts';

const deposit={id:'deposit',name:'Cuenta ficticia',type:'depositary',active:true,availableBalance:{currency:'CLP',minor:-40000},creditBalances:[]};
const line={id:'line',name:'Línea ficticia',type:'credit-line',active:true,linkedDepositAccountId:'deposit',creditBalances:[{currency:'CLP',limitMinor:50000,usedMinor:0,availableMinor:50000}]};
const card={...line,id:'card',type:'credit-card',linkedDepositAccountId:undefined};
const data={products:[deposit,line,card],transactions:[],categories:[],commitments:[],instruments:[]};
test('la línea puede originar transferencias y pagos, no ingresos; la tarjeta no puede originarlos',()=>{
  assert.deepEqual(movementSources(data,'transfer').map(p=>p.id),['deposit','line']);
  assert.deepEqual(movementSources(data,'income').map(p=>p.id),['deposit']);
  assert.deepEqual(movementDestinations(data,'line').map(p=>p.id),['deposit','card']);
  assert.deepEqual(suggestedOverdraftTransfer(data,'line'),{destinationId:'deposit',amount:40000});
  assert.equal(suggestedOverdraftTransfer(data,'card'),undefined);
  assert.deepEqual(suggestedOverdraftTransfer({...data,products:[deposit,{...line,creditBalances:[{currency:'CLP',limitMinor:50000,usedMinor:30000,availableMinor:20000}]}]},'line'),{destinationId:'deposit',amount:20000});
});
test('la regularización no vuelve a descontar el sobregiro ni cuenta como ingreso o gasto',()=>{
  const a={id:'a',productId:'line',kind:'transfer',amount:{currency:'CLP',minor:-40000},counterpartId:'b',date:'2026-12-19',name:'Regularización',source:'manual'};
  const b={...a,id:'b',productId:'deposit',amount:{currency:'CLP',minor:40000},counterpartId:'a'};
  const after={...data,products:[{...deposit,availableBalance:{currency:'CLP',minor:0}},{...line,creditBalances:[{currency:'CLP',limitMinor:50000,usedMinor:40000,availableMinor:10000}]},card],transactions:[a,b]};
  assert.equal(availableWithCreditLines(data).total,10000);
  assert.equal(availableWithCreditLines(after).total,10000);
  assert.equal(availableWithCreditLines(after).reserved,0);
  assert.equal(suggestedOverdraftTransfer(after,'line'),undefined);
  assert.equal(summarizeMonth(after,'2026-12').spent,0);
  assert.equal(summarizeMonth(after,'2026-12').earned,0);
  const edit=buildMovementEdit(after,'b',{name:'Regularización',financial:{kind:'transfer',productId:'line',destinationId:'deposit',date:'2026-12-19',minor:30000}});
  assert.deepEqual(edit.after.map(t=>t.amount.minor),[-30000,30000]);
});
