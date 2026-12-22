import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi, normalizeOrigin, ApiError } from '../src/api.ts';
import { accounts, overview, projection, commitments } from '../src/selectors.ts';
import { findAndroidUpdate } from '../src/update.ts';
import { androidReleaseRepository, latestAndroidRelease } from '../../frontend/src/domain/android-release.ts';

const origin = 'https://minori-test.example.invalid';
const empty = { products: [], categories: [], instruments: [], transactions: [], commitments: [] };
const cash = { id:'cash', name:'Efectivo', type:'cash', country:'CL', source:'manual', active:true, availableBalance:{currency:'CLP',minor:50000}, creditBalances:[] };
const card = { id:'card', name:'Tarjeta ficticia', type:'credit-card', country:'CL', source:'manual', active:true, creditBalances:[{currency:'CLP',limitMinor:200000,usedMinor:20000,availableMinor:180000}], billingDay:19,paymentDay:5 };
const movement = { id:'tx', productId:'card', kind:'expense', name:'Compra ficticia',description:'Compra ficticia', date:'2026-12-10',amount:{minor:-20000,currency:'CLP'},source:'manual' };

test('native API requires HTTPS and never embeds credentials or paths in the origin', () => {
  assert.equal(normalizeOrigin(origin+'/'),origin);
  for (const bad of [undefined, 'http://example.invalid','https://a:b@example.invalid','https://example.invalid/api/v1','https://example.invalid/?x=1','https://example.invalid/#x']) assert.throws(()=>normalizeOrigin(bad));
});
test('native transport uses the existing login, cookie, owner and revision contract',async()=>{
  const calls=[];
  const api=createApi(origin,async(url,options)=>{ calls.push({url,options}); return new Response(JSON.stringify({revision:7,data:empty}),{status:200,headers:{'Content-Type':'application/json'}}); });
  await api.login('example@example.invalid','synthetic-password');await api.load('owner-test'); await api.execute('owner-test',7,{kind:'default-product',productId:'cash'});
  assert.equal(calls[0].url,origin+'/api/v1/auth/login');assert.deepEqual(JSON.parse(calls[0].options.body),{email:'example@example.invalid',password:'synthetic-password'});
  assert.equal(calls[1].url,origin+'/api/v1/finance'); assert.equal(calls[1].options.credentials,'include'); assert.equal(calls[1].options.headers['X-Minori-Owner'],'owner-test');
  assert.equal(calls[2].url,origin+'/api/v1/finance/commands');assert.equal(calls[2].options.headers['X-Minori-Request'],'1');assert.deepEqual(JSON.parse(calls[2].options.body),{kind:'default-product',productId:'cash',revision:7});
});
test('conflicts do not resend a financial command',async()=>{
  let calls=0;const api=createApi(origin,async()=>{calls++;return new Response('{}',{status:409});});
  await assert.rejects(api.execute('owner-test',1,{kind:'default-product',productId:'cash'}),e=>e instanceof ApiError&&e.status===409);assert.equal(calls,1);
});
test('summary and directory preserve available cash, credit and month boundaries',()=>{
  const data={...empty,products:[cash,card],transactions:[movement]};const report=overview(data,'2026-12');
  assert.equal(report.availability.real,50000);assert.equal(report.availability.total,50000);assert.equal(report.totals.spent,20000);assert.equal(overview(data,'2027-01').totals.spent,0);assert.equal(accounts(data).find(s=>s.key==='credit-card').products.length,1);
});
test('card cycle projection uses the payment month, not the purchase month',()=>{
  const data={...empty,products:[cash,card],transactions:[movement]};
  assert.equal(projection(data,'2026-12','2026-12-15').totals.cards,0);
  assert.equal(projection(data,'2027-01','2026-12-15').totals.cards,20000);
});
test('undated commitments do not become automatic projected payments',()=>{
  const data={...empty,commitments:[{id:'c',name:'Compromiso de prueba',currency:'CLP',direction:'payable',type:'balance',dueItems:[{id:'d',date:null,amountMinor:8000,paidMinor:0}]}]};
  assert.equal(projection(data,'2026-12','2026-12-15').totals.payable,0);
  assert.equal(commitments(data,'2026-12','2026-12-15').find(s=>s.period==='undated').rows.length,1);
});

const releaseTag = 'android-v0.2.0';
const releasePrefix = `https://github.com/${androidReleaseRepository}/releases/download/${releaseTag}/`;
const releaseAsset = (name, size) => ({name, size, state:'uploaded', browser_download_url:releasePrefix+name});
const candidate = {draft:false, prerelease:false, tag_name:releaseTag, assets:[releaseAsset('Minori.apk', 10000), releaseAsset('update.json', 500)]};
const updateManifest = {packageId:'cl.example.minori', versionName:'0.2.0', versionCode:2, minSdk:24, apk:'Minori.apk', size:10000, sha256:'a'.repeat(64)};
const installed = {packageId:'cl.example.minori', versionCode:1, sdk:34};
const updateFetch = (release=candidate, manifest=updateManifest) => async url => new Response(JSON.stringify(url.startsWith('https://api.github.com/')?release:manifest));

test('only a public published Android release with both expected assets produces a download', async () => {
  assert.equal((await latestAndroidRelease(androidReleaseRepository, updateFetch())).apkUrl, releasePrefix+'Minori.apk');
  for (const release of [{...candidate, prerelease:true}, {...candidate, draft:true}, {...candidate, assets:[candidate.assets[0]]}, {...candidate, assets:[{...candidate.assets[0],browser_download_url:'https://example.invalid/Minori.apk'},candidate.assets[1]]}]) {
    assert.equal(await latestAndroidRelease(androidReleaseRepository, updateFetch(release)), null);
  }
  assert.equal(await latestAndroidRelease(androidReleaseRepository,async()=>new Response('',{status:404})),null);
});

test('updater rejects metadata for other packages, corrupt hashes and inconsistent asset size', async () => {
  const available = await findAndroidUpdate(installed, updateFetch());
  assert.equal(available.versionCode, 2);
  assert.equal(available.apkUrl, releasePrefix+'Minori.apk');
  assert.equal(await findAndroidUpdate({...installed,versionCode:2}, updateFetch()), null);
  assert.equal(await findAndroidUpdate({...installed,sdk:23}, updateFetch()), null);
  for (const manifest of [{...updateManifest,packageId:'cl.example.other'}, {...updateManifest,sha256:'bad'}, {...updateManifest,size:10001}, {...updateManifest,versionName:'0.3.0'}]) {
    await assert.rejects(findAndroidUpdate(installed, updateFetch(candidate,manifest)));
  }
});
