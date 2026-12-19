import { useId, useState, type FormEvent } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Check, RotateCcw, Search, Tag } from 'lucide-react';
import { useData } from '../app/providers';
import { CategoryPill, CenteredMovementDialog, ProductCarousel } from '../components/movement-ui';
import { AmountInput } from '../components/amount-input';
import type { CloseDialog } from '../components/modal-dialog';
import { CategoryIcon } from '../components/category-icons';
import { categoryChoiceGroups, isAssignableCategory } from '../domain/categories';
import { isCommitmentDate } from '../domain/commitments';
import { defaultMovementProduct, movementDestinations, movementKindLabel, movementSources, newMovementDraft, suggestedOverdraftTransfer, type MovementDraft, type MovementKind } from '../domain/movements';
import { clp } from '../domain/finance';
import type { Category, Transaction } from '../domain/models';
import { ReferenceField, LinkFields, InstallmentFields } from './financial-flow-fields';
import { scheduledCycle, scheduledPayment } from '../domain/card-schedule';


const normalized = (text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-CL');

export function CategoryChooser({categories,usage,value,onChange}:{categories:Category[];usage:'income'|'expense'|'transfer';value:string;onChange:(id:string)=>void}) {
  const chooserId=useId();
  const [query,setQuery]=useState('');
  const groups=categoryChoiceGroups(categories,usage).map(g=>({...g,options:g.options.filter(o=>normalized(g.name+' '+o.label).includes(normalized(query.trim())))})).filter(g=>g.options.length);
  return <div className="movement-category-chooser">
    <label className="search-field"><Search size={17}/><input autoFocus aria-label="Buscar categoría o subcategoría" placeholder="Buscar categoría o subcategoría" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <div className="movement-category-options">
      <button type="button" className="category-option" aria-pressed={!value} onClick={()=>onChange('')}><Tag size={18}/><span>Sin categoría</span>{!value&&<Check size={17}/>}</button>
      {groups.map(g=>{
        const root=categories.find(c=>c.id===g.id)!;
        const headingId=chooserId+'-'+g.id;
        return <section key={g.id} role="group" aria-labelledby={headingId} className="category-choice-group">
          <h3 id={headingId} className="category-choice-heading">
            <CategoryIcon {...root} size={25}/>
            <span className="category-choice-title"><span>Categoría principal</span><strong>{g.name}</strong></span>
            <span className="category-choice-locked">Seleccione una opción</span>
          </h3>
          <div className="category-choice-children">{g.options.map(o=>{
            const child=categories.find(c=>c.id===o.id)!;
            return <button type="button" className="category-option" key={o.id} aria-pressed={value===o.id} onClick={()=>onChange(o.id)}><CategoryIcon {...child} size={26}/><span>{o.label}</span>{value===o.id&&<Check size={17}/>}</button>;
          })}</div>
        </section>;
      })}
      {!groups.length&&query.trim()&&<p className="form-help">No hay coincidencias.</p>}
    </div>
  </div>;
}

export function MovementForm({onClose,initialProductId}:{onClose:()=>void;initialProductId?:string}) {
  const {data,update,movementDraft,setMovementDraft}=useData();
  const [submittedDraft,setSubmittedDraft]=useState<MovementDraft|null>(null);
  const draft=submittedDraft??movementDraft??newMovementDraft(data,initialProductId);
  const [categoryOpen,setCategoryOpen]=useState(false);
  const [expanded,setExpanded]=useState<'source'|'destination'|null>(null);
  const [error,setError]=useState('');
  const edit=(changes:Partial<MovementDraft>)=>{setMovementDraft({...draft,...changes});setError('');};
  const kind=draft.kind, transfer=kind==='transfer';
  const sources=movementSources(data,kind);
  const sourceId=sources.some(p=>p.id===draft.productId)?draft.productId:defaultMovementProduct(data,kind);
  const destinations=movementDestinations(data,sourceId);
  const destinationId=destinations.some(p=>p.id===draft.toId)?draft.toId:'';
  const source=data.products.find(p=>p.id===sourceId);
  const destination=data.products.find(p=>p.id===destinationId);
  const overdraft=transfer?suggestedOverdraftTransfer(data,sourceId):undefined;
  const card=kind==='expense'&&source?.type==='credit-card';
  const cycle=source&&scheduledCycle(source,draft.date);
  const firstPayment=draft.firstPaymentDate??(source&&cycle?scheduledPayment(source,cycle.closingDate):undefined)??'';
  const kinds=[{value:'expense',icon:ArrowUpRight},{value:'income',icon:ArrowDownLeft},{value:'transfer',icon:ArrowLeftRight}] as const;
  const autoCategory=isAssignableCategory(data.categories,'transfer-internal','transfer')?'transfer-internal':'';
  const changeKind=(next:MovementKind)=>{
    if(next===kind)return;
    edit({kind:next,category:next==='transfer'?autoCategory:'',productId:defaultMovementProduct(data,next,sourceId),toId:'',commitmentId:'',refund:false,installmentCount:'1',includedOnReferenceDate:false,destinationIncluded:false});setCategoryOpen(false);setExpanded(null);
  };
  const clear=()=>{setMovementDraft(newMovementDraft(data,initialProductId));setError('');setCategoryOpen(false);setExpanded(null);};
  const submit=async (event:FormEvent,close:CloseDialog)=>{
    event.preventDefault();setError('');
    const amount=Number(draft.amount);
    if(!draft.amount.trim()||!Number.isSafeInteger(amount)||amount<=0||!draft.name.trim()||!isCommitmentDate(draft.date)||!sourceId) {setError('Completa el nombre, monto entero en CLP, fecha y producto.');return;}
    if(transfer&&!destinationId){setError('Selecciona una cuenta de destino diferente.');return;}
    if(!isAssignableCategory(data.categories,draft.category||undefined,kind)){setError('Selecciona una subcategoría compatible.');return;}
    const transaction:Transaction={id:crypto.randomUUID(),productId:sourceId,name:draft.name.trim(),description:draft.name.trim(),note:draft.note.trim()||undefined,amount:{minor:(kind==='income'?1:-1)*amount,currency:'CLP'},date:draft.date,kind,categoryId:draft.category||undefined,source:'manual'};
    transaction.includedOnReferenceDate=draft.includedOnReferenceDate;
    if(card&&Number(draft.installmentCount)>1)transaction.installmentPlan={totalCount:Number(draft.installmentCount),paidCount:Number(draft.paidCount??0),financedMinor:Number(draft.financed||amount),firstPaymentDate:firstPayment};
    if(!transfer&&draft.commitmentId)transaction.commitmentLink={commitmentId:draft.commitmentId,minor:Number(draft.linkedAmount||amount),refund:!!draft.refund};
    const transactions=[transaction];
    if(transfer){const dest=data.products.find(p=>p.id===destinationId);const counterpartId=crypto.randomUUID();transaction.counterpartId=counterpartId;transaction.kind=dest?.type==='credit-card'||dest?.type==='credit-line'?'card-payment':'transfer';transactions.push({...transaction,id:counterpartId,productId:destinationId,amount:{minor:amount,currency:'CLP'},counterpartId:transaction.id,includedOnReferenceDate:draft.destinationIncluded});}
    try{await update({kind:'create-movement',transactions});setSubmittedDraft(draft);setMovementDraft(null);close();}catch(err){setError(err instanceof Error?err.message:'No pudimos registrar el movimiento.');}
  };
  return <CenteredMovementDialog onClose={onClose} wide={expanded!==null}>
    {close=><form className="movement-form" onSubmit={e=>submit(e,close)}>
      <div className="movement-form-body">
        <div className="movement-kind-switch" role="group" aria-label="Tipo de movimiento">{kinds.map(({value,icon:Icon})=><button type="button" key={value} className={'kind-'+value} aria-pressed={kind===value} onClick={()=>changeKind(value)}><Icon size={17}/>{movementKindLabel[value]}</button>)}</div>
        <label className="movement-date-field"><span>Fecha</span><input aria-label="Fecha del movimiento" type="date" required value={draft.date} onChange={e=>edit({date:e.target.value,includedOnReferenceDate:false,destinationIncluded:false,firstPaymentDate:undefined})}/></label>
        <label className="movement-name-field"><span>Nombre del movimiento</span><input required maxLength={90} placeholder="Ej. Supermercado" value={draft.name} onChange={e=>edit({name:e.target.value})}/></label>
      <label className={'movement-amount-field kind-'+kind}><span>Monto</span><span className="movement-amount-input"><span aria-hidden="true">{kind==='income'?'+$':kind==='expense'?'−$':'$'}</span><AmountInput aria-label="Monto en pesos chilenos" currency="CLP" required placeholder="0" value={draft.amount} onValueChange={amount=>edit({amount})}/><small>CLP</small></span></label>
        <div className="movement-category-field"><span className="movement-field-heading">Categoría</span><CategoryPill categories={data.categories} id={draft.category} onClick={()=>{setCategoryOpen(v=>!v);setExpanded(null)}} expanded={categoryOpen}/>
          {categoryOpen&&<CategoryChooser categories={data.categories} usage={kind} value={draft.category} onChange={category=>{edit({category});setCategoryOpen(false);}}/>}
        </div>
        <ProductCarousel products={sources} value={sourceId} defaultId={defaultMovementProduct(data,'expense')} label={transfer?'Producto de origen':'Cuenta o tarjeta'} expanded={expanded==='source'} onExpand={()=>{setExpanded(expanded==='source'?null:'source');setCategoryOpen(false)}} onChange={productId=>{edit({productId,toId:productId===destinationId?'':destinationId,includedOnReferenceDate:false,firstPaymentDate:undefined,installmentCount:'1'});setExpanded(null)}}/>
        {kind==='expense'&&source?.cardBlocked&&<p className="form-help" role="status">Tarjeta marcada como bloqueada. Registra solo movimientos que efectivamente ocurrieron.</p>}
        {transfer&&<ProductCarousel products={destinations} value={destinationId} label="Producto de destino" expanded={expanded==='destination'} onExpand={()=>setExpanded(expanded==='destination'?null:'destination')} onChange={toId=>{edit({toId,destinationIncluded:false});setExpanded(null)}}/>}
        {transfer&&source?.type==='credit-line'&&<p className="form-help">El traspaso aumenta el cupo utilizado de la línea y afecta el saldo o deuda del destino. No se registra como un gasto nuevo.</p>}
        {overdraft&&<button type="button" className="button secondary" onClick={()=>{edit({toId:overdraft.destinationId,amount:String(overdraft.amount),name:draft.name.trim()||'Regularización de sobregiro',destinationIncluded:false});setExpanded(null);}}>Regularizar sobregiro · {clp(overdraft.amount)}</button>}
        <ReferenceField product={source} date={draft.date} included={draft.includedOnReferenceDate} onChange={includedOnReferenceDate=>edit({includedOnReferenceDate})}/>
        {transfer&&<ReferenceField product={destination} date={draft.date} included={draft.destinationIncluded} onChange={destinationIncluded=>edit({destinationIncluded})}/>}
        {card&&<InstallmentFields count={draft.installmentCount??'1'} paid={draft.paidCount??'0'} financed={draft.financed??''} first={firstPayment} amount={Number(draft.amount)||0} onChange={edit}/>}
        {!transfer&&<LinkFields data={data} kind={kind} value={draft.commitmentId??''} amount={draft.linkedAmount??''} refund={!!draft.refund} onChange={edit}/>}
        <label className="movement-note-field"><span>Notas (opcional)</span><textarea rows={2} value={draft.note} placeholder="Añade un detalle" maxLength={200} onChange={e=>edit({note:e.target.value})}/></label>
        {error&&<p className="form-error" role="alert">{error}</p>}
      </div>
      <footer className="movement-form-footer"><button type="button" className="button secondary" onClick={clear}><RotateCcw size={17}/> Limpiar</button><button type="submit" className="button primary">Guardar movimiento</button></footer>
    </form>}
  </CenteredMovementDialog>;
}
