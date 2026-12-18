import test from 'node:test';
import assert from 'node:assert/strict';
import { seedDemoData } from './support/financial-fixtures.ts';
import { currentAvailable, summarizeMonth, formatMoney, groupFinancialProducts, commitmentItemsForMonth, undatedCommitmentItems, pendingCommitmentAmount } from '../src/domain/finance.ts';
import { defaultMovementProduct, groupMovementsByDate, movementSources, movementDestinations, newMovementDraft, setDefaultMovementProduct } from '../src/domain/movements.ts';
import { commitmentDates, commitmentSchedulePreview, frequencyLabel, MAX_COMMITMENT_OCCURRENCES } from '../src/domain/commitments.ts';
import { applyTransactions, createFinancialRepository, ensureDefaultCash } from '../src/data/repository.ts';

const keyValue = new Map();
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: k => keyValue.get(k) ?? null, setItem: (k, v) => keyValue.set(k, v), removeItem: k => keyValue.delete(k) } });
const demoRepository = createFinancialRepository(() => sessionStorage, id => ensureDefaultCash(seedDemoData(id), id), "test:demo:");
const tx = (id, productId, minor, kind) => ({ id, productId, name: 'Prueba', description: 'Ficticio', amount: { minor, currency: 'CLP' }, date: '2026-12-17', source: 'manual', kind });

test('dinero disponible excluye cupos y medios de débito', () => {
  const alex = seedDemoData('demo-alex');
  assert.equal(currentAvailable(alex), 785000);
  assert.equal(alex.instruments[0].productId, 'bank');
  assert.equal(alex.products.find(p => p.id === 'credit').creditBalances.length, 2);
  assert.equal(currentAvailable(seedDemoData('demo-sofia')), 420000);
});
test('pendientes mensuales independientes de cuotas futuras', () => {
  const data = seedDemoData('demo-alex');
  const month = summarizeMonth(data, '2026-12');
  assert.equal(month.payable, 125000); assert.equal(month.receivable, 60000);
  assert.equal(summarizeMonth(data, '2027-01').payable, 140000);
});
test('transferencia no modifica el gasto ni el ingreso ni el total líquido', () => {
  const original = seedDemoData('demo-alex'); const before = summarizeMonth(original, '2026-12');
  const next = applyTransactions(original, [tx('a','bank',-20000,'transfer'),tx('b','wallet',20000,'transfer')]);
  assert.equal(currentAvailable(next), currentAvailable(original));
  assert.equal(next.products.find(p => p.id === 'bank').availableBalance.minor, 628350);
  assert.equal(summarizeMonth(next, '2026-12').spent, before.spent);
  assert.equal(summarizeMonth(next, '2026-12').earned, before.earned);
});
test('pago de tarjeta reduce deuda sin contar otro gasto', () => {
  const original = seedDemoData('demo-alex'); const next = applyTransactions(original, [tx('p1','bank',-10000,'card-payment'),tx('p2','credit',10000,'card-payment')]);
  assert.equal(currentAvailable(next), 775000);
  assert.equal(next.products.find(p => p.id === 'credit').creditBalances[0].usedMinor, 415000);
  assert.equal(summarizeMonth(next, '2026-12').spent, summarizeMonth(original, '2026-12').spent);
});
test('se rechaza una operación incompleta sin cambiar los productos originales', () => {
  const data = seedDemoData('demo-alex'); const snapshot = structuredClone(data);
  assert.throws(() => applyTransactions(data, [tx('a','bank',-20000,'transfer'),tx('b','unknown',20000,'transfer')]));
  assert.deepEqual(data, snapshot);
  assert.throws(() => applyTransactions(data, [tx('c','bank',-0.5,'expense')]));
});
test('aislamiento de conjuntos ficticios por perfil y restablecimiento individual', () => {
  const a = demoRepository.load('demo-alex'); const b = demoRepository.load('demo-sofia');
  demoRepository.save('demo-alex', applyTransactions(a, [tx('new','bank',-5000,'expense')]));
  assert.equal(currentAvailable(demoRepository.load('demo-alex')), 780000);
  assert.deepEqual(demoRepository.load('demo-sofia'), b);
  demoRepository.reset('demo-alex'); assert.deepEqual(demoRepository.load('demo-alex'), a);
});
test('formateo de unidades menores de moneda', () => {
  assert.match(formatMoney({ minor: 785000, currency: 'CLP' }), /785\.000/);
  assert.match(formatMoney({ minor: 1633, currency: 'USD' }), /16,33/);
  assert.match(formatMoney({ minor: 12345678, currency: 'CLF' }), /1\.234,5678 UF/);
});

