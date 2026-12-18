import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryDeletionImpact, deleteCategory, validateCategoryAssignments, categoryChoiceGroups } from '../src/domain/categories.ts';
import { createFinancialRepository, initialFinancialData } from '../src/data/repository.ts';
import { categorySpending, summarizeMonth } from '../src/domain/finance.ts';
import { seedDemoData } from './support/financial-fixtures.ts';

test('eliminar una subcategoría conserva su padre, hermanos y registros financieros',()=>{
  const data=seedDemoData('demo-alex');
  const child=data.categories.find(c=>c.parentId && data.transactions.some(t=>t.categoryId===c.id));
  assert.ok(child);
  const impact=categoryDeletionImpact(data,child.id);
  assert.equal(impact.childCount,0);
  assert.equal(impact.movementCount,data.transactions.filter(t=>t.categoryId===child.id).length);
  const next=deleteCategory(data,child.id);
  assert.ok(!next.categories.some(c=>c.id===child.id));
  assert.ok(next.categories.some(c=>c.id===child.parentId));
  assert.deepEqual(next.categories,data.categories.filter(c=>c.id!==child.id));
  assert.deepEqual(next.products,data.products);
  for (const tx of data.transactions) {
    const after=next.transactions.find(t=>t.id===tx.id);
    if(tx.categoryId===child.id){const copy={...tx};delete copy.categoryId;assert.deepEqual(after,copy);}
    else assert.equal(after,tx);
  }
  assert.ok(!categoryChoiceGroups(next.categories,child.uses==='transfer'?'transfer':'expense').some(group=>group.options.some(c=>c.id===child.id)));
  validateCategoryAssignments(next);
  assert.ok(data.categories.some(c=>c.id===child.id));
});

test('eliminar una categoría principal elimina sus hijas y deja sus compromisos y movimientos sin categoría',()=>{
  const data=seedDemoData('demo-alex');
  const root=data.categories.find(c=>!c.parentId&&data.categories.some(child=>child.parentId===c.id&&data.commitments.some(item=>item.categoryId===child.id)));
  assert.ok(root);
  const impact=categoryDeletionImpact(data,root.id);
  assert.ok(impact.childCount>0);
  assert.ok(impact.commitmentCount>0);
  const next=deleteCategory(data,root.id);
  assert.equal(next.categories.length,data.categories.length-impact.childCount-1);
  assert.ok(next.categories.every(c=>!impact.ids.has(c.id)&&!impact.ids.has(c.parentId)));
  for(const record of [...data.transactions,...data.commitments]){
    const after=[...next.transactions,...next.commitments].find(r=>r.id===record.id);
    const expected={...record};
    if(impact.ids.has(record.categoryId))delete expected.categoryId;
    assert.deepEqual(after,expected);
  }
  for(const grouping of ['2026-12','2026-11']){
    assert.equal(summarizeMonth(next,grouping).spent,summarizeMonth(data,grouping).spent);
    const beforeTotal=categorySpending(data.categories,data.transactions,grouping).reduce((sum,row)=>sum+row.amount,0);
    assert.equal(categorySpending(next.categories,next.transactions,grouping).reduce((sum,row)=>sum+row.amount,0),beforeTotal);
  }
  validateCategoryAssignments(next);
});

test('el borrado de categorías base persiste, no se regeneran al recargar y los demás propietarios no cambian',()=>{
  const records=new Map();
  const repo=createFinancialRepository(()=>({getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v),removeItem:k=>records.delete(k)}),initialFinancialData);
  const a='owner-a', b='owner-b';
  const beforeA=repo.load(a), beforeB=repo.load(b);
  const root=beforeA.categories.find(c=>!c.parentId);
  const child=beforeA.categories.find(c=>c.parentId===root.id);
  assert.throws(()=>deleteCategory(beforeA,beforeB.categories[0].id),/ya no está disponible/);
  assert.throws(()=>repo.save(a,{...beforeA,categories:beforeA.categories.filter(c=>c.id!==root.id)}),/categoría principal válida/);
  const after=deleteCategory(beforeA,child.id);
  repo.save(a,after);
  assert.deepEqual(repo.load(a),after);
  assert.deepEqual(repo.load(b),beforeB);
  assert.throws(()=>deleteCategory(repo.load(a),child.id),/ya no está disponible/);
});
