import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Check, ChevronLeft, ChevronRight, CreditCard, Landmark, Palette, PencilLine, Wallet, X } from 'lucide-react';
import { useData } from '../app/providers';
import { ProductCard, SideDrawer } from '../components/ui';
import type { CloseDialog } from '../components/modal-dialog';
import { InlineSelect } from '../components/inline-select';
import { AmountInput } from '../components/amount-input';
import { InstitutionSelect } from '../components/institution-select';
import { productAppearanceProps } from '../components/product-appearance';
import { formatMoney, productLabel, moneyDate } from '../domain/finance';
import { isCommitmentDate } from '../domain/commitments';
import { hasCardSchedule } from '../domain/card-schedule';
import { accountKinds, availableCredit, cardBrands, cardPatterns, cardVisual, creditExcess, isCreditProduct, newProductDraft, parseDepositBalance, parseProductAmount, productPalettes, saveManualProduct, setDraftInternational, type CreditDraft, type ProductDraft } from '../domain/products';
import type { AccountKind, CardPattern, Currency, FinancialProduct, ProductAppearance, ProductType } from '../domain/models';

const types = [
  {type:'depositary',label:'Cuenta de depósito',icon:Landmark},
  {type:'credit-card',label:'Tarjeta de crédito',icon:CreditCard},
  {type:'other',label:'Otro producto',icon:Wallet},
] as const;
const monthlyDayOptions=[{value:'',label:'Sin configurar'},...Array.from({length:31},(_,i)=>({value:String(i+1),label:'Día '+(i+1)}))];
export function AmountRow({label,value,onChange,currency,placeholder='0',optional=false,allowNegative=false}: {label:string;value:string;onChange:(value:string)=>void;currency:Currency;placeholder?:string;optional?:boolean;allowNegative?:boolean}) {
  return <label className="product-editor-row amount-editor-row">
    <span>{label}{optional&&<small> (opcional)</small>}</span>
    <span className="inline-amount"><AmountInput aria-label={label+' '+currency} currency={currency} allowNegative={allowNegative} value={value} onValueChange={onChange} placeholder={placeholder} required={!optional}/><small>{currency}</small></span>
  </label>;
}
export function DateRow({label,value,onChange,required=false}: {label:string;value:string;onChange:(value:string)=>void;required?:boolean}) {
  return <label className="product-editor-row date-editor-row"><span>{label}</span><input aria-label={label} type="date" required={required} value={value} onChange={e=>onChange(e.target.value)}/></label>;
}
function EditorSection({title,children,action}: {title:string;children:ReactNode;action?:ReactNode}) {
  return <section className="product-editor-section"><header><h3>{title}</h3>{action}</header>{children}</section>;
}
function safeMinor(value:string,currency:Currency) {
  try{return parseProductAmount(value,currency,'Monto');}catch{return undefined;}
}
function CreditEditor({value,onChange}: {value:CreditDraft;onChange:(patch:Partial<CreditDraft>)=>void}) {
  const limit=safeMinor(value.limit,value.currency),used=safeMinor(value.used,value.currency);
  const available=limit!==undefined&&used!==undefined?availableCredit(limit,used):undefined;
  const excess=limit!==undefined&&used!==undefined?creditExcess({limitMinor:limit,usedMinor:used}):0;
  const exceeded=excess>0;
  return <div className="credit-editor-block">
    <h4 className="credit-editor-heading">{value.currency==='CLP'?'Cupo nacional':value.currency==='USD'?'Cupo internacional':'Cupo '+value.currency}<span className="badge">{value.currency}</span></h4>
    <div className="product-editor-fields">
      <AmountRow label="Cupo total" currency={value.currency} value={value.limit} onChange={limit=>onChange({limit})}/>
      <AmountRow label="Cupo utilizado" currency={value.currency} value={value.used} onChange={used=>onChange({used})}/>
      <div className={'product-editor-row credit-available'+(exceeded?' is-over-limit':'')}><span>Disponible</span><strong>{available===undefined?'-':formatMoney({minor:available,currency:value.currency})}</strong></div>
    </div>
    {exceeded&&<p className="credit-excess-notice">Cupo excedido en <strong>{formatMoney({minor:excess,currency:value.currency})}</strong>. Puedes guardar este estado.</p>}
  </div>;
}
function PatternCarousel({appearance,selected,onChange}: {appearance:ProductAppearance;selected?:CardPattern;onChange:(pattern:CardPattern)=>void}) {
  const rail=useRef<HTMLDivElement>(null);
  const railId=useId();
  const [edges,setEdges]=useState({previous:false,next:true});
  const updateEdges=()=>{
    const el=rail.current;
    if(!el)return;
    const previous=el.scrollLeft>2,next=el.scrollLeft+el.clientWidth<el.scrollWidth-2;
    setEdges(old=>old.previous===previous&&old.next===next?old:{previous,next});
  };
  const reveal=(el:HTMLDivElement,button:HTMLButtonElement)=>{
    const bounds=el.getBoundingClientRect(),item=button.getBoundingClientRect();
    const left=item.left-bounds.left-4,right=item.right-bounds.right+4;
    if(left<0)el.scrollLeft+=left;
    else if(right>0)el.scrollLeft+=right;
  };
  useEffect(()=>{
    const el=rail.current;
    if(!el)return;
    const observer=new ResizeObserver(updateEdges);
    observer.observe(el);
    updateEdges();
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>{
      const el=rail.current,button=el?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
      if(el&&button)reveal(el,button);
      updateEdges();
    });
    return ()=>cancelAnimationFrame(frame);
  },[selected]);
  const scroll=(direction:number)=>{
    const el=rail.current,button=el?.querySelector('button');
    if(!el||!button)return;
    const gap=parseFloat(getComputedStyle(el).columnGap)||0;
    el.scrollBy({left:direction*(button.getBoundingClientRect().width+gap),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  };
  return <div className="product-pattern-carousel">
    <button className="icon-button product-pattern-arrow" type="button" aria-label="Diseños anteriores" aria-controls={railId} disabled={!edges.previous} onClick={()=>scroll(-1)}><ChevronLeft size={19} aria-hidden="true"/></button>
    <div className="product-design-pattern-rail" id={railId} ref={rail} role="group" aria-label="Estilo de tarjeta" onScroll={updateEdges} onKeyDown={event=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
      const buttons=Array.from(event.currentTarget.querySelectorAll('button'));
      const index=buttons.indexOf(event.target as HTMLButtonElement);
      if(index<0)return;
      event.preventDefault();
      const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:Math.max(0,Math.min(buttons.length-1,index+(event.key==='ArrowRight'?1:-1)));
      buttons[next]?.focus({preventScroll:true});
      if(buttons[next])reveal(event.currentTarget,buttons[next]);
    }}>
      {cardPatterns.map(p=>{
        const visual=productAppearanceProps({source:'manual',appearance:{...appearance,pattern:p.key}});
        const isSelected=selected===p.key;
        return <button key={p.key} type="button" aria-pressed={isSelected} onClick={()=>onChange(p.key)}>
          <span className={'design-pattern-swatch payment-product-face'+visual.className} style={visual.style} aria-hidden="true"/>
          <span>{p.label}</span>{isSelected&&<Check size={14} className="design-pattern-check" aria-hidden="true"/>}
        </button>;
      })}
    </div>
    <button className="icon-button product-pattern-arrow" type="button" aria-label="Diseños siguientes" aria-controls={railId} disabled={!edges.next} onClick={()=>scroll(1)}><ChevronRight size={19} aria-hidden="true"/></button>
  </div>;
}

