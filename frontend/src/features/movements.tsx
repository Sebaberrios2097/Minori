import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CalendarDays, Plus, Search, X, ChevronRight, Pencil, Check } from 'lucide-react';
import { useData } from '../app/providers';
import { Empty, MonthPicker, SideDrawer } from '../components/ui';
import { CategoryPill, PaymentProductFace, ProductGlyph, ProductCarousel } from '../components/movement-ui';
import { AmountInput } from '../components/amount-input';
import { clp, currentMonth, formatMoney, isInternalTransfer, monthLabel, productPath, signedMoney, summarizeMonth } from '../domain/finance';
import { categoryPathName } from '../domain/categories';
import { groupMovementsByDate, isMovementProduct, movementAmountInput, movementEditContext, movementKindLabel, parseMovementMinor, type MovementDraft, type MovementEdit, type MovementKind } from '../domain/movements';
import type { FinancialData, Transaction } from '../domain/models';

import { CategoryChooser, MovementForm } from './movement-editor';
import { LinkFields, InstallmentFields, ReferenceField } from './financial-flow-fields';
import { impactsBalance } from '../domain/movements';

function longDate(date:string){return new Intl.DateTimeFormat('es-CL',{dateStyle:'long',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));}
function groupDate(date:string){return new Intl.DateTimeFormat('es-CL',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));}
function tone(t:Transaction){return isInternalTransfer(t)||t.kind==='unclassified'?'neutral':t.amount.minor>0?'income':'expense';}
function MovementAmount({transaction:t}:{transaction:Transaction}){
  const Icon=isInternalTransfer(t)?ArrowLeftRight:t.amount.minor>0?ArrowDownLeft:ArrowUpRight;
  return <span className={'ledger-amount tone-'+tone(t)}><strong>{signedMoney(t.amount)}</strong><Icon size={17} strokeWidth={2}/></span>;
}

function detailDraft(data:FinancialData,t:Transaction):MovementDraft {
  const context=movementEditContext(data,t);
  return {name:t.name,note:t.note??'',category:t.categoryId??'',kind:context.internal?'transfer':t.kind==='income'?'income':'expense',amount:movementAmountInput(t.amount.minor,t.amount.currency),date:t.date,productId:context.source.productId,toId:context.destination?.productId??''};
}

