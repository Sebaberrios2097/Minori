import test from 'node:test';
import assert from 'node:assert/strict';
import { addBaseCategories, baseCategoryGroups } from '../src/domain/base-categories.ts';
import { initialFinancialData, emptyFinancialData, createFinancialRepository } from '../src/data/repository.ts';
import { isAssignableCategory, isCategoryColor, validateCategoryAssignments } from '../src/domain/categories.ts';

test('el catálogo inicial ofrece categorías y subcategorías compatibles sin movimientos ficticios',()=>{
  const data=initialFinancialData('owner-a');
  assert.equal(data.categories.filter(c=>!c.parentId).length,baseCategoryGroups.length);
  assert.equal(data.transactions.length,0);assert.equal(data.commitments.length,0);
  assert.equal(data.products.length,1);assert.equal(data.products[0].availableBalance.minor,0);
  assert.equal(new Set(data.categories.map(c=>c.id)).size,data.categories.length);
  for(const child of data.categories.filter(c=>c.parentId)){
    const parent=data.categories.find(c=>c.id===child.parentId);
    assert.ok(parent&&!parent.parentId);assert.equal(child.uses,parent.uses);
    assert.ok(isCategoryColor(child.color));assert.ok(child.icon);
    const kind=parent.uses==='both'?'expense':parent.uses;
    assert.equal(isAssignableCategory(data.categories,child.id,kind),true);
  }
  validateCategoryAssignments(data);
  assert.deepEqual(initialFinancialData('owner-a'),data);
  assert.ok(initialFinancialData('owner-b').categories.every(c=>!data.categories.some(a=>a.id===c.id)));
});

test('agregar categorías base preserva las existentes y evita duplicados o cambios de uso',()=>{
  const data=emptyFinancialData('owner-a');
  const custom={id:'own-home',name:'HOGAR',color:'#123456',uses:'expense'};
  const child={id:'own-child',parentId:custom.id,name:'Servicios básicos',color:'#654321',uses:'expense'};
  const incompatible={id:'own-food',name:'Alimentación',color:'#000000',uses:'income'};
  const before={...data,categories:[custom,child,incompatible]};
  const added=addBaseCategories(before,'owner-a');
  assert.deepEqual(added.categories.slice(0,3),before.categories);
  assert.equal(added.categories.filter(c=>c.name.toLowerCase()==='hogar').length,1);
  assert.equal(added.categories.filter(c=>c.parentId===custom.id&&c.name==='Servicios básicos').length,1);
  assert.ok(added.categories.some(c=>c.parentId===custom.id&&c.name==='Arriendo o dividendo'&&c.color===custom.color));
  assert.ok(!added.categories.some(c=>c.parentId===incompatible.id));
  assert.equal(addBaseCategories(added,'owner-a'),added);
  assert.equal(before.categories.length,3);
});

test('una cuenta persistida no recibe categorías automáticamente y el reset permanece vacío',()=>{
  const storage=new Map();
  const repo=createFinancialRepository(()=>({getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}),initialFinancialData,'test-base:',emptyFinancialData);
  assert.ok(repo.load('a').categories.length);
  repo.reset('a');
  assert.deepEqual(repo.load('a').categories,[]);
  repo.save('a',addBaseCategories(repo.load('a'),'a'));
  assert.ok(repo.load('a').categories.length);
  assert.ok(repo.load('b').categories.every(c=>!repo.load('a').categories.some(a=>a.id===c.id)));
});
