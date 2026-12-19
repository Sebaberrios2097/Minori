import type { AccountKind, CardPattern, CreditBalance, CreditStatementAmount, Currency, FinancialData, FinancialProduct, ProductAppearance, ProductType } from './models';
import { currencyFactors } from './finance.ts';
import { isCommitmentDate } from './commitments.ts';
import { institutionByCode } from './institutions.ts';
import { validateStatementHistory } from './card-statements.ts';
import { isMonthlyDay, suggestedCardDays } from './card-schedule.ts';
import { clpInputDigits } from './money-input.ts';

export const isCreditProduct = (product: Pick<FinancialProduct,'type'>) => product.type === 'credit-card' || product.type === 'credit-line';
export const availableCredit = (limitMinor:number, usedMinor:number) => Math.max(0, limitMinor-usedMinor);
export const creditExcess = ({limitMinor,usedMinor}:Pick<CreditBalance,'limitMinor'|'usedMinor'>) => Math.max(0, usedMinor-limitMinor);
export const accountKinds: Record<AccountKind,string> = { checking:'Corriente', sight:'Vista', savings:'Ahorro', wallet:'Billetera digital', other:'Otra' };
export const cardBrands = ['VISA','MASTERCARD','AMEX','UNKNOWN'] as const;
export const cardPatterns: { key: CardPattern; label: string }[] = [
  {key:'solid',label:'Liso'},{key:'rings',label:'Anillos'},{key:'diagonal',label:'Diagonal'},{key:'wave',label:'Ondas'},
  {key:'grid',label:'Trama'},{key:'dots',label:'Constelación'},{key:'facets',label:'Facetas'},{key:'aurora',label:'Aurora'},
  {key:'dragon',label:'Dragón'},{key:'japan',label:'Japón'},
];
export const productPalettes = [
  { label:'Violeta', background:'#5720B3', accent:'#FC7A26' },
  { label:'Océano', background:'#153F79', accent:'#58C6EA' },
  { label:'Bosque', background:'#145742', accent:'#9CE2B0' },
  { label:'Grafito', background:'#283047', accent:'#B6C3E0' },
  { label:'Cereza', background:'#98224B', accent:'#F9ADC9' },
  { label:'Arena', background:'#F0D5AA', accent:'#9B5218' },
] as const;
const validColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const rgb = (color:string) => [1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255);
const luminanceOf = (channels:number[]) => channels.map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4).reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0);
const contrastRatio=(a:number,b:number)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
const asHex=(channels:number[])=>'#'+channels.map(c=>Math.round(c*255).toString(16).padStart(2,'0')).join('').toUpperCase();
export function cardTextColor(background: string) {
  if (!validColor(background)) return '#FFFFFF';
  const channels=rgb(background),luminance=luminanceOf(channels);
  // Vivid mid-tone card colors (such as green) are usually more legible and
  // visually consistent with white lettering plus a small contrast adjustment.
  const high=Math.max(...channels),low=Math.min(...channels);
  if(high-low>=.35&&luminance<=.38)return '#FFFFFF';
  return (luminance+.05)/.05 >= 1.05/(luminance+.05) ? '#000000' : '#FFFFFF';
}
export function cardVisual(appearance?: ProductAppearance) {
  if (!validColor(appearance?.backgroundColor)) return undefined;
  const background=appearance.backgroundColor;
  const text=appearance.textColorMode==='custom'&&validColor(appearance.textColor)?appearance.textColor:cardTextColor(background);
  const accent=validColor(appearance.accentColor)?appearance.accentColor:text;
  const textLuminance=luminanceOf(rgb(text));
  const original=rgb(background);
  // Preserve the chosen text color. If the surface lacks contrast, gently tint
  // the rendered background toward black or white; the saved palette is unchanged.
  let surface=background;
  if(contrastRatio(luminanceOf(original),textLuminance)<4.5){
    const target=contrastRatio(0,textLuminance)>=contrastRatio(1,textLuminance)?0:1;
    const desired=Math.min(5.2,contrastRatio(target,textLuminance));
    for(let step=1;step<=100;step++){
      surface=asHex(original.map(c=>c*(1-step/100)+target*step/100));
      if(contrastRatio(luminanceOf(rgb(surface)),textLuminance)>=desired-1e-9)break;
    }
  }
  const base=rgb(surface), decorative=rgb(accent);
  // Bound decorative opacity so even text drawn over a pattern stays readable.
  const pattern=cardPatterns.find(p=>p.key===appearance.pattern)?.key??'rings';
  let opacity=(pattern==='dragon'||pattern==='japan') ? .48 : .28;
  const contrast=(alpha:number)=>{
    const l=luminanceOf(base.map((c,i)=>c*(1-alpha)+decorative[i]*alpha));
    return contrastRatio(l,textLuminance);
  };
  while(opacity>0&&[.25,.5,.75,1].some(step=>contrast(opacity*step)<4.5))opacity=Math.max(0,opacity-.02);
  return {background,surface,accent,text,opacity,pattern};
}

