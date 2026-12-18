import test from 'node:test';
import assert from 'node:assert/strict';
import { seedDemoData } from './support/financial-fixtures.ts';
import { categorySpending, expenseBreakdown, productActivity, groupFinancialProducts, financialProductSections, summarizeMonth, productPath } from '../src/domain/finance.ts';
import { categoryChoiceGroups, categoryPathName, createCategoryDraft, saveCategory, migrateRootAssignments, validateCategoryAssignments, isAssignableCategory } from '../src/domain/categories.ts';
import { benefitsForDate, addDays } from '../src/domain/benefits.ts';
import { benefitsRepository } from '../src/data/benefits-repository.ts';
import { benefitsFixture } from './support/benefits-fixture.ts';

test('el directorio lateral separa tarjetas, depósitos, líneas y efectivo en ese orden', () => {
  const data = seedDemoData('demo-alex');
  const groups = financialProductSections(data.products);
  assert.deepEqual(groups.map(g => g.key), ['credit-card', 'depositary', 'credit-line', 'cash']);
  assert.deepEqual(groups.map(g => g.title), ['Tarjetas de crédito', 'Cuentas de depósito', 'Líneas de crédito', 'Efectivo']);
  for (const group of groups) assert.ok(group.products.every(p => p.type === group.key));
  assert.equal(new Set(groups.flatMap(g => g.products.map(p => p.id))).size, data.products.length);
  assert.equal(groups.find(g => g.key === 'cash').products[0].systemManaged, true);
});

test('el directorio lateral omite grupos vacíos, productos inactivos e inversiones', () => {
  const data = seedDemoData('demo-sofia');
  const cash = data.products.find(p => p.type === 'cash');
  const groups = financialProductSections([...data.products, {...cash, id:'inactive-credit', type:'credit-card', active:false}, {...cash, id:'ignored-investment', type:'investment'}, {...cash, id:'ignored-term', type:'time-deposit'}]);
  assert.deepEqual(groups.map(g => g.key), ['depositary', 'cash']);
  assert.deepEqual(groups.flatMap(g => g.products.map(p => p.id)).sort(), data.products.map(p => p.id).sort());
});

test('el catálogo de cuentas conserva los cuatro grupos aunque falten tarjetas o líneas', () => {
  const data = seedDemoData('demo-sofia');
  const sections = financialProductSections(data.products, true);
  assert.deepEqual(sections.map(s => s.key), ['credit-card', 'depositary', 'credit-line', 'cash']);
  assert.equal(sections[0].products.length, 0);
  assert.equal(sections[2].products.length, 0);
  assert.equal(sections[3].products.length, 1);
  assert.deepEqual(sections.map(s => s.addLabel), ['Agregar tarjeta de crédito', 'Agregar cuenta de depósito', 'Agregar línea de crédito', undefined]);
  assert.deepEqual(sections.filter(s => s.products.length), financialProductSections(data.products));
});

test('el desglose mensual suma subcategorías una vez y coincide con el gasto total', () => {
  const data = seedDemoData('demo-alex');
  const report = categorySpending(data.categories,data.transactions,'2026-12');
  assert.equal(report.reduce((s,r)=>s+r.amount,0),summarizeMonth(data,'2026-12').spent);
  const food = report.find(r=>r.id==='food');
  assert.equal(food.amount, 62850+12900+54900+4900+28500);
  assert.equal(food.children.find(c=>c.id==='food-market').amount,62850+54900);
  assert.equal(categorySpending(data.categories,data.transactions,'2026-11').find(r=>r.id==='food').children.find(c=>c.id==='food-market').amount,74000);
  assert.equal(categoryPathName(data.categories,'food-market'),'Alimentación / Supermercado');
});

test('gastos sin categoría válida aparecen una sola vez y no se mezclan monedas ni transferencias', () => {
  const data=seedDemoData('demo-alex'); const t=data.transactions.find(t=>t.kind==='expense');
  const records=[{...t,id:'uncat',categoryId:'unknown',amount:{minor:-100,currency:'CLP'}},{...t,id:'usd',amount:{minor:-200,currency:'USD'}},{...t,kind:'transfer',amount:{minor:-300,currency:'CLP'}}];
  const rows=categorySpending(data.categories,records,'2026-12');
  assert.equal(rows.find(r=>r.id==='uncategorized').amount,100); assert.equal(rows.reduce((s,r)=>s+r.amount,0),100);
});