function AppearanceEditor({appearance,onChange,preview}: {appearance?:ProductAppearance;onChange:(value:ProductAppearance|undefined)=>void;preview:ReactNode}) {
  const active=appearance?.backgroundColor;
  const current=appearance??{backgroundColor:productPalettes[0].background,accentColor:productPalettes[0].accent,pattern:'rings' as CardPattern};
  const customize=(patch:Partial<ProductAppearance>)=>onChange({...current,...patch});
  const visual=cardVisual(current);
  const customText=appearance?.textColorMode==='custom';
  const chooseText=(textColor:string)=>customize({textColorMode:'custom',textColor});
  return <EditorSection title="Personalizar diseño" action={active&&<button type="button" className="text-link" onClick={()=>onChange(undefined)}><X size={14}/> Restablecer</button>}>
    <section className="product-design-preview" aria-label="Vista previa del producto">{preview}</section>
    <div className="design-palettes" role="group" aria-label="Paletas de color">
      <button type="button" title="Diseño estándar" aria-label="Diseño estándar" aria-pressed={!active} className="design-standard" onClick={()=>onChange(undefined)}><Palette size={19}/>{!active&&<Check size={14}/>}</button>
      {productPalettes.map(p=><button key={p.label} type="button" className="design-palette" title={p.label} aria-label={p.label} aria-pressed={active===p.background} style={{background:p.background,borderColor:p.accent}} onClick={()=>customize({backgroundColor:p.background,accentColor:p.accent})}>{active===p.background&&<Check size={19}/>}</button>)}
    </div>
    {active&&<>
      <div className="design-colors">
        <label><span>Fondo</span><input aria-label="Color de fondo" type="color" value={active} onChange={e=>customize({backgroundColor:e.target.value.toUpperCase()})}/></label>
        <label><span>Acento</span><input aria-label="Color de acento" type="color" value={appearance?.accentColor??'#FC7A26'} onChange={e=>customize({accentColor:e.target.value.toUpperCase()})}/></label>
      </div>
      <div className="design-text-color">
        <span>Color del texto</span>
        <div className="design-text-options" role="group" aria-label="Color del texto de la tarjeta">
          <button type="button" aria-pressed={!customText} onClick={()=>customize({textColorMode:undefined,textColor:undefined})}>Automático</button>
          <button type="button" aria-pressed={customText&&appearance?.textColor?.toUpperCase()==='#FFFFFF'} onClick={()=>chooseText('#FFFFFF')}><i className="text-swatch white"/> Blanco</button>
          <button type="button" aria-pressed={customText&&appearance?.textColor?.toUpperCase()==='#000000'} onClick={()=>chooseText('#000000')}><i className="text-swatch black"/> Negro</button>
          <label className="design-text-custom"><input aria-label="Color de texto personalizado" type="color" value={visual?.text??'#FFFFFF'} onChange={e=>chooseText(e.target.value.toUpperCase())}/><span>Personalizado</span></label>
        </div>
        {visual&&visual.surface.toUpperCase()!==visual.background.toUpperCase()&&<p className="form-help">El fondo se ajusta para mantener el contraste del texto seleccionado.</p>}
      </div>
    </>}
    <PatternCarousel appearance={current} selected={active?(appearance?.pattern??'rings'):undefined} onChange={pattern=>customize({pattern})}/>
  </EditorSection>;
}

