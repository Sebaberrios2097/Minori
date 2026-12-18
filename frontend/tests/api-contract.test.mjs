import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { financeApi, accountApi, ApiError } from '../src/data/account-api.ts';
import { baseCategoryGroups } from '../src/domain/base-categories.ts';
import { institutions } from '../src/domain/institutions.ts';

test('el catálogo inicial y las instituciones coinciden con sus recursos de servidor', () => {
  const read = name => JSON.parse(readFileSync(new URL('../../api/Minori.Api/Finance/'+name, import.meta.url),'utf8'));
  assert.deepEqual(read('base-categories.json'),baseCategoryGroups);
  assert.deepEqual(read('institutions.json'),institutions.map(({code,name})=>({code,name})));
});

test('el cliente envía comandos versionados con propietario esperado y cookie del mismo origen', async t => {
  const calls=[];
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;});
  globalThis.fetch=async (url,options)=>{
    calls.push([url,options]);
    return new Response(JSON.stringify({revision:7,data:{products:[],instruments:[],transactions:[],categories:[],commitments:[]}}),{status:200});
  };
  const result=await financeApi.execute('owner-synthetic',6,{kind:'default-product',productId:'cash-synthetic'});
  assert.equal(result.revision,7);
  assert.equal(calls[0][0],'/api/v1/finance/commands');
  assert.equal(calls[0][1].credentials,'same-origin');
  assert.equal(calls[0][1].headers['X-Minori-Owner'],'owner-synthetic');
  assert.equal(calls[0][1].headers['X-Minori-Request'],'1');
  assert.deepEqual(JSON.parse(calls[0][1].body),{revision:6,kind:'default-product',productId:'cash-synthetic'});
  await financeApi.load('owner-synthetic');
  assert.equal(calls[1][0],'/api/v1/finance');
  assert.equal(calls[1][1].method,'GET');
  globalThis.fetch=async ()=>new Response(JSON.stringify({detail:'Revisión obsoleta'}),{status:409});
  await assert.rejects(financeApi.execute('owner-synthetic',6,{kind:'reset'}),e=>e instanceof ApiError&&e.status===409);
  globalThis.fetch=async ()=>new Response(null,{status:401});
  assert.equal(await accountApi.session(),null);
});

/* Uso privado: prueba del contrato de aceptación anterior.
test('el registro usa la versión vigente y el inicio permite aceptar las condiciones con credenciales', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push([url, options]);
    return new Response(JSON.stringify({detail:'Acepta las condiciones vigentes'}), {status:428});
  };
  await assert.rejects(accountApi.login('synthetic@example.invalid', 'synthetic-password'), e=>e instanceof ApiError&&e.status===428);
  globalThis.fetch = async (url, options) => {
    calls.push([url, options]);
    return new Response(JSON.stringify({user:{id:'synthetic'},session:{userId:'synthetic',expiresAt:9999999999999}}), {status:200});
  };
  const acceptance = {terms:true, privacy:true, legalVersion:'1.0'};
  await accountApi.login('synthetic@example.invalid', 'synthetic-password', acceptance);
  await accountApi.register({email:'synthetic@example.invalid',alias:'Usuario',password:'synthetic-password',confirmation:'synthetic-password',adult:true,...acceptance});
  assert.deepEqual(JSON.parse(calls[1][1].body),{email:'synthetic@example.invalid',password:'synthetic-password',...acceptance});
  assert.equal(JSON.parse(calls[2][1].body).legalVersion,'1.0');
  assert.equal('testOnly' in JSON.parse(calls[2][1].body), false);
});
*/

test('el alta y el login privados solo envían credenciales y datos de perfil', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push([url, options]);
    return new Response(JSON.stringify({user:{id:'synthetic'},session:{userId:'synthetic',expiresAt:9999999999999}}), {status:200});
  };
  const credentials = {email:'synthetic@example.invalid', password:'synthetic-password'};
  const registration = {...credentials, alias:'Usuario', confirmation:credentials.password};
  await accountApi.login(credentials.email, credentials.password);
  await accountApi.register(registration);
  assert.equal(calls[0][0], '/api/v1/auth/login');
  assert.equal(calls[1][0], '/api/v1/auth/register');
  assert.deepEqual(JSON.parse(calls[0][1].body), credentials);
  assert.deepEqual(JSON.parse(calls[1][1].body), registration);
});
