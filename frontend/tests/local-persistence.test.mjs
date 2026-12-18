import test from 'node:test';
import assert from 'node:assert/strict';
import { ACCOUNT_KEY, SESSION_KEY, DRAFT_VERSION, registerLocal, authenticateLocal, startLocalSession, readLocalSession, clearLocalSession, localAccountInfo, changeLocalAlias, setLocalAnalytics, deleteLocalAccount } from '../src/data/local-accounts.ts';
import { localRepository, apiLocalRepository, createFinancialRepository, applyTransactions, initialFinancialData } from '../src/data/repository.ts';
import { currentAvailable, moneyDate, currentMonth } from '../src/domain/finance.ts';
import { saveCategory } from '../src/domain/categories.ts';
import { benefitsRepository } from '../src/data/benefits-repository.ts';

const makeStorage = () => {
  const records = new Map();
  return { getItem: key => records.get(key) ?? null, setItem: (key, value) => records.set(key, String(value)), removeItem: key => records.delete(key) };
};
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: makeStorage() });
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: makeStorage() });
const fakePassword = 'solo-prueba-2026';
const registration = { email: 'local-alpha@example.test', alias: 'Semilla', password: fakePassword, confirmation: fakePassword, adult: true, terms: true, privacy: true, testOnly: true };

test('alta exige declaración, confirmaciones y perfil mínimo; no guarda contraseñas originales', async () => {
  for (const field of ['adult', 'terms', 'privacy', 'testOnly']) await assert.rejects(registerLocal({ ...registration, [field]: false }));
  await assert.rejects(registerLocal({ ...registration, alias: ' ' }), /alias/);
  await assert.rejects(registerLocal({ ...registration, confirmation: 'diferente' }), /coinciden/);
  await assert.rejects(registerLocal({ ...registration, password: 'short', confirmation: 'short' }), /12/);
  assert.equal(localStorage.getItem(ACCOUNT_KEY), null);
  const a = await registerLocal(registration);
  assert.equal(a.email, registration.email);
  assert.equal(a.name, 'Semilla');
  assert.equal(a.initials, 'S');
  const stored = JSON.parse(localStorage.getItem(ACCOUNT_KEY))[0];
  assert.equal(stored.password.algorithm, 'PBKDF2-SHA256');
  assert.equal(stored.password.iterations, 600000);
  assert.match(stored.password.hash, /^[0-9a-f]{64}$/);
  assert.match(stored.password.salt, /^[0-9a-f]{32}$/);
  assert.ok(!JSON.stringify(stored).includes(fakePassword));
  assert.equal(stored.evidence.adult.accepted, true);
  assert.equal(stored.evidence.terms.version, DRAFT_VERSION);
  assert.ok(!('birthDate' in stored));
  assert.equal(stored.analytics.active, false);
  await assert.rejects(registerLocal({ ...registration, email: ' LOCAL-ALPHA@example.test ' }), /Ya existe/);
  assert.equal(await authenticateLocal(registration.email, 'clave incorrecta'), null);
  assert.deepEqual(await authenticateLocal(' LOCAL-ALPHA@example.test ', fakePassword), a);
  assert.ok(!JSON.stringify(localAccountInfo(a.id)).includes(stored.password.hash));
});