test('un perfil nuevo comienza solo con su efectivo base de cero pesos', () => {
  const data = demoRepository.load('new-user');
  assert.equal(data.products.length, 1);
  assert.equal(data.transactions.length, 0);
  const [cash] = data.products;
  assert.equal(cash.type, 'cash');
  assert.equal(cash.name, 'Efectivo');
  assert.deepEqual(cash.availableBalance, { currency: 'CLP', minor: 0 });
  assert.equal(cash.active, true);
  assert.equal(cash.systemManaged, true);
  assert.equal(ensureDefaultCash(data, 'new-user'), data);
  assert.notEqual(demoRepository.load('another-user').products[0].id, cash.id);
});

test('regularizar efectivo anterior conserva saldo e identificador', () => {
  const data = seedDemoData('demo-alex');
  const previous = data.products.find(p => p.type === 'cash');
  const normalized = ensureDefaultCash({ ...data, products: data.products.map(p => p.id === previous.id ? { ...p, active: false, systemManaged: undefined } : p) }, 'demo-alex');
  const cash = normalized.products.find(p => p.type === 'cash');
  assert.equal(cash.id, previous.id);
  assert.deepEqual(cash.availableBalance, previous.availableBalance);
  assert.equal(cash.active, true);
  assert.equal(cash.systemManaged, true);
  assert.equal(normalized.products.filter(p => p.type === 'cash').length, 1);
});

test('no se permite borrar, desactivar, cambiar de tipo ni duplicar el efectivo', () => {
  const userId = 'cash-protection-test';
  const data = demoRepository.load(userId);
  const [cash] = data.products;
  assert.throws(() => demoRepository.save(userId, { ...data, products: [] }), /efectivo base/);
  for (const changes of [{ active: false }, { type: 'depositary' }, { systemManaged: false }]) {
    assert.throws(() => demoRepository.save(userId, { ...data, products: [{ ...cash, ...changes }] }), /efectivo base/);
  }
  assert.throws(() => demoRepository.save(userId, { ...data, products: [cash, { ...cash, id: 'duplicate' }] }), /efectivo base/);
  assert.deepEqual(demoRepository.load(userId), data);
  demoRepository.save(userId, applyTransactions(data, [tx('income', cash.id, 5000, 'income')]));
  assert.equal(currentAvailable(demoRepository.load(userId)), 5000);
  demoRepository.reset(userId);
});

test('efectivo permanece separado de cuentas y tarjetas', () => {
  for (const id of ['demo-alex', 'demo-sofia']) {
    const data = seedDemoData(id);
    const groups = groupFinancialProducts(data.products);
    assert.ok(groups.accounts.every(p => p.type === 'depositary'));
    assert.ok(groups.creditCards.every(p => p.type === 'credit-card'));
    assert.ok(groups.creditLines.every(p => p.type === 'credit-line'));
    assert.equal(groups.cash.length, 1);
    assert.equal(groups.cash[0].systemManaged, true);
    assert.equal(groups.cash[0].availableBalance.minor, id === 'demo-alex' ? 34000 : 45000);
    assert.equal(Object.values(groups).flat().length, data.products.filter(p => p.active).length);
  }
});

test('el repositorio impide asignar una categoría principal a movimientos y compromisos', () => {
  const data=seedDemoData('demo-alex');
  const movement={...tx('invalid','bank',-1000,'expense'),categoryId:'home'};
  assert.throws(()=>applyTransactions(data,[movement]),/subcategoría/);
  assert.throws(()=>demoRepository.save('demo-alex',{...data,transactions:[...data.transactions,movement]},data),/subcategoría/);
  assert.throws(()=>demoRepository.save('demo-alex',{...data,commitments:data.commitments.map(c=>({...c,categoryId:'family'}))},data),/subcategoría/);
  assert.equal(applyTransactions(data,[{...movement,categoryId:'home-rent'}]).transactions[0].categoryId,'home-rent');
});