export interface CreditDraft {
  currency:Currency; limit:string; used:string; billed:string; minimum:string;
}
export interface ProductDraft {
  type:ProductType; accountKind:AccountKind; name:string; alias:string; institutionName:string; institutionCode?:string; last4:string; cardBrand:NonNullable<FinancialProduct['cardBrand']>;
  cardBlocked:boolean; cardDelinquency:NonNullable<FinancialProduct['cardDelinquency']>;
  linkedDepositAccountId:string; balance:string; credits:CreditDraft[];
  nextBillingDate:string; lastBillingDate:string; paymentDueDate:string; nextPaymentDueDate:string;
  billingDay:string; paymentDay:string;
  billingMode:'fixed'|'business'|'variable'; paymentMode:'fixed'|'business'|'variable';
  appearance?:ProductAppearance;
}
const blankCredit = (currency:Currency):CreditDraft=>({currency,limit:'',used:'0',billed:'',minimum:''});
export function minorAsInput(value:number|undefined,currency:Currency):string {
  if(value===undefined)return '';
  const factor=currencyFactors[currency];
  if(factor===1)return String(value);
  const digits=String(factor).length-1;
  const amount=BigInt(value), units=BigInt(factor);
  const whole=amount/units, remainder=amount%units;
  return (value<0&&whole===0n?'-':'')+whole+'.'+(remainder<0n?-remainder:remainder).toString().padStart(digits,'0');
}
/** Parse monetary input exactly; only CLP accepts correctly grouped thousands. */
export function parseProductAmount(raw:string,currency:Currency,field:string):number {
  const text=currency==='CLP'?clpInputDigits(raw):raw.trim().replace(',','.');
  if(text===null)throw new Error(field+': ingresa un monto válido en '+currency+'.');
  const digits=String(currencyFactors[currency]).length-1;
  const pattern=digits===0?/^\d+$/:new RegExp('^\\d+(?:\\.\\d{1,'+digits+'})?$');
  if(text.length>30||!pattern.test(text))throw new Error(field+': ingresa un monto válido en '+currency+'.');
  const [whole,fraction='']=text.split('.');
  const minor=BigInt(whole)*BigInt(currencyFactors[currency])+BigInt(fraction.padEnd(digits,'0')||'0');
  if(minor>BigInt(Number.MAX_SAFE_INTEGER))throw new Error(field+': el monto supera el rango permitido.');
  return Number(minor);
}