export function AccountForm({ onClose, product, initialType='depositary',initialAddLine=false }: { onClose:()=>void; product?:FinancialProduct; initialType?:ProductType;initialAddLine?:boolean }) {
  const { data, update }=useData();
  const [draft,setDraft]=useState(()=>newProductDraft(product,initialType));
  const [reconcile,setReconcile]=useState(false);
  const [addLine,setAddLine]=useState(initialAddLine);
  const [lineName,setLineName]=useState("");
  const [lineCredit,setLineCredit]=useState<CreditDraft>({currency:"CLP",limit:"",used:"0",billed:"",minimum:""});
  const [referenceDate,setReferenceDate]=useState(()=>product?.balanceReferenceDate??moneyDate());
  const [error,setError]=useState('');
  const credit=isCreditProduct(draft),card=draft.type==='credit-card',cash=draft.type==='cash';
  const change=(patch:Partial<ProductDraft>)=>{setDraft(d=>({...d,...patch}));setError('');};
  const changeCredit=(currency:Currency,patch:Partial<CreditDraft>)=>{setDraft(d=>({...d,credits:d.credits.map(b=>b.currency===currency?{...b,...patch}:b)}));setError('');};
  const changeType=(type:ProductType)=>{setAddLine(false);setDraft(d=>({...newProductDraft(undefined,type),name:d.name,alias:d.alias,institutionName:d.institutionName,institutionCode:d.institutionCode,last4:d.last4,appearance:d.appearance}));setError('');};
  const depositAccounts=data.products.filter(p=>p.active&&p.type==='depositary');
  const balanceCurrency=product?.availableBalance?.currency??'CLP';
  const deposit=draft.type==='depositary';
  const linkedLines=data.products.filter(p=>p.active&&p.type==='credit-line'&&p.linkedDepositAccountId===product?.id&&!!product);
  const mayOverdraft=deposit&&(addLine&&balanceCurrency==='CLP'||linkedLines.some(p=>p.creditBalances.some(b=>b.currency===balanceCurrency)));
  let previewMinor:number|undefined;try{previewMinor=deposit?parseDepositBalance(draft.balance,balanceCurrency):parseProductAmount(draft.balance,balanceCurrency,'Saldo');}catch{}
  const preview:FinancialProduct={
    id:'preview',name:draft.name.trim()||'Nombre del producto',alias:draft.alias.trim()||undefined,institutionName:draft.institutionName.trim()||undefined,
    country:'CL',type:draft.type,accountKind:draft.accountKind,cardBrand:card?draft.cardBrand:undefined,last4:draft.last4||undefined,
    availableBalance:!credit&&previewMinor!==undefined?{minor:previewMinor,currency:balanceCurrency}:undefined,
    cardBlocked:card&&draft.cardBlocked?true:undefined,cardDelinquency:card?draft.cardDelinquency:undefined,
    paymentDueDate:card&&isCommitmentDate(draft.paymentDueDate)?draft.paymentDueDate:undefined,
    creditBalances:credit?draft.credits.flatMap(b=>{
      const limit=safeMinor(b.limit,b.currency),used=safeMinor(b.used,b.currency);
      return limit!==undefined&&used!==undefined?[{currency:b.currency,limitMinor:limit,usedMinor:used,availableMinor:availableCredit(limit,used)}]:[];
    }):[],source:'manual',active:true,appearance:draft.appearance,
  };
  const linked=depositAccounts.find(p=>p.id===draft.linkedDepositAccountId);
  const submit=async (e:FormEvent,close:CloseDialog)=>{
    e.preventDefault();
    try{const id=product?.id??crypto.randomUUID();
      let linkedLine:FinancialProduct|undefined;
      if(deposit&&addLine){
        const limit=parseProductAmount(lineCredit.limit,"CLP","Cupo total"),used=parseProductAmount(lineCredit.used,"CLP","Cupo utilizado");
        linkedLine={id:crypto.randomUUID(),name:lineName.trim()||("Línea de crédito · "+draft.name.trim()).slice(0,70),country:"CL",type:"credit-line",source:"manual",active:true,linkedDepositAccountId:id,institutionCode:draft.institutionCode,institutionName:draft.institutionName.trim()||undefined,creditBalances:[{currency:"CLP",limitMinor:limit,usedMinor:used,availableMinor:availableCredit(limit,used)}],balanceReferenceDate:product?moneyDate():referenceDate};
      }
      const prepared=saveManualProduct(data,draft,id,!!product,linkedLine).products.find(p=>p.id===id)!;
      if(!product||reconcile){if(!isCommitmentDate(referenceDate)||referenceDate>moneyDate())throw new Error('Selecciona una fecha de referencia válida, hasta hoy.');prepared.balanceReferenceDate=referenceDate;}
      else prepared.balanceReferenceDate=product.balanceReferenceDate;
      if(cash&&reconcile)prepared.availableBalance={currency:'CLP',minor:parseProductAmount(draft.balance,'CLP','Saldo')};
      if(product&&!reconcile&&(prepared.availableBalance?.minor!==product.availableBalance?.minor||prepared.creditBalances.some(b=>b.usedMinor!==(product.creditBalances.find(x=>x.currency===b.currency)?.usedMinor??0))))throw new Error('Activa Conciliar saldo para modificar el saldo o cupo utilizado.');
      await update({kind:'save-product',product:prepared,reconcile,linkedLine});close();}
    catch(err){setError(err instanceof Error?err.message:'No se pudo guardar el producto.');}
  };
  return <SideDrawer title={product?'Editar producto financiero':'Agregar producto financiero'} onClose={onClose}>
    {close=><form className="form-stack product-editor" onSubmit={e=>submit(e,close)}>
      {!product?<div className="product-type-options" role="group" aria-label="Tipo de producto financiero">{types.map(({type,label,icon:Icon})=><button key={type} type="button" aria-pressed={draft.type===type} onClick={()=>changeType(type)}><Icon size={22}/><span>{label}</span>{draft.type===type&&<Check size={15} className="product-type-check"/>}</button>)}</div>:<span className="product-editor-type"><span className="badge">{productLabel[product.type]}</span>{cash&&<small>El efectivo es permanente; puedes corregir su saldo observado.</small>}</span>}
      <EditorSection title="Identificación">
        <div className="product-editor-fields account-identity-fields">
          {!cash&&<label className="product-editor-text"><PencilLine size={18} aria-hidden="true"/><input aria-label="Nombre del producto" required maxLength={70} placeholder="Nombre del producto" value={draft.name} onChange={e=>change({name:e.target.value})}/></label>}
          <label className="product-editor-text"><PencilLine size={18} aria-hidden="true"/><input aria-label="Alias del producto (opcional)" maxLength={40} placeholder="Alias (opcional)" value={draft.alias} onChange={e=>change({alias:e.target.value})}/></label>
          {!cash&&<>
            <InstitutionSelect name={draft.institutionName} code={draft.institutionCode} onChange={selection=>change(selection)}/>
            <label className="product-editor-text"><CreditCard size={18} aria-hidden="true"/><input aria-label="Últimos cuatro dígitos (opcional)" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} placeholder="Últimos 4 dígitos (opcional)" value={draft.last4} onChange={e=>change({last4:e.target.value.replace(/\D/g,'')})}/></label>
          </>}
          {draft.type==='depositary'&&<InlineSelect label="Clase de cuenta" value={draft.accountKind} options={Object.entries(accountKinds).map(([key,label])=>({value:key as AccountKind,label}))} onChange={accountKind=>change({accountKind})}/>}
        </div>
        {card&&<div className="product-design-patterns" role="group" aria-label="Marca de tarjeta">{cardBrands.map(brand=><button type="button" key={brand} aria-pressed={draft.cardBrand===brand} onClick={()=>change({cardBrand:brand})}>{brand==='UNKNOWN'?'Sin marca':brand==='MASTERCARD'?'Mastercard':brand==='AMEX'?'Amex':'Visa'}</button>)}</div>}
      </EditorSection>
      {draft.type==='credit-line'&&<EditorSection title="Cuenta de depósito vinculada">
        <div className="linked-account-choices" role="group" aria-label="Cuenta de depósito vinculada">
          {depositAccounts.filter(account=>!product?.linkedDepositAccountId||account.id===product.linkedDepositAccountId).map(account=><button key={account.id} type="button" aria-pressed={draft.linkedDepositAccountId===account.id} onClick={()=>change({linkedDepositAccountId:account.id})}><Landmark size={19}/><span><strong>{account.alias??account.name}</strong>{account.institutionName&&<small>{account.institutionName}</small>}</span>{draft.linkedDepositAccountId===account.id&&<Check size={18}/>}</button>)}
        </div>
        {!depositAccounts.length&&<p className="form-help">Agrega una cuenta de depósito para poder vincularla.</p>}
        <p className="form-help">La vinculación no suma el cupo a tu saldo ni realiza pagos automáticamente.</p>
      </EditorSection>}
      {deposit&&<EditorSection title="Líneas de crédito">
        {linkedLines.map(line=><div className="product-editor-row" key={line.id}><span>{line.alias??line.name}</span><strong>{formatMoney({currency:"CLP",minor:line.creditBalances.find(b=>b.currency==="CLP")?.availableMinor??0})}</strong></div>)}
        <label className="checkbox-label"><input type="checkbox" checked={addLine} onChange={e=>{setAddLine(e.target.checked);setError("");}}/> Agregar línea de crédito vinculada</label>
        {addLine&&<><label>Nombre (opcional)<input maxLength={70} value={lineName} onChange={e=>setLineName(e.target.value)} placeholder="Línea de crédito"/></label><CreditEditor value={lineCredit} onChange={patch=>setLineCredit(c=>({...c,...patch}))}/><p className="form-help">Se guardará junto con esta cuenta. El cupo informado no cambia automáticamente cuando el saldo de la cuenta es negativo.</p></>}
      </EditorSection>}
      {credit?<EditorSection title="Cupos">
        {draft.credits.map(b=><CreditEditor key={b.currency} value={b} onChange={patch=>changeCredit(b.currency,patch)}/>)}
        {card&&<label className="checkbox-label international-toggle"><input type="checkbox" checked={draft.credits.some(b=>b.currency==='USD')} onChange={e=>{setDraft(d=>setDraftInternational(d,e.target.checked));setError('');}}/> Tiene cupo internacional (USD)</label>}
        {product&&<p className="form-help">Los cupos se actualizan con los movimientos; corregirlos aquí cambia los valores actuales, no el historial.</p>}
      </EditorSection>:<EditorSection title="Saldo"><div className="product-editor-fields"><AmountRow label={product?'Saldo actual':'Saldo inicial'} currency={balanceCurrency} allowNegative={mayOverdraft} value={draft.balance} onChange={balance=>{change({balance});if(product){setReconcile(true);setReferenceDate(moneyDate());}}}/></div>{product&&<p className="form-help">Editar el saldo corrige el valor actual sin agregar movimientos históricos.</p>}</EditorSection>}
      <EditorSection title="Fecha de referencia del saldo">
        {product&&<label className="checkbox-label"><input type="checkbox" checked={reconcile} onChange={e=>{setReconcile(e.target.checked);setReferenceDate(e.target.checked?moneyDate():product.balanceReferenceDate??moneyDate());}}/> Conciliar saldo o cupo utilizado</label>}
        {(!product||reconcile)?<><DateRow label="Saldo observado al" value={referenceDate} onChange={setReferenceDate} required/><p className="form-help">Los movimientos anteriores ya están incluidos. Los del mismo día se pueden marcar individualmente. Al conciliar, los movimientos registrados hasta la referencia se consideran incluidos.</p></>:<p className="form-help">{product?.balanceReferenceDate??'Sin referencia; concilia para registrar movimientos históricos sin duplicar el saldo.'}</p>}
      </EditorSection>
      {card&&<EditorSection title="Estado de la tarjeta">
        <div className="product-editor-fields"><label className="product-editor-row"><span>Bloqueada manualmente</span><input type="checkbox" checked={draft.cardBlocked} onChange={e=>change({cardBlocked:e.target.checked})}/></label>
          <InlineSelect label="Estado de pago" value={draft.cardDelinquency} options={[{value:'automatic',label:'Detectar posible mora'},{value:'overdue',label:'En mora (informado)'},{value:'current',label:'Al día (informado)'}]} onChange={cardDelinquency=>change({cardDelinquency:cardDelinquency as ProductDraft['cardDelinquency']})}/>
        </div><p className="form-help">El bloqueo y el estado informado son anotaciones en Minori, no acciones sobre el banco. El modo automático estima la mora según los pagos registrados y el mínimo del último estado fechado. Los estados manuales se mantienen hasta cambiarlos.</p>
      </EditorSection>}
      {card&&<EditorSection title="Facturación y pago">
        <div className="product-editor-fields">
          <InlineSelect label="Modalidad de facturación" value={draft.billingMode} options={[{value:"fixed",label:"Día fijo"},{value:"business",label:"Ajuste hábil bancario"},{value:"variable",label:"Fecha variable"}]} onChange={billingMode=>change({billingMode:billingMode as ProductDraft["billingMode"]})}/>
          <InlineSelect label="Día de facturación" value={draft.billingDay} options={monthlyDayOptions} onChange={billingDay=>change({billingDay})}/>
          <InlineSelect label="Modalidad de pago" value={draft.paymentMode} options={[{value:"fixed",label:"Día fijo"},{value:"business",label:"Ajuste hábil bancario"},{value:"variable",label:"Fecha variable"}]} onChange={paymentMode=>change({paymentMode:paymentMode as ProductDraft["paymentMode"]})}/>
          <InlineSelect label="Día de pago" value={draft.paymentDay} options={monthlyDayOptions} onChange={paymentDay=>change({paymentDay})}/>
        </div>
        {!product&&<DateRow label="Último cierre informado" value={draft.lastBillingDate} onChange={lastBillingDate=>change({lastBillingDate})}/>}
        <DateRow label="Próxima fecha de cierre informada" value={draft.nextBillingDate} onChange={nextBillingDate=>change({nextBillingDate})}/><DateRow label="Próximo vencimiento informado" value={draft.nextPaymentDueDate} onChange={nextPaymentDueDate=>change({nextPaymentDueDate})}/>
        <p className="form-help">Las fechas informadas prevalecen. En modalidad variable, el día es una referencia estimada opcional. El ajuste hábil usa el siguiente día hábil del calendario base.</p>
        {product&&!hasCardSchedule(product)&&(draft.billingDay||draft.paymentDay)&&<p className="form-help">Revisa los días sugeridos a partir de las fechas anteriores antes de guardarlos.</p>}
        <p className="form-help">Minori calculará los ciclos cada mes. Si el día de pago es anterior al de facturación, el pago se proyectará para el mes siguiente. Registra y corrige los estados reales en Facturación de tarjetas.</p>
      </EditorSection>}
      <AppearanceEditor appearance={draft.appearance} onChange={appearance=>change({appearance})} preview={<ProductCard product={preview} association={linked?'Vinculada a '+(linked.alias??linked.name):undefined} preview/>}/>
      {error&&<p className="form-error" role="alert">{error}</p>}
      <p className="form-help">No ingreses números completos de tarjetas, CVV ni datos bancarios reales.</p>
      <div className="drawer-actions"><button type="button" className="button secondary" onClick={()=>close()}>Cancelar</button><button className="button primary" type="submit">{product?'Guardar cambios':'Agregar producto'}</button></div>
    </form>}
  </SideDrawer>;
}