test('un saldo sin vencimiento permanece pendiente fuera del mes, incluso tras abonos parciales', () => {
  const original=seedDemoData('demo-alex');
  const payable={id:'undated-payable',name:'Saldo de prueba',direction:'payable',currency:'CLP',type:'balance',dueItems:[{id:'undated-1',date:null,amountMinor:80000,paidMinor:30000}]};
  const receivable={id:'undated-receivable',name:'Cobro de prueba',direction:'receivable',currency:'CLP',type:'balance',dueItems:[{id:'undated-2',date:null,amountMinor:50000,paidMinor:10000}]};
  const data={...original,commitments:[...original.commitments,payable,receivable]};
  for(const month of ['2026-11','2026-12','2027-01','2027-12']){
    assert.deepEqual(summarizeMonth(data,month),summarizeMonth(original,month));
    assert.deepEqual(commitmentItemsForMonth(payable.dueItems,month),[]);
    assert.deepEqual(commitmentItemsForMonth(receivable.dueItems,month),[]);
  }
  assert.equal(pendingCommitmentAmount(undatedCommitmentItems(payable.dueItems)),50000);
  assert.equal(pendingCommitmentAmount(undatedCommitmentItems(receivable.dueItems)),40000);
  const settled=[{...payable.dueItems[0],paidMinor:80000}];
  assert.equal(pendingCommitmentAmount(undatedCommitmentItems(settled)),0);
  assert.equal(undatedCommitmentItems(settled).length,1);
});

test('se persiste vencimiento nulo en balances y se rechaza en obligaciones programadas o inválidas', () => {
  const userId='test-undated';
  const original=demoRepository.reset(userId);
  const debt={id:'undated',name:'Compromiso ficticio',direction:'payable',currency:'CLP',type:'balance',dueItems:[{id:'due-no-date',date:null,amountMinor:100000,paidMinor:0}]};
  const next={...original,commitments:[debt]};
  demoRepository.save(userId,next,original);
  assert.deepEqual(demoRepository.load(userId).commitments,[debt]);
  for(const type of ['recurring','installments']) assert.throws(()=>demoRepository.save(userId,{...next,commitments:[{...debt,type}]},next),/requieren un vencimiento/);
  for(const date of ['','2026-02-30','2026-13-01',undefined]) assert.throws(()=>demoRepository.save(userId,{...next,commitments:[{...debt,dueItems:[{...debt.dueItems[0],date}]}]},next),/fecha de vencimiento/);
  demoRepository.reset(userId);
});

test('repeticiones diarias, semanales y semestrales usan los intervalos configurados', () => {
  const schedule=(firstDate,every,unit,count)=>({firstDate,frequency:{every,unit},end:{kind:'count',count}});
  assert.deepEqual(commitmentDates(schedule('2026-12-28',3,'day',3)),['2026-12-28','2026-12-31','2027-01-03']);
  assert.deepEqual(commitmentDates(schedule('2026-12-17',2,'week',3)),['2026-12-17','2026-12-31','2027-01-14']);
  assert.deepEqual(commitmentDates(schedule('2026-12-31',6,'month',3)),['2026-12-31','2027-06-30','2027-12-31']);
  assert.equal(frequencyLabel({every:6,unit:'month'}),'Semestral');
  assert.equal(frequencyLabel({every:3,unit:'week'}),'Cada 3 semanas');
});

test('planes mensuales y anuales recuperan el día original tras meses cortos o años no bisiestos', () => {
  const schedule=(firstDate,every,unit,count)=>({firstDate,frequency:{every,unit},end:{kind:'count',count}});
  assert.deepEqual(commitmentDates(schedule('2027-01-31',1,'month',4)),['2027-01-31','2027-02-28','2027-03-31','2027-04-30']);
  assert.deepEqual(commitmentDates(schedule('2028-01-31',1,'month',3)),['2028-01-31','2028-02-29','2028-03-31']);
  assert.deepEqual(commitmentDates(schedule('2028-02-29',1,'year',5)),['2028-02-29','2029-02-28','2030-02-28','2031-02-28','2032-02-29']);
});

test('el término por fecha es inclusivo sin crear un vencimiento fuera del intervalo', () => {
  const plan={firstDate:'2026-12-10',frequency:{every:2,unit:'week'},end:{kind:'date',date:'2027-01-07'}};
  assert.deepEqual(commitmentDates(plan),['2026-12-10','2026-12-24','2027-01-07']);
  assert.deepEqual(commitmentDates({...plan,end:{kind:'date',date:'2027-01-06'}}),['2026-12-10','2026-12-24']);
  assert.throws(()=>commitmentDates({...plan,end:{kind:'date',date:'2026-12-09'}}),/fecha de término/);
  assert.throws(()=>commitmentDates({...plan,frequency:{every:0,unit:'week'}}),/intervalo/);
  assert.throws(()=>commitmentDates({...plan,firstDate:'2026-02-30'}),/primer vencimiento/);
  assert.throws(()=>commitmentDates({...plan,end:{kind:'count',count:MAX_COMMITMENT_OCCURRENCES+1}}),/cantidad/);
  assert.throws(()=>commitmentDates({...plan,frequency:{every:1,unit:'day'},end:{kind:'date',date:'2035-12-31'}}),/máximo/);
  assert.throws(()=>commitmentSchedulePreview(plan,Number.MAX_SAFE_INTEGER),/importe total/);
});