test('subcategorías heredan uso y permiten color independiente, rechazan tercer nivel y edición incompatible', () => {
  const data=seedDemoData('demo-alex'); const root=data.categories.find(c=>c.id==='food');
  const next=saveCategory(data,{id:'new-child',name:'Panadería',parentId:root.id,color:'#000000',uses:'income'});
  assert.deepEqual(next.categories.find(c=>c.id==='new-child'),{id:'new-child',name:'Panadería',parentId:root.id,color:'#000000',uses:root.uses});
  assert.throws(()=>saveCategory(next,{id:'nested',name:'Otro',parentId:'new-child',color:'#000000',uses:'expense'}),/principal válida/);
  assert.throws(()=>saveCategory(next,{...root,uses:'income'}),/no es compatible/);
  assert.throws(()=>saveCategory(next,{id:'duplicate',name:'Supermercado',parentId:root.id,color:'#000000',uses:'expense'}),/Ya existe/);
  const changed=saveCategory(next,{...root,name:'Comidas',color:'#FC7A26'});
  assert.equal(changed.categories.find(c=>c.id==='food-market').color,root.color);
  assert.equal(categoryPathName(changed.categories,'food-market'),'Comidas / Supermercado');
  assert.deepEqual(changed.transactions,data.transactions);
});

test('actividad por cuenta y moneda incluye flujo interno, sin convertirlo en ingreso o gasto', () => {
  const data=seedDemoData('demo-alex'); const a=productActivity(data.transactions,'wallet','2026-12');
  assert.equal(a.records.length,3); assert.equal(a.incoming,50000); assert.equal(a.outgoing,17800); assert.equal(a.income,0); assert.equal(a.expenses,17800); assert.equal(a.net,32200);
  assert.equal(a.daily.find(d=>d.day===13).incoming,50000);
  assert.equal(productActivity(data.transactions,'wallet','2026-12','USD').records.length,0);
  assert.equal(productPath('test/name'),'/cuentas/test%2Fname');
});

test('beneficios compatibles se limitan a institución, tipo de producto activo y día', () => {
  const catalog=benefitsFixture;
  assert.deepEqual(benefitsRepository.list(), []); const alex=seedDemoData('demo-alex'); const sofia=seedDemoData('demo-sofia');
  const thursday=benefitsForDate(catalog,alex.products,'2026-12-17');
  assert.deepEqual(thursday.map(x=>x.benefit.id),['demo-coffee','demo-market','demo-home']);
  assert.deepEqual(benefitsForDate(catalog,sofia.products,'2026-12-17').map(x=>x.benefit.id),['demo-book']);
  assert.equal(benefitsForDate(catalog,alex.products,'2027-01-01').length,0);
  assert.equal(benefitsForDate(catalog,alex.products.map(p=>({...p,active:false})),'2026-12-17').length,0);
  assert.ok(!benefitsForDate(catalog,alex.products,'2026-12-18').some(r=>r.benefit.id==='demo-dinner'));
  assert.equal(addDays('2026-12-31',1),'2027-01-01');
});

test('los tipos de inversión quedan fuera de los grupos visibles, conservando contrato externo', () => {
  const data=seedDemoData('demo-alex'); const p=data.products[0];
  const groups=groupFinancialProducts([...data.products,{...p,id:'legacy-investment',type:'investment'},{...p,id:'legacy-time-deposit',type:'time-deposit'}]);
  assert.equal(Object.values(groups).flat().length,data.products.length);
});

test('el selector muestra hijos sin prefijo y no permite elegir la categoría principal', () => {
  const categories = seedDemoData('demo-alex').categories;
  const groups = categoryChoiceGroups(categories, 'expense');
  const home = groups.find(g => g.id === 'home');
  assert.equal(home.name, 'Hogar');
  assert.ok(home.grouped);
  assert.deepEqual(home.options, [
    { id: 'home-rent', label: 'Arriendo' },
    { id: 'home-services', label: 'Servicios básicos' },
  ]);
  assert.ok(!categoryChoiceGroups(categories,'income').some(g=>g.id==='home'));
});

