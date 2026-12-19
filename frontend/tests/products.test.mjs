import test from 'node:test';
import assert from 'node:assert/strict';
import { createFinancialRepository, emptyFinancialData, applyTransactions, editTransaction } from './support/repository.ts';
import { currentAvailable } from '../src/domain/finance.ts';
import { defaultMovementProduct, setDefaultMovementProduct, movementSources } from '../src/domain/movements.ts';
import { cardVisual, cardTextColor, cardPatterns, creditExcess, newProductDraft, parseProductAmount, productPalettes, saveManualProduct, setDraftInternational } from '../src/domain/products.ts';

const owner='product-owner';
const createDeposit=(data,id='deposit')=>saveManualProduct(data,{...newProductDraft(),name:'Cuenta ficticia',institutionName:'Institución ficticia',balance:'50000'},id,false);
const lineDraft=()=>({...newProductDraft(undefined,'credit-line'),name:'Línea ficticia',linkedDepositAccountId:'deposit',credits:[{currency:'CLP',limit:'100000',used:'20000',billed:'',minimum:''}]});
const addLine=(data,draft=lineDraft(),id='line')=>{const parent=data.products.find(p=>p.id===draft.linkedDepositAccountId);if(!parent?.active||parent.type!=='depositary')throw new Error('Se requiere cuenta de depósito activa');const credits=draft.credits.map(b=>({currency:b.currency,limitMinor:Number(b.limit),usedMinor:Number(b.used),availableMinor:Math.max(0,Number(b.limit)-Number(b.used))}));return saveManualProduct(data,newProductDraft(parent),parent.id,true,{id,name:draft.name,type:'credit-line',country:'CL',source:'manual',active:true,linkedDepositAccountId:parent.id,creditBalances:credits});};
const cardDraft=()=>({...setDraftInternational(newProductDraft(undefined,'credit-card'),true),name:'Tarjeta ficticia',cardBrand:'VISA',last4:'0001',lastBillingDate:'2026-12-01',nextBillingDate:'2027-01-01',paymentDueDate:'2026-12-25',credits:[{currency:'CLP',limit:'100000',used:'20000',billed:'25000',minimum:'2500'},{currency:'USD',limit:'100.50',used:'20,10',billed:'21.35',minimum:'2.15'}],appearance:{backgroundColor:'#153F79',accentColor:'#58C6EA',pattern:'wave'}});

