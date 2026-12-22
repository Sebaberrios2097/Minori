import assert from 'node:assert/strict';
import test from 'node:test';
import { kaneLineOptions, kaneTargets, newKaneProduct, readKaneFile } from '../src/domain/kane-import.ts';

const asOf = '2026-12-23T01:00:00Z';
const account = { id: 'deposit-fixture', type: 'depositaryAccount', name: 'Cuenta corriente ficticia', institutionName: 'Banco ficticio', balances: [{ currency: 'CLP', available: -400, asOf }] };
const card = { id: 'card-fixture', type: 'creditCard', name: 'Tarjeta ficticia', institutionName: 'Banco ficticio', balances: [{ currency: 'CLP', creditLimit: 1400, creditUsed: 50, asOf }] };
const line = { ...card, id: 'line-fixture', type: 'depositaryAccountCreditLine', name: 'Línea ficticia' };
const cash = { id: 'cash-fixture', type: 'cash', name: 'Efectivo', active: true, availableBalance: { currency: 'CLP', minor: 3000 }, creditBalances: [] };
const row = { id: 'expense-fixture', name: 'Gasto ficticio', productId: account.id, currency: 'CLP', amount: -20, date: '2026-12-20', isTransfer: false };

test('una cuenta de Kane jamás ofrece efectivo ni una tarjeta como destino', () => {
  const { expenses, products } = readKaneFile({ expenses: [row], products: [account, card] });
  const source = products.find(p => p.id === expenses[0].productId);
  const existingCard = newKaneProduct(card, expenses, []);
  assert.deepEqual(kaneTargets(source, expenses, [cash, existingCard]), []);
  const created = newKaneProduct(source, expenses, [cash, existingCard]);
  assert.equal(created.type, 'depositary');
  assert.equal(created.name, account.name);
  assert.deepEqual(created.availableBalance, { currency: 'CLP', minor: -400 });
  assert.equal(created.balanceReferenceDate, '2026-12-22');
  assert.deepEqual(kaneTargets(source, expenses, [cash, existingCard, created]), [created]);
  assert.equal(newKaneProduct(source, expenses, [created]), undefined);
  assert.deepEqual(kaneTargets(undefined, expenses, [cash]), []);
});

test('la cuenta negativa solo ofrece líneas del mismo banco y conserva su vínculo', () => {
  const { expenses } = readKaneFile({ expenses: [row], products: [account] });
  const target = newKaneProduct(account, expenses, []);
  const options = kaneLineOptions(target, [line, { ...line, id: 'other-line', institutionName: 'Otro banco ficticio' }, card], []);
  assert.equal(options.length, 1);
  assert.equal(options[0].id, `kane-line-${line.id}`);
  assert.equal(options[0].linkedDepositAccountId, target.id);
  assert.equal(options[0].creditBalances[0].availableMinor, 1350);
  assert.throws(() => readKaneFile({ expenses: [row], products: [account, { ...card, id: account.id }] }), /productos de Kane repetidos/);
});
