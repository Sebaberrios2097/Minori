import test from 'node:test';
import assert from 'node:assert/strict';
import { institutions, institutionByCode, searchInstitutions } from '../src/domain/institutions.ts';
import { emptyFinancialData, createFinancialRepository } from '../src/data/repository.ts';
import { newProductDraft, saveManualProduct } from '../src/domain/products.ts';

test('catálogo institucional chileno sin códigos repetidos, permite buscar por marcas y tildes',()=>{
  assert.equal(institutions.length,54);
  assert.equal(new Set(institutions.map(item=>item.code)).size,institutions.length);
  assert.equal(institutions.filter(item=>item.code.startsWith('cl-cmf:')).length,46);
  assert.equal(institutions.filter(item=>item.group==='banks').length,18);
  assert.equal(institutions.filter(item=>item.group==='cooperatives').length,7);
  assert.ok(institutions.every(item=>item.name.length<=60));
  assert.equal(institutionByCode('cl-cmf:051').name,'Banco Falabella');
  for(const [query,code] of [['banco del estado','cl-cmf:012'],['itau','cl-cmf:039'],['mercadopago','cl-cmf:875'],['mach','cl-brand:machbank'],['la polar','cl-cmf:697'],['lider','cl-brand:lider-bci'],['global 66','cl-cmf:738'],['los heroes','cl-ccaf:los-heroes']])assert.ok(searchInstitutions(query).some(item=>item.code===code),query);
  assert.equal(searchInstitutions('noexisteinstitucion').length,0);
  assert.equal(searchInstitutions('').length,institutions.length);
  assert.notEqual(institutionByCode('cl-cmf:016').code,institutionByCode('cl-brand:machbank').code);
});

test('seleccionar institución persiste nombre y código; editar, limpiar y usar nombre propio no cambia los saldos',()=>{
  const owner='institution-test',storage=new Map();
  const repo=createFinancialRepository(()=>({getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}));
  const initial=repo.reset(owner), institution=institutionByCode('cl-cmf:051');
  const registered=saveManualProduct(initial,{...newProductDraft(),name:'Cuenta ficticia',balance:'100',institutionName:institution.name,institutionCode:institution.code},'product',false);
  repo.save(owner,registered,initial);
  const reloaded=repo.load(owner),product=reloaded.products.find(p=>p.id==='product');
  assert.equal(product.institutionCode,institution.code);
  assert.equal(product.institutionName,institution.name);
  const draft=newProductDraft(product);
  assert.equal(draft.institutionCode,institution.code);
  const custom=saveManualProduct(reloaded,{...draft,institutionName:'Institución ficticia',institutionCode:undefined},product.id,true);
  assert.equal(custom.products.find(p=>p.id===product.id).institutionCode,undefined);
  assert.deepEqual(custom.products.find(p=>p.id===product.id).availableBalance,product.availableBalance);
  const cleared=saveManualProduct(custom,{...newProductDraft(custom.products.find(p=>p.id===product.id)),institutionName:'',institutionCode:undefined},product.id,true);
  assert.equal(cleared.products.find(p=>p.id===product.id).institutionName,undefined);
  assert.throws(()=>saveManualProduct(emptyFinancialData(owner),{...draft,institutionCode:'cl-cmf:unknown'},'bad',false),/institución válida/);
  assert.throws(()=>saveManualProduct(reloaded,{...draft,institutionName:'Nombre incorrecto'},product.id,true),/institución válida/);
  assert.equal(repo.load('other-owner').products.length,1);
});