export function parseDepositBalance(raw:string,currency:Currency):number {
  const value=raw.trim();
  return value.startsWith('-')?-parseProductAmount(value.slice(1),currency,'Saldo'):parseProductAmount(value,currency,'Saldo');
}
export function hasLinkedLine(data:FinancialData,account:FinancialProduct) {
  return account.type==='depositary'&&data.products.some(p=>p.active&&p.type==='credit-line'&&p.linkedDepositAccountId===account.id&&p.creditBalances.some(b=>b.currency===account.availableBalance?.currency));
}
export function newProductDraft(product?:FinancialProduct,initialType:ProductType='depositary'):ProductDraft {
  return {
    type:product?.type??initialType,accountKind:product?.accountKind??'checking',name:product?.name??'',alias:product?.alias??'',institutionName:product?.institutionName??'',institutionCode:product?.institutionCode,last4:product?.last4??'',cardBrand:product?.cardBrand??'UNKNOWN',
    cardBlocked:product?.cardBlocked??false,cardDelinquency:product?.cardDelinquency??'automatic',
    linkedDepositAccountId:product?.linkedDepositAccountId??'',balance:minorAsInput(product?.availableBalance?.minor??0,product?.availableBalance?.currency??'CLP'),
    credits:product?.creditBalances.length?product.creditBalances.map(b=>{
      const statement=product.statementAmounts?.find(a=>a.currency===b.currency);
      return {currency:b.currency,limit:minorAsInput(b.limitMinor,b.currency),used:minorAsInput(b.usedMinor,b.currency),billed:minorAsInput(statement?.billedMinor,b.currency),minimum:minorAsInput(statement?.minimumPaymentMinor,b.currency)};
    }):[blankCredit('CLP')],
    nextBillingDate:product?.nextBillingDate??'',lastBillingDate:product?.lastBillingDate??'',paymentDueDate:product?.paymentDueDate??'',nextPaymentDueDate:product?.nextPaymentDueDate??'',...suggestedCardDays(product),billingMode:product?.billingMode??'fixed',paymentMode:product?.paymentMode??'fixed',appearance:product?.appearance?{...product.appearance}:undefined,
  };
}
export function setDraftInternational(draft:ProductDraft,enabled:boolean):ProductDraft {
  return {...draft,credits:enabled?(draft.credits.some(b=>b.currency==='USD')?draft.credits:[...draft.credits,blankCredit('USD')]):draft.credits.filter(b=>b.currency!=='USD')};
}
const safeNonnegative=(value:number)=>Number.isSafeInteger(value)&&value>=0;
/** Legacy snapshots stored the signed difference. Only normalize that known representation. */
export function migrateCreditAvailability(data:FinancialData):FinancialData {
  let changed=false;
  const products=data.products.map(p=>{
    if(!isCreditProduct(p))return p;
    let productChanged=false;
    const balances=p.creditBalances.map(b=>{
      if(safeNonnegative(b.limitMinor)&&safeNonnegative(b.usedMinor)&&b.usedMinor>b.limitMinor&&b.availableMinor===b.limitMinor-b.usedMinor){
        changed=productChanged=true;return {...b,availableMinor:0};
      }
      return b;
    });
    return productChanged?{...p,creditBalances:balances}:p;
  });
  return changed?{...data,products}:data;
}
function validDate(value:string|undefined,field:string) {
  if(value!==undefined&&!isCommitmentDate(value))throw new Error(field+': ingresa una fecha válida.');
}
function validateCredit(product:FinancialProduct) {
  if(!product.creditBalances.length||new Set(product.creditBalances.map(b=>b.currency)).size!==product.creditBalances.length)throw new Error('Define un cupo único por moneda.');
  if(product.availableBalance)throw new Error('El cupo de crédito no es saldo disponible de una cuenta.');
  for(const b of product.creditBalances){
    if(!Object.hasOwn(currencyFactors,b.currency)||!safeNonnegative(b.limitMinor)||!safeNonnegative(b.usedMinor)||b.availableMinor!==availableCredit(b.limitMinor,b.usedMinor))throw new Error('El cupo total y el utilizado deben ser montos no negativos válidos; el disponible es la diferencia por moneda, con mínimo cero.');
  }
  if(product.type!=='credit-card'&&(product.billingMode||product.paymentMode||product.lastBillingDate||product.nextBillingDate||product.paymentDueDate||product.nextPaymentDueDate||product.billingDay!==undefined||product.paymentDay!==undefined||product.statementAmounts?.length||product.statementHistory?.length))throw new Error('La facturación solo corresponde a tarjetas de crédito.');
  if(product.type==='credit-card'){
    if([product.billingMode,product.paymentMode].some(m=>m!==undefined&&!['fixed','business','variable'].includes(m)))throw new Error('Modalidad de fecha inválida.');
    if([product.billingDay,product.paymentDay].some(d=>d!==undefined&&!isMonthlyDay(d)))throw new Error('Día mensual inválido.');
    validDate(product.lastBillingDate,'Último cierre');validDate(product.nextBillingDate,'Próximo cierre');validDate(product.paymentDueDate,'Vencimiento del pago');
    if(product.lastBillingDate&&product.nextBillingDate&&product.nextBillingDate<=product.lastBillingDate)throw new Error('El próximo cierre debe ser posterior al último cierre.');
    if(product.lastBillingDate&&product.paymentDueDate&&product.paymentDueDate<product.lastBillingDate)throw new Error('El vencimiento no puede ser anterior al cierre facturado.');
    validDate(product.nextPaymentDueDate,'Pago del próximo cierre');
    if(product.nextPaymentDueDate&&(!product.nextBillingDate||product.nextPaymentDueDate<product.nextBillingDate))throw new Error('El pago del próximo cierre requiere una fecha de cierre y no puede ser anterior a ella.');
    const amounts=product.statementAmounts??[];
    if(new Set(amounts.map(a=>a.currency)).size!==amounts.length)throw new Error('El monto facturado debe ser único por moneda.');
    for(const a of amounts){
      if(!product.creditBalances.some(b=>b.currency===a.currency)||!safeNonnegative(a.billedMinor)||(a.minimumPaymentMinor!==undefined&&(!safeNonnegative(a.minimumPaymentMinor)||a.minimumPaymentMinor>a.billedMinor)))throw new Error('El pago mínimo no puede superar el monto facturado y debe corresponder a una moneda del cupo.');
    }
  }
}
export function validateProductLinks(data:FinancialData) {
  for(const product of data.products){
    if(product.cardDelinquency!==undefined&&!['automatic','current','overdue'].includes(product.cardDelinquency)||product.cardBlocked!==undefined&&typeof product.cardBlocked!=='boolean'||product.type!=='credit-card'&&(product.cardBlocked!==undefined||product.cardDelinquency!==undefined))throw new Error('Estado de tarjeta inválido.');
    if((product.availableBalance?.minor??0)<0&&!hasLinkedLine(data,product))throw new Error("Solo una cuenta de depósito con línea de crédito vinculada puede tener saldo negativo.");
    if(!product.linkedDepositAccountId)continue;
    if(product.type!=='credit-line'||!data.products.some(p=>p.id===product.linkedDepositAccountId&&p.id!==product.id&&p.type==='depositary'&&p.active))throw new Error('La línea de crédito solo puede vincularse a una cuenta de depósito activa de este perfil.');
  }
}