test('línea asociada únicamente a un depósito del mismo perfil; el cupo nunca suma al saldo líquido',()=>{
  const data=createDeposit(emptyFinancialData(owner));
  const next=addLine(data);
  const line=next.products.find(p=>p.id==='line');
  assert.equal(line.linkedDepositAccountId,'deposit');
  assert.equal(line.creditBalances[0].availableMinor,80000);
  assert.equal(currentAvailable(next),currentAvailable(data));
  assert.deepEqual(next.transactions,[]);
  assert.equal(next.products.find(p=>p.id==='deposit').availableBalance.minor,50000);
  assert.throws(()=>addLine(data,{...lineDraft(),linkedDepositAccountId:'deposit-external'},'bad'),/depósito activa/);
  assert.throws(()=>addLine(data,{...lineDraft(),linkedDepositAccountId:data.products[0].id},'bad'),/depósito activa/);
  const disabled={...data,products:data.products.map(p=>p.id==='deposit'?{...p,active:false}:p)};
  assert.throws(()=>addLine(disabled,lineDraft(),'bad'),/depósito activa/);
  assert.throws(()=>saveManualProduct(next,{...newProductDraft(line),linkedDepositAccountId:''},'line',true),/permanecer/);
  assert.throws(()=>saveManualProduct(data,lineDraft(),'line',false),/desde su cuenta/);
  const negative=saveManualProduct(next,{...newProductDraft(next.products.find(p=>p.id==='deposit')),balance:'-40000'},'deposit',true);
  assert.equal(negative.products.find(p=>p.id==='deposit').availableBalance.minor,-40000);
  assert.equal(negative.products.find(p=>p.id==='line').creditBalances[0].availableMinor,80000);
  assert.throws(()=>saveManualProduct(data,{...newProductDraft(data.products.find(p=>p.id==='deposit')),balance:'-40000'},'deposit',true),/saldo negativo/);
});
test('montos de cupo, facturación y pago por moneda son exactos y no se mezclan ni crean movimientos',()=>{
  const original=createDeposit(emptyFinancialData(owner));
  const data=saveManualProduct(original,cardDraft(),'card',false);
  const card=data.products.find(p=>p.id==='card');
  assert.deepEqual(card.creditBalances,[{currency:'CLP',limitMinor:100000,usedMinor:20000,availableMinor:80000},{currency:'USD',limitMinor:10050,usedMinor:2010,availableMinor:8040}]);
  assert.deepEqual(card.statementAmounts,[{currency:'CLP',billedMinor:25000,minimumPaymentMinor:2500},{currency:'USD',billedMinor:2135,minimumPaymentMinor:215}]);
  assert.equal(card.nextBillingDate,'2027-01-01');
  assert.equal(card.paymentDueDate,'2026-12-25');
  assert.equal(currentAvailable(data),50000);
  assert.equal(data.transactions.length,0);
  assert.equal(newProductDraft(card).credits[1].used,'20.10');
  for(const [raw,currency] of [['1.01','CLP'],['1.001','USD'],['1e9','CLP'],['-5','CLP'],['9007199254740992','CLP'],['','USD']])assert.throws(()=>parseProductAmount(raw,currency,'Prueba'));
  assert.equal(parseProductAmount('0,01','USD','Prueba'),1);
});
test('no acepta cupos inválidos, fechas imposibles ni pago mínimo superior al facturado',()=>{
  const data=emptyFinancialData(owner);
  const draft=cardDraft();
  const withCredit=(patch)=>({...draft,credits:draft.credits.map((b,i)=>i===0?{...b,...patch}:b)});
  for(const bad of [withCredit({used:'-1'}),withCredit({limit:'-1'}),withCredit({minimum:'25001'}),withCredit({billed:'',minimum:'20'}),{...draft,nextBillingDate:'2026-11-30'},{...draft,paymentDueDate:'2026-11-30'},{...draft,lastBillingDate:'2026-02-30'},{...draft,credits:[...draft.credits,draft.credits[0]]}])assert.throws(()=>saveManualProduct(data,bad,'bad',false));
});
test('puede reducirse el límite por debajo del utilizado, incluso a cero, sin alterar deuda ni historial',()=>{
  const store=new Map();
  const repo=createFinancialRepository(()=>({getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}));
  const original=repo.reset(owner),created=saveManualProduct(createDeposit(original),cardDraft(),'card',false);
  const product=created.products.find(p=>p.id==='card');
  const reduced=saveManualProduct(created,{...newProductDraft(product),credits:newProductDraft(product).credits.map(b=>b.currency==='CLP'?{...b,limit:'15000'}:{...b,limit:'10.00'})},'card',true);
  const result=reduced.products.find(p=>p.id==='card');
  assert.deepEqual(result.creditBalances,[{currency:'CLP',limitMinor:15000,usedMinor:20000,availableMinor:0},{currency:'USD',limitMinor:1000,usedMinor:2010,availableMinor:0}]);
  assert.deepEqual(result.creditBalances.map(creditExcess),[5000,1010]);
  assert.deepEqual(result.statementAmounts,product.statementAmounts);
  assert.deepEqual(reduced.transactions,created.transactions);
  assert.equal(currentAvailable(reduced),currentAvailable(created));
  const zero=saveManualProduct(reduced,{...newProductDraft(result),credits:newProductDraft(result).credits.map(b=>b.currency==='CLP'?{...b,limit:'0'}:b)},'card',true);
  assert.equal(zero.products.find(p=>p.id==='card').creditBalances[0].availableMinor,0);
  repo.save(owner,zero,original);
  assert.deepEqual(repo.load(owner).products.find(p=>p.id==='card').creditBalances,zero.products.find(p=>p.id==='card').creditBalances);
  const inconsistent={...zero,products:zero.products.map(p=>p.id==='card'?{...p,creditBalances:p.creditBalances.map(b=>({...b,availableMinor:b.limitMinor-b.usedMinor}))}:p)};
  assert.throws(()=>repo.save(owner,inconsistent,zero),/diferencia/);
  const key=[...store.keys()][0];store.set(key,JSON.stringify(inconsistent));
  const migrated=repo.load(owner); // Migrate older signed differences without losing debt.
  assert.deepEqual(migrated.products.find(p=>p.id==='card').creditBalances,zero.products.find(p=>p.id==='card').creditBalances);
  assert.deepEqual(migrated.transactions,zero.transactions);
  const line=addLine(zero,{...lineDraft(),credits:[{currency:'CLP',limit:'9000',used:'12000',billed:'',minimum:''}]}).products.find(p=>p.id==='line');
  assert.equal(line.creditBalances[0].availableMinor,0);assert.equal(creditExcess(line.creditBalances[0]),3000);
});
test('pagos parciales y correcciones reducen el exceso; no se permite nuevo gasto sin cupo',()=>{
  const base=saveManualProduct(createDeposit(emptyFinancialData(owner)),cardDraft(),'card',false);
  const purchase={id:'purchase',productId:'card',name:'Compra ficticia',description:'Prueba',source:'manual',kind:'expense',date:'2026-12-12',amount:{currency:'CLP',minor:-10000}};
  const purchased=applyTransactions(base,[purchase]);
  const p=purchased.products.find(p=>p.id==='card');
  const reduced=saveManualProduct(purchased,{...newProductDraft(p),credits:newProductDraft(p).credits.map(b=>b.currency==='CLP'?{...b,limit:'15000'}:b)},'card',true);
  const cupo=data=>data.products.find(p=>p.id==='card').creditBalances[0];
  assert.equal(cupo(reduced).availableMinor,0);assert.equal(creditExcess(cupo(reduced)),15000);
  const payment=(id,minor)=>[
    {id:id+'-out',productId:'deposit',name:'Pago ficticio',description:'Prueba',source:'manual',kind:'card-payment',date:'2026-12-13',amount:{currency:'CLP',minor:-minor},counterpartId:id+'-in'},
    {id:id+'-in',productId:'card',name:'Pago ficticio',description:'Prueba',source:'manual',kind:'card-payment',date:'2026-12-13',amount:{currency:'CLP',minor},counterpartId:id+'-out'},
  ];
  const partial=applyTransactions(reduced,payment('partial',4000));
  assert.equal(cupo(partial).usedMinor,26000);
  assert.equal(cupo(partial).availableMinor,0);assert.equal(creditExcess(cupo(partial)),11000);
  assert.equal(currentAvailable(partial),46000);
  assert.throws(()=>applyTransactions(partial,[{...purchase,id:'new',amount:{currency:'CLP',minor:-1}}]),/cupo/);
  const corrected=editTransaction(partial,'purchase',{name:purchase.name,financial:{date:purchase.date,kind:'expense',productId:'card',minor:8000}});
  assert.equal(cupo(corrected).availableMinor,0);assert.equal(creditExcess(cupo(corrected)),9000);
  assert.throws(()=>editTransaction(corrected,'purchase',{name:purchase.name,financial:{date:purchase.date,kind:'expense',productId:'card',minor:9000}}),/cupo/);
  assert.throws(()=>applyTransactions(corrected,payment('overpayment',25000)),/cupo/);
  const normalized=applyTransactions(corrected,payment('remaining',10000));
  assert.equal(cupo(normalized).availableMinor,1000);
  assert.equal(cupo(applyTransactions(normalized,[{...purchase,id:'within',amount:{currency:'CLP',minor:-1000}}])).availableMinor,0);
  assert.throws(()=>applyTransactions(normalized,[{...purchase,id:'over',amount:{currency:'CLP',minor:-1001}}]),/cupo/);
});
test('edición manual conserva ID, origen, historial y vínculos; no cambia efectivo base ni tipo',()=>{
  let data=createDeposit(emptyFinancialData(owner));
  data=addLine(data);
  data=saveManualProduct(data,cardDraft(),'card',false);
  data=applyTransactions(data,[{id:'tx',productId:'card',name:'Compra ficticia',description:'Prueba',source:'manual',kind:'expense',date:'2026-12-10',amount:{currency:'CLP',minor:-500}}]);
  const card=data.products.find(p=>p.id==='card');
  assert.equal(card.creditBalances[0].usedMinor,20500);
  const renamed=saveManualProduct(data,{...newProductDraft(card),alias:'Tarjeta día a día',credits:newProductDraft(card).credits.map(b=>b.currency==='CLP'?{...b,limit:'200000'}:b)},'card',true);
  const result=renamed.products.find(p=>p.id==='card');
  assert.equal(result.id,card.id);assert.equal(result.source,card.source);
  assert.equal(result.creditBalances[0].availableMinor,179500);
  assert.deepEqual(renamed.transactions,data.transactions);
  assert.deepEqual(result.statementAmounts,card.statementAmounts);
  assert.throws(()=>saveManualProduct(data,setDraftInternational(newProductDraft(card),false),'card',true),/quitar una moneda/);
  assert.throws(()=>saveManualProduct(data,{...newProductDraft(card),type:'depositary'},'card',true),/tipo/);
  const cash=data.products.find(p=>p.systemManaged);
  const cashEdited=saveManualProduct(data,{...newProductDraft(cash),name:'Intento',balance:'900',alias:'Monedas'},cash.id,true).products.find(p=>p.id===cash.id);
  assert.equal(cashEdited.name,'Efectivo');assert.deepEqual(cashEdited.availableBalance,cash.availableBalance);
});
test('repositorio persiste vínculo, tarjeta, diseño y estrella de una cuenta sin tocar otro propietario',()=>{
  const store=new Map();
  const repo=createFinancialRepository(()=>({getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}));
  const original=repo.reset(owner);
  let data=createDeposit(original);
  data=addLine(data);
  const card=cardDraft();
  data=saveManualProduct(data,card,'card',false);
  data=setDefaultMovementProduct(data,'card');
  repo.save(owner,data,original);
  const reopened=repo.load(owner);
  assert.equal(defaultMovementProduct(reopened,'expense'),'card');
  assert.equal(reopened.products.find(p=>p.id==='line').linkedDepositAccountId,'deposit');
  assert.equal(reopened.products.find(p=>p.id==='card').appearance.pattern,'wave');
  assert.equal(reopened.products.find(p=>p.id==='card').appearance.textColor,cardTextColor(card.appearance.backgroundColor));
  assert.equal(repo.load('other-owner').products.length,1);
  assert.equal(repo.load('other-owner').defaultMovementProductId,undefined);
  const invalid={...reopened,products:reopened.products.map(p=>p.id==='line'?{...p,linkedDepositAccountId:'missing'}:p)};
  assert.throws(()=>repo.save(owner,invalid,reopened),/depósito activa/);
  assert.deepEqual(repo.load(owner),reopened);
  assert.equal(movementSources(reopened,'transfer').some(p=>p.id==='line'),true);
  assert.equal(movementSources(reopened,'income').some(p=>p.id==='line'),false);
  assert.equal(movementSources(reopened,'transfer').some(p=>p.id==='card'),false);
});
test('los diseños personalizados calculan texto de alto contraste y descartan color inválido',()=>{
  const l=(hex)=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4).reduce((s,c,i)=>s+c*[.2126,.7152,.0722][i],0);
  for(const {background,accent} of productPalettes){
    const visual=cardVisual({backgroundColor:background,accentColor:accent,pattern:'diagonal'});
    assert.equal(visual.pattern,'diagonal');
    const values=[l(visual.surface),l(visual.text)].sort((a,b)=>b-a);
    assert.ok((values[0]+.05)/(values[1]+.05)>=4.5);
    assert.ok(visual.opacity>=0&&visual.opacity<=.28);
  }
  assert.equal(cardVisual({backgroundColor:'url(invalid)'}),undefined);
  assert.throws(()=>saveManualProduct(emptyFinancialData(owner),{...cardDraft(),appearance:{backgroundColor:'red'}},'bad',false),/HEX/);
});
test('los diez estilos de tarjetas conservan su apariencia, contraste y persistencia por perfil',()=>{
  const store=new Map();
  const repo=createFinancialRepository(()=>({getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}));
  const original=repo.reset(owner);
  let data=original;
  const expected=['solid','rings','diagonal','wave','grid','dots','facets','aurora','dragon','japan'];
  assert.deepEqual(cardPatterns.map(p=>p.key),expected);
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  const luminance=channels=>channels.map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4).reduce((s,c,i)=>s+c*[.2126,.7152,.0722][i],0);
  for(const pattern of expected){
    for(const {background,accent} of productPalettes){
      const visual=cardVisual({backgroundColor:background,accentColor:accent,pattern});
      assert.equal(visual.pattern,pattern);
      for(const step of [0,.25,.5,.75,1]){
        const opacity=visual.opacity*step;
        const decorated=luminance(rgb(visual.surface).map((c,i)=>c*(1-opacity)+rgb(accent)[i]*opacity));
        const text=luminance(rgb(visual.text));
        assert.ok((Math.max(decorated,text)+.05)/(Math.min(decorated,text)+.05)>=4.5);
      }
    }
    data=saveManualProduct(data,{...newProductDraft(),name:'Cuenta ficticia',appearance:{backgroundColor:'#98224B',accentColor:'#F9ADC9',pattern}},pattern,false);
  }
  repo.save(owner,data,original);
  const reopened=repo.load(owner);
  for(const pattern of expected)assert.deepEqual(reopened.products.find(p=>p.id===pattern).appearance,{backgroundColor:'#98224B',accentColor:'#F9ADC9',pattern,textColor:'#FFFFFF'});
  assert.equal(repo.load('another-owner').products.length,1);
  assert.throws(()=>saveManualProduct(data,{...newProductDraft(),name:'Cuenta ficticia',appearance:{backgroundColor:'#98224B',pattern:'unknown'}},'invalid',false),/diseño válido/);
});
test('texto blanco automático en verde intenso, elección explícita y contraste conservado al guardar',()=>{
  const background='#3D9D0A', accent='#B1E68B';
  const auto=cardVisual({backgroundColor:background,accentColor:accent,pattern:'facets',textColor:'#000000'});
  assert.equal(auto.text,'#FFFFFF'); // A legacy cached color is not a manual preference.
  assert.equal(auto.background,background);
  assert.notEqual(auto.surface,background);
  const l=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4).reduce((s,c,i)=>s+c*[.2126,.7152,.0722][i],0);
  for(const textColor of ['#FFFFFF','#000000','#9934CD','#777777']){
    const custom={backgroundColor:background,accentColor:accent,pattern:'facets',textColorMode:'custom',textColor};
    const visual=cardVisual(custom);
    assert.equal(visual.text,textColor);
    assert.ok((Math.max(l(visual.surface),l(textColor))+.05)/(Math.min(l(visual.surface),l(textColor))+.05)>=4.5);
    const saved=saveManualProduct(emptyFinancialData(owner),{...cardDraft(),appearance:custom},'card',false).products.find(p=>p.id==='card');
    assert.deepEqual(saved.appearance,custom);
  }
  assert.throws(()=>saveManualProduct(emptyFinancialData(owner),{...cardDraft(),appearance:{backgroundColor:background,textColorMode:'custom',textColor:'white'}},'bad',false),/texto HEX/);
});