test('cuentas vacías independientes: almacenamiento, cierre, reapertura, edición y eliminación', async () => {
  const a = await authenticateLocal(registration.email, fakePassword);
  const b = await registerLocal({ ...registration, email: 'local-beta@example.test' });
  const records = JSON.parse(localStorage.getItem(ACCOUNT_KEY));
  assert.notEqual(records[0].password.salt, records[1].password.salt);
  assert.notEqual(records[0].password.hash, records[1].password.hash);
  const empty = localRepository.load(a.id);
  assert.equal(empty.products.length, 1);
  assert.equal(currentAvailable(empty), 0);
  for (const key of ['transactions', 'instruments', 'commitments']) assert.deepEqual(empty[key], []);
  assert.deepEqual(empty.categories,initialFinancialData(a.id).categories);
  assert.ok(empty.categories.length>0);
  assert.deepEqual(benefitsRepository.list(), []);
  assert.notEqual(empty.products[0].id, localRepository.load(b.id).products[0].id);
  startLocalSession(a);
  const category = { id: 'root-test', name: 'Prueba', uses: 'income', color: '#123456' };
  const sub = { ...category, id: 'sub-test', parentId: category.id, name: 'Subprueba' };
  const withCategories = saveCategory(saveCategory(empty, category), sub);
  const next = applyTransactions(withCategories, [{ id: 'tx-test', date: moneyDate(), productId: empty.products[0].id, name: 'Ingreso de prueba', description: 'Inventado', amount: { currency: 'CLP', minor: 1000 }, kind: 'income', categoryId: sub.id, source: 'manual' }]);
  const commitment = { id:'commitment-test', name:'Compromiso inventado', direction:'payable', currency:'CLP', type:'balance', dueItems:[{ id:'due-test', date:null, amountMinor:100, paidMinor:0 }] };
  const saved = localRepository.save(a.id, { ...next, commitments:[commitment] }, empty);
  assert.equal(readLocalSession().user.id, a.id);
  clearLocalSession();
  assert.equal(readLocalSession(), null);
  // Una sesión de navegador nueva no conserva sessionStorage, pero sí la cuenta y los movimientos.
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: makeStorage() });
  const reopened = await authenticateLocal(registration.email, fakePassword);
  startLocalSession(reopened);
  assert.deepEqual(localRepository.load(a.id), saved);
  assert.equal(currentAvailable(localRepository.load(b.id)), 0);
  assert.deepEqual(localRepository.load(b.id).categories,initialFinancialData(b.id).categories);
  assert.ok(!localRepository.load(b.id).categories.some(c=>empty.categories.some(x=>x.id===c.id)));
  assert.equal(localRepository.load(b.id).commitments.length, 0);
  assert.equal(changeLocalAlias(a.id, 'Nuevo alias').name, 'Nuevo alias');
  assert.equal(readLocalSession().user.name, 'Nuevo alias');
  assert.equal(setLocalAnalytics(a.id, true).analytics.active, true);
  assert.equal(setLocalAnalytics(a.id, false).analytics.active, false);
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({ userId: a.id, expiresAt: Date.now()-1 }));
  assert.equal(readLocalSession(), null);
  localRepository.reset(a.id);
  assert.equal(currentAvailable(localRepository.load(a.id)), 0);
  assert.equal(localRepository.load(a.id).categories.length, 0);
  assert.equal((await authenticateLocal(registration.email, fakePassword)).name, 'Nuevo alias');
  startLocalSession(a);
  deleteLocalAccount(a.id);
  assert.equal(await authenticateLocal(registration.email, fakePassword), null);
  assert.equal(readLocalSession(), null);
  assert.equal(localStorage.getItem('minori:local:finance:v1:' + a.id), null);
  assert.ok(await authenticateLocal(b.email, fakePassword));
});

test('las fechas de nuevos registros utilizan el calendario actual y no el día fijo de la demo', () => {
  assert.equal(moneyDate(new Date(2027, 1, 3)), '2027-02-03');
  assert.equal(currentMonth(), moneyDate().slice(0, 7));
});

test('el repositorio no importa el demo y los fallos de escritura no borran el último estado persistido', () => {
  const storage = makeStorage();
  storage.setItem('minori:demo:data:v1:demo-alex', '{"transactions":[{"id":"legacy"}]}');
  const repo = createFinancialRepository(() => storage);
  const initial = repo.reset('demo-alex');
  assert.equal(initial.products.length, 1);
  assert.equal(initial.transactions.length, 0);
  const id = initial.products[0].id;
  const next = applyTransactions(initial, [{id:'t1',productId:id,name:'Ingreso ficticio',description:'Prueba',date:moneyDate(),kind:'income',source:'manual',amount:{currency:'CLP',minor:1}}]);
  const deniedRepo = createFinancialRepository(() => ({...storage,setItem: () => { throw new DOMException('Quota exceeded', 'QuotaExceededError'); }}));
  assert.throws(() => deniedRepo.save('demo-alex', next, initial), /Quota exceeded/);
  assert.deepEqual(repo.load('demo-alex'), initial);
  assert.ok(storage.getItem('minori:demo:data:v1:demo-alex'));
});

test('el modo de cuentas API no reutiliza ni sube los registros del modo local', () => {
  const owner = 'synthetic-shared-id';
  const local = localRepository.load(owner);
  localRepository.save(owner, { ...local, products: local.products.map(p => ({ ...p, availableBalance: { currency: 'CLP', minor: 100 } })) }, local);
  assert.equal(currentAvailable(localRepository.load(owner)), 100);
  assert.equal(currentAvailable(apiLocalRepository.load(owner)), 0);
  const remoteLocal = apiLocalRepository.load(owner);
  apiLocalRepository.save(owner, { ...remoteLocal, products: remoteLocal.products.map(p => ({ ...p, availableBalance: { currency: 'CLP', minor: 200 } })) }, remoteLocal);
  assert.equal(currentAvailable(apiLocalRepository.load(owner)), 200);
  assert.equal(currentAvailable(apiLocalRepository.load('other-api-owner')), 0);
  apiLocalRepository.remove(owner);
  assert.equal(currentAvailable(localRepository.load(owner)), 100);
});