export function validateProductChanges(data:FinancialData,previous:FinancialData) {
  validateProductLinks(data);
  if(new Set(data.products.map(p=>p.id)).size!==data.products.length)throw new Error('Identificadores de productos duplicados.');
  for(const p of data.products){
    const old=previous.products.find(o=>o.id===p.id);
    if(JSON.stringify(old)===JSON.stringify(p))continue;
    if(old&&old.type!==p.type)throw new Error('No se puede cambiar el tipo de un producto existente.');
    if(old&&p.source!==old.source)throw new Error('No se puede cambiar el origen de un producto.');
    if(old&&old.creditBalances.some(b=>!p.creditBalances.some(n=>n.currency===b.currency)&&(b.usedMinor>0||old.statementAmounts?.some(a=>a.currency===b.currency&&a.billedMinor>0)||data.transactions.some(t=>t.productId===p.id&&t.amount.currency===b.currency)||previous.transactions.some(t=>t.productId===p.id&&t.amount.currency===b.currency))))throw new Error('No se puede quitar una moneda con cupo utilizado, monto facturado o movimientos registrados.');
    if(p.appearance?.backgroundColor!==undefined&&!validColor(p.appearance.backgroundColor))throw new Error('Elige un color de fondo HEX válido.');
    if(p.appearance?.accentColor!==undefined&&!validColor(p.appearance.accentColor))throw new Error('Elige un color de acento HEX válido.');
    if(p.appearance?.textColorMode!==undefined&&(p.appearance.textColorMode!=='custom'||!validColor(p.appearance.textColor)))throw new Error('Elige un color de texto HEX válido.');
    if(p.appearance?.pattern!==undefined&&!cardPatterns.some(x=>x.key===p.appearance!.pattern))throw new Error('Elige un diseño válido.');
    if(p.source==='manual'){
      if(!p.name.trim()||p.name.length>70||(p.alias?.length??0)>40||(p.institutionName?.length??0)>60||(p.last4!==undefined&&!/^\d{4}$/.test(p.last4)))throw new Error('Revisa nombre, alias, institución y últimos cuatro dígitos.');
      if(p.institutionCode&&(p.institutionCode!==old?.institutionCode||p.institutionName!==old?.institutionName)){
        const institution=institutionByCode(p.institutionCode);
        if(!institution||institution.name!==p.institutionName)throw new Error('Selecciona una institución válida del catálogo.');
      }
      if(p.accountKind!==undefined&&!Object.hasOwn(accountKinds,p.accountKind))throw new Error('Clase de cuenta inválida.');
      if(p.cardBrand!==undefined&&!cardBrands.includes(p.cardBrand))throw new Error('Marca de tarjeta inválida.');
      if(p.type!=='credit-card'&&(p.billingMode||p.paymentMode||p.lastBillingDate||p.nextBillingDate||p.paymentDueDate||p.nextPaymentDueDate||p.billingDay!==undefined||p.paymentDay!==undefined||p.statementAmounts?.length||p.statementHistory?.length))throw new Error('La facturación solo corresponde a tarjetas de crédito.');
      validateStatementHistory(p);
      if(isCreditProduct(p))validateCredit(p);
      else if(p.creditBalances.length||!p.availableBalance||!Object.hasOwn(currencyFactors,p.availableBalance.currency)||!Number.isSafeInteger(p.availableBalance.minor))throw new Error('El saldo debe ser un monto válido y no puede incluir cupo de crédito.');
    }
  }
}
/** Edit the recorded balance/cup snapshot, not historical movements or inferred bank statements. */
export function saveManualProduct(data:FinancialData,draft:ProductDraft,id:string,editing:boolean,linkedLine?:FinancialProduct):FinancialData {
  const existing=data.products.find(p=>p.id===id);
  if(editing?(!existing||!existing.active||existing.source!=='manual'):!!existing)throw new Error('El producto no está disponible para esta operación.');
  if(editing&&existing!.type!==draft.type)throw new Error('El tipo de producto no se puede cambiar.');
  if(!editing&&!['depositary','credit-card','credit-line','other'].includes(draft.type))throw new Error('Este producto no se puede crear manualmente.');
  if(!editing&&draft.type==='credit-line')throw new Error('Agrega la línea de crédito desde su cuenta de depósito.');
  if(existing?.type==='credit-line'&&existing.linkedDepositAccountId&&draft.linkedDepositAccountId!==existing.linkedDepositAccountId)throw new Error('La línea debe permanecer vinculada a su cuenta de depósito.');
  if(linkedLine&&(draft.type!=='depositary'||linkedLine.type!=='credit-line'||linkedLine.linkedDepositAccountId!==id))throw new Error('La línea debe pertenecer a la cuenta de depósito que se está guardando.');
  const credit=isCreditProduct(draft);
  const billingDay=draft.type==='credit-card'&&draft.billingDay!==''?Number(draft.billingDay):undefined;
  const paymentDay=draft.type==='credit-card'&&draft.paymentDay!==''?Number(draft.paymentDay):undefined;
  if([billingDay,paymentDay].some(d=>d!==undefined&&!isMonthlyDay(d)))throw new Error('Día mensual inválido.');

  const balances:CreditBalance[]=credit?draft.credits.map(b=>{
    const limitMinor=parseProductAmount(b.limit,b.currency,'Cupo total');
    const usedMinor=parseProductAmount(b.used,b.currency,'Cupo utilizado');
    return {currency:b.currency,limitMinor,usedMinor,availableMinor:availableCredit(limitMinor,usedMinor)};
  }):[];
  const amounts:CreditStatementAmount[]=draft.type==='credit-card'?draft.credits.filter(b=>b.billed.trim()||b.minimum.trim()).map(b=>{
    if(!b.billed.trim())throw new Error('Indica el monto facturado antes de registrar un pago mínimo.');
    return {currency:b.currency,billedMinor:parseProductAmount(b.billed,b.currency,'Monto facturado'),minimumPaymentMinor:b.minimum.trim()?parseProductAmount(b.minimum,b.currency,'Pago mínimo'):undefined};
  }):[];
  const appearance=draft.appearance?{...draft.appearance,textColor:draft.appearance.textColorMode==='custom'?draft.appearance.textColor:draft.appearance.backgroundColor?cardTextColor(draft.appearance.backgroundColor):undefined}:undefined;
  const product:FinancialProduct={
    ...existing,id,name:existing?.systemManaged?existing.name:draft.name.trim(),alias:draft.alias.trim()||undefined,institutionName:existing?.systemManaged?undefined:draft.institutionName.trim()||undefined,
    institutionCode:existing?.systemManaged?undefined:draft.institutionCode,
    country:'CL',type:draft.type,accountKind:draft.type==='depositary'?draft.accountKind:undefined,last4:existing?.systemManaged?undefined:draft.last4.trim()||undefined,
    cardBlocked:draft.type==='credit-card'&&draft.cardBlocked?true:undefined,cardDelinquency:draft.type==='credit-card'&&draft.cardDelinquency!=='automatic'?draft.cardDelinquency:undefined,
    cardBrand:draft.type==='credit-card'&&draft.cardBrand!=='UNKNOWN'?draft.cardBrand:undefined,
    linkedDepositAccountId:draft.type==='credit-line'?draft.linkedDepositAccountId||undefined:undefined,
    availableBalance:credit?undefined:existing?.systemManaged?existing.availableBalance:{currency:existing?.availableBalance?.currency??'CLP',minor:draft.type==='depositary'?parseDepositBalance(draft.balance,existing?.availableBalance?.currency??'CLP'):parseProductAmount(draft.balance,existing?.availableBalance?.currency??'CLP','Saldo')},
    creditBalances:balances,source:'manual',active:true,appearance,
    billingDay,paymentDay,billingMode:draft.type==='credit-card'?draft.billingMode:undefined,paymentMode:draft.type==='credit-card'?draft.paymentMode:undefined,
    nextBillingDate:draft.type==='credit-card'?draft.nextBillingDate||undefined:undefined,lastBillingDate:draft.type==='credit-card'?draft.lastBillingDate||undefined:undefined,paymentDueDate:draft.type==='credit-card'?draft.paymentDueDate||undefined:undefined,
    nextPaymentDueDate:draft.type==='credit-card'?draft.nextPaymentDueDate||undefined:undefined,
    statementAmounts:existing&&JSON.stringify(existing.statementAmounts??[])===JSON.stringify(amounts)?existing.statementAmounts:amounts.length?amounts:undefined,
  };
  if(!editing&&!product.creditBalances.some(b=>b.currency==='CLP')&&credit)throw new Error('Define el cupo nacional en CLP.');
  const next={...data,products:editing?data.products.map(p=>p.id===id?product:p):[...data.products,product]};
  const combined=linkedLine?{...next,products:[...next.products,linkedLine]}:next;
  validateProductChanges(combined,data);
  return combined;
}