test('la clasificación exacta muestra ruta completa tras migración sin duplicar el gasto', () => {
  const data = seedDemoData('demo-alex');
  const expense = data.transactions.find(t => t.kind === 'expense');
  const records = [
    {...expense, id:'direct', categoryId:'home', amount:{minor:-5000,currency:'CLP'}},
    {...expense, id:'child', categoryId:'home-rent', amount:{minor:-20000,currency:'CLP'}},
    {...expense, id:'unclassified', categoryId:undefined, amount:{minor:-1000,currency:'CLP'}},
  ];
  const migrated = migrateRootAssignments({...data,transactions:records});
  const rows = categorySpending(migrated.categories,migrated.transactions,'2026-12');
  const exact = expenseBreakdown(rows,'classified');
  const aggregated = expenseBreakdown(rows,'category');
  assert.deepEqual(exact.map(r => [r.name,r.amount]), [['Hogar / Arriendo',20000],['Hogar / General',5000],['Sin categoría',1000]]);
  assert.deepEqual(aggregated.map(r => [r.name,r.amount]), [['Hogar',25000],['Sin categoría',1000]]);
  assert.equal(exact.reduce((s,r)=>s+r.amount,0),aggregated.reduce((s,r)=>s+r.amount,0));
});

test('el alta independiente es principal y las subcategorías se crean en el contexto de su padre', () => {
  const data=seedDemoData('demo-alex');
  const root=createCategoryDraft('new-main');
  assert.equal(root.parentId,undefined);
  const parent=data.categories.find(c=>c.id==='food');
  const child=createCategoryDraft('new-sub',parent);
  assert.equal(child.parentId,parent.id);
  assert.equal(child.color,parent.color);
  assert.equal(child.uses,parent.uses);
  const next=saveCategory(data,{...child,name:'Colaciones'});
  assert.equal(next.categories.find(c=>c.id===child.id).parentId,parent.id);
  assert.throws(()=>createCategoryDraft('level-three',child),/categoría principal/);
});

test('solo las subcategorías compatibles se pueden asignar y los grupos sin hijas no aparecen', () => {
  const data=seedDemoData('demo-alex');
  validateCategoryAssignments(data);
  validateCategoryAssignments(seedDemoData('demo-sofia'));
  assert.equal(isAssignableCategory(data.categories,'home','expense'),false);
  assert.equal(isAssignableCategory(data.categories,'home-rent','expense'),true);
  assert.equal(isAssignableCategory(data.categories,'home-rent','income'),false);
  assert.equal(isAssignableCategory(data.categories,'transfer-internal','transfer'),true);
  assert.equal(isAssignableCategory(data.categories,undefined,'expense'),true);
  const withEmpty=saveCategory(data,{...createCategoryDraft('empty'),name:'Sin hijas'});
  assert.ok(!categoryChoiceGroups(withEmpty.categories,'expense').some(g=>g.id==='empty'));
});

test('la migración conserva montos, IDs y compromisos y no duplica hijas', () => {
  const data=seedDemoData('demo-alex');
  const legacy={...data,transactions:data.transactions.map(t=>t.id==='t-2'?{...t,categoryId:'home'}:t),commitments:data.commitments.map(c=>c.id==='c3'?{...c,categoryId:'home'}:c)};
  const migrated=migrateRootAssignments(legacy);
  const general=migrated.categories.find(c=>c.parentId==='home'&&c.name==='General');
  assert.ok(general);
  assert.equal(migrated.transactions.find(t=>t.id==='t-2').categoryId,general.id);
  assert.equal(migrated.commitments.find(c=>c.id==='c3').categoryId,general.id);
  assert.deepEqual(migrated.transactions.map(t=>t.amount),legacy.transactions.map(t=>t.amount));
  assert.deepEqual(migrated.commitments.map(c=>c.dueItems),legacy.commitments.map(c=>c.dueItems));
  assert.equal(migrateRootAssignments(migrated),migrated);
  validateCategoryAssignments(migrated);
  assert.throws(()=>validateCategoryAssignments(legacy),/subcategoría/);
});

test('color hexadecimal personalizado y color e ícono de hija se conservan en los resúmenes', () => {
  const data=seedDemoData('demo-alex');
  const child=data.categories.find(c=>c.id==='home-rent');
  const custom=saveCategory(data,{...child,color:'#1a2b3c',icon:'building'});
  const exact=expenseBreakdown(categorySpending(custom.categories,custom.transactions,'2026-12'),'classified');
  assert.equal(exact.find(r=>r.id===child.id).color,'#1A2B3C');
  assert.equal(exact.find(r=>r.id===child.id).icon,'building');
  assert.throws(()=>saveCategory(data,{...child,color:'not-a-color'}),/hexadecimal/);
});