test('cada vencimiento se persiste una vez y las proyecciones suman varios pagos en el mismo mes', () => {
  const userId='test-schedule';
  const original=demoRepository.reset(userId);
  const schedule={firstDate:'2026-12-17',frequency:{every:2,unit:'week'},end:{kind:'count',count:4}};
  const {dates,totalMinor}=commitmentSchedulePreview(schedule,20000);
  assert.equal(totalMinor,80000);
  const commitment={id:'test-recurring',name:'Plan ficticio',type:'installments',direction:'payable',currency:'CLP',schedule,dueItems:dates.map((date,i)=>({id:'due-'+i,date,amountMinor:20000,paidMinor:i===0?5000:0}))};
  const next={...original,commitments:[commitment]};
  demoRepository.save(userId,next,original);
  const loaded=demoRepository.load(userId);
  assert.deepEqual(loaded.commitments,[commitment]);
  assert.equal(summarizeMonth(loaded,'2026-12').payable,35000);
  assert.equal(summarizeMonth(loaded,'2027-01').payable,40000);
  assert.equal(summarizeMonth(loaded,'2027-02').payable,0);
  assert.equal(pendingCommitmentAmount(commitment.dueItems),75000);
  assert.throws(()=>demoRepository.save(userId,{...next,commitments:[{...commitment,dueItems:commitment.dueItems.slice(1)}]},next),/no coinciden/);
  assert.throws(()=>demoRepository.save(userId,{...next,commitments:[{...commitment,type:'balance'}]},next),/saldo único/);
  assert.equal(currentAvailable(loaded),currentAvailable(original));
  assert.deepEqual(loaded.transactions, original.transactions);
  demoRepository.reset(userId);
});

test('el producto predeterminado se persiste por propietario y respeta la compatibilidad del movimiento', () => {
  const data=demoRepository.reset('demo-alex'),other=demoRepository.reset('demo-sofia');
  const credit=data.products.find(p=>p.type==='credit-card');
  const next=setDefaultMovementProduct(data,credit.id);
  demoRepository.save('demo-alex',next,data);
  const loaded=demoRepository.load('demo-alex');
  assert.equal(defaultMovementProduct(loaded,'expense'),credit.id);
  assert.equal(newMovementDraft(loaded).productId,credit.id);
  assert.notEqual(defaultMovementProduct(loaded,'income'),credit.id);
  assert.notEqual(defaultMovementProduct(loaded,'transfer'),credit.id);
  assert.equal(demoRepository.load('demo-sofia').defaultMovementProductId,other.defaultMovementProductId);
  assert.equal(newMovementDraft(loaded,'bank').productId,'bank');
  assert.ok(!movementSources(loaded,'income').some(p=>p.id===credit.id));
  assert.ok(movementDestinations(loaded,'bank').some(p=>p.id===credit.id));
  assert.ok(!movementDestinations(loaded,'bank').some(p=>p.id==='bank'));
  assert.throws(()=>setDefaultMovementProduct(loaded,'unknown'),/compatible/);
  assert.throws(()=>demoRepository.save('demo-alex',{...loaded,defaultMovementProductId:'unknown'},loaded),/compatible/);
  assert.equal(currentAvailable(loaded),currentAvailable(data));
  assert.deepEqual(loaded.transactions,data.transactions);
  demoRepository.reset('demo-alex');demoRepository.reset('demo-sofia');
});

test('agrupar movimientos por fecha conserva todos los registros y no muta la lista', () => {
  const data=seedDemoData('demo-alex');
  const input=[...data.transactions];
  const groups=groupMovementsByDate(input);
  assert.equal(groups.flatMap(g=>g.records).length,input.length);
  assert.deepEqual(groups.map(g=>g.date),[...new Set(input.map(t=>t.date))].sort().reverse());
  assert.ok(groups.every(g=>g.records.every(t=>t.date===g.date)));
  assert.deepEqual(input,data.transactions);
});