function MovementDetail({transaction:t,onSaved}:{transaction:Transaction;onSaved:(date:string)=>void}){
  const {data,update}=useData();
  const context=movementEditContext(data,t);
  const [draft,setDraft]=useState(()=>detailDraft(data,t));
  const [editing,setEditing]=useState(false);
  const [categoryOpen,setCategoryOpen]=useState(false);
  const [expanded,setExpanded]=useState<'source'|'destination'|null>(null);
  const [error,setError]=useState('');
  const [saved,setSaved]=useState(false);
  const [linkDraft,setLinkDraft]=useState({commitmentId:t.commitmentLink?.commitmentId??'',linkedAmount:t.commitmentLink?String(t.commitmentLink.minor):'',refund:t.commitmentLink?.refund??false});
  const [planDraft,setPlanDraft]=useState({installmentCount:String(t.installmentPlan?.totalCount??1),paidCount:String(t.installmentPlan?.paidCount??0),financed:String(t.installmentPlan?.financedMinor??''),firstPaymentDate:t.installmentPlan?.firstPaymentDate??''});
  const nameInput=useRef<HTMLInputElement>(null);
  const sources=data.products.filter(p=>isMovementProduct(p,draft.kind,t.amount.currency));
  const destinations=data.products.filter(p=>p.id!==draft.productId&&isMovementProduct(p,'expense',t.amount.currency));
  const dirty=draft.note!==(t.note??'');
  const change=(changes:Partial<MovementDraft>)=>{setDraft(d=>({...d,...changes}));setSaved(false);setError('');};
  const originalLink=()=>({commitmentId:t.commitmentLink?.commitmentId??'',linkedAmount:t.commitmentLink?String(t.commitmentLink.minor):'',refund:t.commitmentLink?.refund??false});
  const cancel=()=>{setDraft(detailDraft(data,t));setLinkDraft(originalLink());setEditing(false);setCategoryOpen(false);setExpanded(null);setError('');setSaved(false);};
  const startEdit=()=>{setDraft(d=>({...detailDraft(data,t),note:d.note}));setLinkDraft(originalLink());setEditing(true);setSaved(false);requestAnimationFrame(()=>nameInput.current?.focus());};
  const changeKind=(kind:MovementKind)=>{
    const eligible=data.products.filter(p=>isMovementProduct(p,kind,t.amount.currency));
    change({kind,category:'',productId:eligible.some(p=>p.id===draft.productId)?draft.productId:eligible[0]?.id??''});
    setLinkDraft({commitmentId:'',linkedAmount:'',refund:false});
    setCategoryOpen(false);setExpanded(null);
  };
  const submit=async (event:FormEvent)=>{
    event.preventDefault();setError('');
    const patch:MovementEdit={name:editing?draft.name:t.name,note:draft.note,categoryId:editing?draft.category:t.categoryId};
    if(editing&&context.financialEditable){
      const minor=parseMovementMinor(draft.amount,t.amount.currency);
      const before=detailDraft(data,t);
      if(draft.date!==before.date||minor!==Math.abs(t.amount.minor)||draft.kind!==before.kind||draft.productId!==before.productId||draft.toId!==before.toId)patch.financial={date:draft.date,minor,kind:draft.kind,productId:draft.productId,destinationId:draft.toId};
    }
    if(editing&&!context.internal&&t.kind!=='unclassified'&&t.amount.currency==='CLP'){
      patch.updateCommitmentLink=true;
      patch.commitmentLink=linkDraft.commitmentId?{commitmentId:linkDraft.commitmentId,minor:Number(linkDraft.linkedAmount||patch.financial?.minor||Math.abs(t.amount.minor)),refund:linkDraft.refund}:undefined;
    }
    try{
      const next=await update({kind:'edit-movement',movementId:t.id,edit:patch});
      const nextDraft=detailDraft(next,next.transactions.find(m=>m.id===t.id)!);
      setDraft(nextDraft);setEditing(false);setCategoryOpen(false);setExpanded(null);setSaved(true);onSaved(nextDraft.date);
    }catch(err){setError(err instanceof Error?err.message:'No pudimos guardar los cambios.');}
  };
  const product=data.products.find(p=>p.id===t.productId);
  const saveFlow=async(command:Parameters<typeof update>[0])=>{setError('');try{await update(command);setSaved(true);}catch(err){setError(err instanceof Error?err.message:'No se pudo guardar.');}};
  const counterpart=data.transactions.find(m=>m.id===t.counterpartId);
  const counterpartProduct=data.products.find(p=>p.id===counterpart?.productId);
  const details=[
    ['Glosa registrada',t.description||t.name],
    ['Fecha del movimiento',longDate(t.date)],
    ['Origen',t.okanameKey?'Okaname':t.source==='manual'?'Registro manual':t.source==='kane'?'Kane':'Okaname'],
    ['Efecto en saldo',impactsBalance(product,t.date,t.includedOnReferenceDate)?'Afecta saldo o cupo':'Histórico · incluido en saldo'],
    ...(t.originalAmount?[['Monto original',formatMoney(t.originalAmount)+' '+t.originalAmount.currency]]:[]),
    ...(t.processingDate?[['Fecha de procesamiento',longDate(t.processingDate)]]:[]),
    ...(t.observedAt?[['Última observación',new Date(t.observedAt).toLocaleString('es-CL')]]:[]),
    ...(t.installments?[['Cuota',t.installments.currentCount+' de '+t.installments.totalCount]]:[]),
    ...(counterpartProduct?[['Contraparte',counterpartProduct.alias??counterpartProduct.name]]:[]),
  ];
  return <form className="movement-detail-form" onSubmit={submit}>
    <div className="movement-detail-scroll" role="region" aria-label="Información del movimiento" tabIndex={0}><div className="movement-detail-body">
    <div className="movement-detail-toolbar">
      {editing?<span className="movement-edit-indicator"><Pencil size={15}/> Editando movimiento</span>:<button type="button" className="button secondary" onClick={startEdit}><Pencil size={16}/> Editar movimiento</button>}
      {saved&&<span className="movement-saved" role="status"><Check size={15}/> Guardado</span>}
    </div>
    <div className="movement-detail-hero">
      {editing&&context.financialEditable&&!context.internal?<div className="movement-kind-switch" role="group" aria-label="Tipo de movimiento">{(['expense','income'] as const).map(kind=><button type="button" key={kind} aria-pressed={draft.kind===kind} onClick={()=>changeKind(kind)}>{kind==='expense'?<ArrowUpRight size={16}/>:<ArrowDownLeft size={16}/>} {movementKindLabel[kind]}</button>)}</div>:<span className={'movement-type-chip tone-'+tone(t)}>{movementKindLabel[t.kind]}</span>}
      {editing?<label className="movement-name-field"><span>Nombre del movimiento</span><input ref={nameInput} value={draft.name} maxLength={90} required onChange={e=>change({name:e.target.value})}/></label>:<h2>{t.name}</h2>}
      {editing&&context.financialEditable?<><label className="movement-date-field"><span>Fecha</span><input type="date" required value={draft.date} onChange={e=>change({date:e.target.value})}/></label><label className="movement-amount-field"><span>Monto</span><span className="movement-amount-input"><span>{draft.kind==='expense'?'−$':draft.kind==='income'?'+$':'$'}</span><AmountInput currency={t.amount.currency} aria-label="Monto del movimiento" value={draft.amount} required onValueChange={amount=>change({amount})}/><small>{t.amount.currency}</small></span></label></>:<><time dateTime={t.date}>{longDate(t.date)}</time><MovementAmount transaction={t}/><span className="movement-currency">{t.amount.currency}</span></>}
      <label className="detail-note" data-note={draft.note}><textarea rows={1} aria-label="Notas" value={draft.note} maxLength={200} placeholder="Agrega notas" onChange={e=>change({note:e.target.value})}/></label>
      {editing&&!context.financialEditable&&<p className="form-help">Puedes editar el nombre, la clasificación y las notas. Los datos financieros originales de este registro se conservan.</p>}
      {editing&&context.financialEditable&&context.internal&&<p className="form-help">Los cambios de monto, fecha y cuentas se aplican a ambos lados de la transferencia.</p>}
    </div>
    <div className="movement-detail-section"><h3>Clasificación</h3>{t.kind==='unclassified' ? <button type="button" className="button secondary" onClick={()=>void saveFlow({kind:'edit-movement',movementId:t.id,edit:{name:t.name,note:draft.note,classifyAs:t.amount.minor<0?'expense':'income'}})}>{t.amount.minor<0?'Clasificar como gasto':'Clasificar como ingreso'}</button> : <><CategoryPill categories={data.categories} id={editing?draft.category:t.categoryId} onClick={editing?()=>{setExpanded(null);setCategoryOpen(v=>!v);}:undefined} expanded={categoryOpen}/>{editing&&categoryOpen&&<CategoryChooser categories={data.categories} usage={draft.kind} value={draft.category} onChange={category=>{change({category});setCategoryOpen(false);}}/>}</>}</div>
    {editing&&context.financialEditable?<div className="movement-detail-products">
      <ProductCarousel products={sources} value={draft.productId} label={context.internal?'Producto de origen':'Cuenta o tarjeta'} expanded={expanded==='source'} onExpand={()=>{setCategoryOpen(false);setExpanded(expanded==='source'?null:'source');}} onChange={productId=>{change({productId,toId:productId===draft.toId?'':draft.toId});setExpanded(null);}}/>
      {context.internal&&<ProductCarousel products={destinations} value={draft.toId} label="Producto de destino" expanded={expanded==='destination'} onExpand={()=>{setCategoryOpen(false);setExpanded(expanded==='destination'?null:'destination');}} onChange={toId=>{change({toId});setExpanded(null);}}/>}
    </div>:<div className="movement-detail-section"><h3>Cuenta o tarjeta</h3>{product?<Link className="detail-payment-link" to={productPath(product.id)} aria-label={'Ver '+(product.alias??product.name)}><PaymentProductFace product={product}/><span className="text-link">Ver cuenta <ChevronRight size={15}/></span></Link>:<span className="muted-text">Producto no disponible</span>}</div>}
    <section className="movement-detail-info"><h3>Información del movimiento</h3><dl>{details.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>
    {!editing&&product?.source!=='okaname'&&product?.balanceReferenceDate===t.date&&<ReferenceField product={product} date={t.date} included={t.includedOnReferenceDate} onChange={includedOnReferenceDate=>void saveFlow({kind:'reference-inclusion',movementId:t.id,includedOnReferenceDate})}/>}
    {!editing&&t.installmentPlan&&<section className="movement-detail-section form-stack"><h3>Plan de cuotas</h3><InstallmentFields count={planDraft.installmentCount} paid={planDraft.paidCount} financed={planDraft.financed} first={planDraft.firstPaymentDate} amount={Math.abs(t.amount.minor)} onChange={patch=>setPlanDraft(old=>({...old,...patch}))}/><button type="button" className="button secondary" onClick={()=>void saveFlow({kind:'update-installments',movementId:t.id,installmentPlan:{totalCount:Number(planDraft.installmentCount),paidCount:Number(planDraft.paidCount),financedMinor:Number(planDraft.financed||Math.abs(t.amount.minor)),firstPaymentDate:planDraft.firstPaymentDate}})}>Guardar plan de cuotas</button></section>}
    {!context.internal&&t.amount.currency==='CLP'&&<section className="movement-detail-section form-stack"><h3>Compromiso asociado</h3>{editing?<LinkFields data={data} kind={draft.kind} value={linkDraft.commitmentId} amount={linkDraft.linkedAmount} refund={linkDraft.refund} onChange={patch=>setLinkDraft(old=>({...old,...patch}))}/>:t.commitmentLink?<p>{data.commitments.find(c=>c.id===t.commitmentLink!.commitmentId)?.name??'Compromiso'} · {t.commitmentLink.refund?'Devolución':'Abono'} {clp(t.commitmentLink.minor)}</p>:<p className="muted-text">Sin compromiso asociado</p>}</section>}
    </div></div>
    {(editing||dirty||error)&&<footer className="movement-detail-actions">{error&&<p className="form-error" role="alert">{error}</p>}<div><button type="button" className="button secondary" onClick={cancel}>Cancelar</button><button type="submit" className="button primary"><Check size={16}/> {editing?'Guardar cambios':'Guardar nota'}</button></div></footer>}
  </form>;
}

function useWideMovementLayout(){
  const query='(min-width: 1151px)';
  const [wide,setWide]=useState(()=>matchMedia(query).matches);
  useEffect(()=>{const media=matchMedia(query);const change=()=>setWide(media.matches);media.addEventListener('change',change);return()=>media.removeEventListener('change',change);},[]);
  return wide;
}

export function Movements(){
  const {data}=useData();const [month,setMonth]=useState(currentMonth),[search,setSearch]=useState(''),[type,setType]=useState('all'),[adding,setAdding]=useState(false),[selectedId,setSelectedId]=useState('');
  const wide=useWideMovementLayout();const summary=summarizeMonth(data,month);
  const records=summary.transactions.filter(t=>{
    const product=data.products.find(p=>p.id===t.productId);
    const haystack=[t.name,t.description,t.note,categoryPathName(data.categories,t.categoryId),product?.name,product?.alias,product?.institutionName].filter(Boolean).join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    return (type==='all'||type===t.kind||(type==='transfer'&&t.kind==='card-payment'))&&haystack.includes(search.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase());
  });
  const groups=groupMovementsByDate(records);
  const selected=data.transactions.find(t=>t.id===selectedId);
  const selectedButton=useRef<HTMLButtonElement|null>(null);
  const closeDetail=()=>{setSelectedId('');requestAnimationFrame(()=>selectedButton.current?.focus({preventScroll:true}));};
  useEffect(()=>{
    if(!selected||!wide)return;
    const handler=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')){setSelectedId('');requestAnimationFrame(()=>selectedButton.current?.focus({preventScroll:true}));}};
    window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);
  },[selected,wide]);
  return <>
    <div className={'movement-workspace '+(selected&&wide?'has-detail':'')}>
      <div className="movement-main" role="region" aria-label="Listado de movimientos" tabIndex={wide?0:undefined}>
        <div className="page-heading movement-page-heading"><div><h1>Movimientos<span className="accent-dot">.</span></h1><p>Registra los ingresos, gastos y transferencias de tus cuentas.</p></div><div className="heading-actions"><MonthPicker month={month} onChange={m=>{setMonth(m);setSelectedId('')}}/><Link to="/calendario" className="button secondary"><CalendarDays size={18}/> Calendario</Link><button className="button primary" onClick={()=>setAdding(true)}><Plus size={19}/> Nuevo movimiento</button></div></div>
        <div className="two-summary"><div className="panel small-summary"><ArrowDownLeft className="income-text"/><span>Ingresos del mes</span><strong className="income-text">{clp(summary.earned)}</strong></div><div className="panel small-summary"><ArrowUpRight className="expense-text"/><span>Gastos del mes</span><strong className="expense-text">{clp(summary.spent)}</strong></div></div>
        {summary.unclassifiedCount > 0 && <p className="form-help">{summary.unclassifiedCount} {summary.unclassifiedCount === 1 ? 'movimiento' : 'movimientos'} por clasificar. Abre un movimiento para confirmar si corresponde a un ingreso o un gasto.</p>}
        <section className="panel movement-ledger">
          <div className="list-controls movement-filters"><label className="search-field"><Search size={18}/><input aria-label="Buscar movimientos" placeholder="Buscar movimientos..." value={search} onChange={e=>{setSearch(e.target.value);setSelectedId('')}}/></label><select aria-label="Tipo de movimiento" value={type} onChange={e=>{setType(e.target.value);setSelectedId('')}}><option value="all">Todos los tipos</option><option value="expense">Gastos</option><option value="income">Ingresos</option><option value="transfer">Transferencias</option><option value="unclassified">Por clasificar</option></select></div>
          <header className="ledger-heading"><h2>{monthLabel(month)}</h2><span>{records.length} movimientos</span></header>
          <div className="ledger-columns" aria-hidden="true"><span>Concepto</span><span>Cuenta</span><span>Categoría</span><span>Monto</span></div>
          {groups.map(group=><section key={group.date} className="ledger-date-group"><h3><time dateTime={group.date}>{groupDate(group.date)}</time></h3>
            {group.records.map(t=>{const product=data.products.find(p=>p.id===t.productId);return <button type="button" className="ledger-row" key={t.id} aria-expanded={selected?.id===t.id} onClick={e=>{selectedButton.current=e.currentTarget;setSelectedId(t.id)}}>
              <span className="ledger-name"><strong>{t.name}</strong></span>
              <span className="ledger-account"><ProductGlyph product={product}/><span>{product?.alias??product?.name??'Producto'}{product?.last4&&<small>•••• {product.last4}</small>}</span></span>
              <span className="ledger-category">{t.kind==='unclassified' ? <span className="badge">Por clasificar</span> : <CategoryPill categories={data.categories} id={t.categoryId}/>}</span>
              <MovementAmount transaction={t}/>
            </button>})}
          </section>)}
          {!records.length&&<Empty title="No hay movimientos" text="Los registros de este periodo aparecerán aquí."/>}
        </section>
      </div>
      <div className="movement-detail-column" aria-hidden={!selected||!wide}>
        {selected&&wide&&<aside className="movement-detail-panel panel" aria-label="Detalle del movimiento"><header className="movement-detail-header"><h2>Detalle del movimiento</h2><button className="icon-button" type="button" aria-label="Cerrar detalle" onClick={closeDetail}><X size={20}/></button></header><MovementDetail key={selected.id} transaction={selected} onSaved={date=>setMonth(date.slice(0,7))}/></aside>}
      </div>
    </div>
    {selected&&!wide&&<SideDrawer title="Detalle del movimiento" onClose={closeDetail}><MovementDetail key={selected.id} transaction={selected} onSaved={date=>setMonth(date.slice(0,7))}/></SideDrawer>}
    {adding&&<MovementForm onClose={()=>setAdding(false)}/>}
  </>;
}
