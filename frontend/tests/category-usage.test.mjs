import test from 'node:test';
import assert from 'node:assert/strict';
import { allowsCategoryUsage, categoryChoiceGroups, createCategoryDraft, isAssignableCategory, saveCategory, toggleCategoryUsage, validateCategoryAssignments } from '../src/domain/categories.ts';
import { createFinancialRepository, emptyFinancialData } from '../src/data/repository.ts';

const kinds = ['expense', 'income', 'transfer'];
const combinations = [
  ['expense', ['expense']],
  ['income', ['income']],
  ['transfer', ['transfer']],
  ['both', ['expense', 'income']],
  ['expense-transfer', ['expense', 'transfer']],
  ['income-transfer', ['income', 'transfer']],
  ['all', kinds],
];

test('los tres botones alternan independientemente las siete combinaciones y el borrador vacío', () => {
  assert.equal(createCategoryDraft('root').uses, 'expense');
  for (const [value, selected] of combinations) {
    assert.equal(selected.reduce(toggleCategoryUsage, null), value);
    assert.equal([...selected].reverse().reduce(toggleCategoryUsage, null), value);
    for (const kind of kinds) {
      assert.equal(allowsCategoryUsage(value, kind), selected.includes(kind));
      const toggled = toggleCategoryUsage(value, kind);
      assert.equal(allowsCategoryUsage(toggled, kind), !selected.includes(kind));
      assert.equal(toggleCategoryUsage(toggled, kind), value);
    }
    assert.equal(selected.reduce(toggleCategoryUsage, value), null);
  }
});

test('cada combinación se hereda y aparece solo en los selectores de sus usos', () => {
  const root = { ...createCategoryDraft('root'), name: 'Categoría de prueba' };
  let data = saveCategory(emptyFinancialData('test-owner'), root);
  data = saveCategory(data, { ...createCategoryDraft('child', root), name: 'Subcategoría de prueba' });
  for (const [uses, selected] of combinations) {
    data = saveCategory(data, { ...root, uses });
    assert.equal(data.categories.find(c => c.id === 'child').uses, uses);
    for (const kind of kinds) {
      const groups = categoryChoiceGroups(data.categories, kind);
      assert.deepEqual(groups.flatMap(g => g.options.map(o => o.id)), selected.includes(kind) ? ['child'] : []);
      assert.equal(isAssignableCategory(data.categories, 'child', kind), selected.includes(kind));
      assert.equal(isAssignableCategory(data.categories, 'root', kind), false);
    }
  }
});

test('se rechazan usos vacíos, desconocidos y restricciones incompatibles con movimientos y compromisos existentes', () => {
  const root = { ...createCategoryDraft('root'), name: 'Prueba', uses: 'all' };
  let data = saveCategory(emptyFinancialData('test-owner'), root);
  data = saveCategory(data, { ...createCategoryDraft('child', root), name: 'Detalle' });
  assert.throws(() => saveCategory(data, { ...root, uses: null }), /al menos un uso/);
  assert.throws(() => saveCategory(data, { ...root, uses: 'invalid' }), /al menos un uso/);
  assert.throws(() => validateCategoryAssignments({ ...data, categories: [{ ...root, uses: null }] }), /al menos un uso/);
  const cardPayment = { id: 'payment', productId: data.products[0].id, name: 'Pago de prueba', description: 'Prueba', amount: { currency: 'CLP', minor: -100 }, date: '2026-12-18', kind: 'card-payment', source: 'manual', categoryId: 'child' };
  const commitment = { id: 'due', name: 'Cobro de prueba', direction: 'receivable', currency: 'CLP', type: 'balance', categoryId: 'child', dueItems: [{ id: 'item', date: null, amountMinor: 100, paidMinor: 0 }] };
  const assigned = { ...data, transactions: [cardPayment], commitments: [commitment] };
  validateCategoryAssignments(assigned);
  assert.throws(() => saveCategory(assigned, { ...root, uses: 'both' }), /no es compatible/);
  assert.throws(() => saveCategory(assigned, { ...root, uses: 'expense-transfer' }), /no es compatible/);
  const next = saveCategory(assigned, { ...root, uses: 'income-transfer' });
  validateCategoryAssignments(next);
  assert.deepEqual(next.transactions, assigned.transactions);
  assert.deepEqual(next.commitments, assigned.commitments);
});

test('las nuevas combinaciones y las antiguas persisten sin migración ni cambios en otro propietario', () => {
  const records = new Map();
  const repository = createFinancialRepository(() => ({
    getItem: key => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
    removeItem: key => records.delete(key),
  }));
  const owner = 'owner-test-a';
  let data = repository.load(owner);
  for (const [uses] of combinations) {
    const root = { ...createCategoryDraft(uses), name: uses, uses };
    data = saveCategory(data, root);
    data = saveCategory(data, { ...createCategoryDraft(uses + '-child', root), name: 'Detalle' });
  }
  const saved = repository.save(owner, data);
  assert.deepEqual(repository.load(owner), saved);
  assert.equal(repository.load('owner-test-b').categories.length, 0);
});
