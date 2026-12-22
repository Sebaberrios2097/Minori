import test from 'node:test';
import assert from 'node:assert/strict';
import { latestMovements, summarizeMonth } from '../src/domain/finance.ts';

test('el resumen usa los tres últimos movimientos de cada tipo del mes, sin alterar el total ni incluir transferencias',()=>{
  const tx=(id,kind,date,minor,currency='CLP')=>({id,kind,date,amount:{minor,currency}});
  const transactions=[tx('i1','income','2026-12-02',100),tx('e1','expense','2026-12-03',-10),tx('i2','income','2026-12-15',200),tx('e2','expense','2026-12-06',-20),tx('i3','income','2026-12-10',300),tx('i4','income','2026-12-19',400),tx('e3','expense','2026-12-13',-30),tx('e4','expense','2026-12-19',-50),tx('old','income','2026-11-30',500),tx('transfer','transfer','2026-12-19',600),tx('usd','income','2026-12-19',120,'USD')];
  const summary=summarizeMonth({transactions,commitments:[]},'2026-12');
  assert.equal(summary.earned,1000);
  assert.equal(summary.spent,110);
  assert.deepEqual(latestMovements(summary.income).map(t=>t.id),['i4','i2','i3']);
  assert.deepEqual(latestMovements(summary.expenses).map(t=>t.id),['e4','e3','e2']);
  assert.equal(transactions[0].id,'i1');
  assert.deepEqual(latestMovements([]),[]);
});

test('una lectura bancaria pendiente aparece en el mes y suma cuando se confirma su tipo', () => {
  const movement = { id: 'fixture-bank', source: 'okaname', kind: 'unclassified', date: '2026-12-06', amount: { currency: 'CLP', minor: -5000 } };
  const summary = summarizeMonth({ transactions: [movement], commitments: [] }, '2026-12');

  assert.deepEqual(summary.transactions, [movement]);
  assert.equal(summary.unclassifiedCount, 1);
  assert.equal(summary.spent, 0);
  assert.equal(summary.earned, 0);

  const classified = summarizeMonth({ transactions: [{ ...movement, kind: 'expense' }], commitments: [] }, '2026-12');
  assert.equal(classified.unclassifiedCount, 0);
  assert.equal(classified.spent, 5000);
});
