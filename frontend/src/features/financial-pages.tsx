import { useState, useRef, useEffect, type ReactNode } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, CalendarDays, Plus, ChevronLeft, ChevronRight, Pencil, Trash2 } from 'lucide-react';
import { useData } from '../app/providers';
import { clp, currentMonth, formatMoney, financialProductSections, monthLabel, moneyDate, pendingCommitmentAmount, productPath, summarizeMonth } from '../domain/finance';
import { Empty, SideDrawer, MonthPicker, SectionTitle } from '../components/ui';
import { AccountForm, CommitmentForm } from './forms';
import { ManagedProductCard } from './managed-product-card';
import { frequencyLabel, commitmentItemsThrough, futureCommitmentItems } from '../domain/commitments';
import type { Category, Commitment, DueItem, ProductType } from '../domain/models';
import { MovementForm } from './movement-editor';
import { newMovementDraft, defaultMovementProduct } from '../domain/movements';
import { AmountInput } from '../components/amount-input';
import { carouselEdges } from '../domain/carousel';
import { categoryColor, categoryForeground, CategoryIcon } from '../components/category-icons';
import { ALL_COMMITMENTS, UNCATEGORIZED_COMMITMENTS, commitmentListRows, filterCommitmentRows, groupCommitmentRows, type CommitmentListRow, type CommitmentStatusFilter } from '../domain/commitment-list';


export function Accounts() {
  const { data } = useData();
  const [params] = useSearchParams();
  const [adding, setAdding] = useState<ProductType | null>(null);
  const sections = financialProductSections(data.products, true);
  const previousLink = params.get('producto');
  if (previousLink) return <Navigate to={productPath(previousLink)} replace/>;
  return <>
    <div className="page-heading"><div><h1>Cuentas y tarjetas<span className="accent-dot">.</span></h1><p>Administra tus productos sin mezclar dinero y cupo de crédito.</p></div><button className="button primary" onClick={() => setAdding('depositary')}><Plus size={19}/> Agregar producto</button></div>
    {sections.map(s => <section className="account-group" key={s.key}>
      <ProductStrip title={s.title} subtitle={s.subtitle}>
        {s.products.map(p => <ManagedProductCard key={p.id} product={p}/>)}
        {s.addLabel ? <button type="button" className="product-card product-add-card" onClick={() => setAdding(s.key)}>
          <Plus size={32} aria-hidden="true"/><span>{s.addLabel}</span>
        </button> : !s.products.length && <div className="panel"><Empty title={s.empty}/></div>}
      </ProductStrip>
    </section>)}
    {adding && <AccountForm initialType={adding} onClose={() => setAdding(null)}/>}
  </>;
}
function ProductStrip({title,subtitle,children}:{title:string;subtitle:string;children:ReactNode}) {
  const ref=useRef<HTMLDivElement>(null),[edges,setEdges]=useState({left:false,right:false});
  useEffect(()=>{
    const el=ref.current;if(!el)return;
    const sync=()=>{
      // scroll snap may move by the start padding even before the first card is hidden.
      const startOffset=parseFloat(getComputedStyle(el).paddingInlineStart)||0;
      const next=carouselEdges(el.scrollLeft,el.clientWidth,el.scrollWidth,startOffset);
      setEdges(old=>old.left===next.left&&old.right===next.right?old:next);
    };
    const observer=new ResizeObserver(sync);observer.observe(el);
    for(const child of Array.from(el.children))observer.observe(child);
    el.addEventListener('scroll',sync,{passive:true});sync();
    return()=>{observer.disconnect();el.removeEventListener('scroll',sync);};
  },[children]);
  const step=(direction:number)=>{
    const el=ref.current;if(!el)return;
    const card=el.querySelector<HTMLElement>('.product-card-shell,.product-add-card');
    const gap=parseFloat(getComputedStyle(el).columnGap)||0;
    el.scrollBy({left:direction*((card?.offsetWidth??el.clientWidth)+gap),behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
  };
  return <div className="product-strip-wrap">
    <SectionTitle title={title} subtitle={subtitle} action={(edges.left||edges.right)&&<div className="product-strip-controls" role="group" aria-label={'Navegación de '+title}>
      {edges.left&&<button className="icon-button strip-arrow strip-prev" type="button" aria-label={'Ver anteriores: '+title} onClick={()=>step(-1)}><ChevronLeft size={20}/></button>}
      {edges.right&&<button className="icon-button strip-arrow strip-next" type="button" aria-label={'Ver más: '+title} onClick={()=>step(1)}><ChevronRight size={20}/></button>}
    </div>}/>
    <div className="products-grid products-carousel" ref={ref} tabIndex={0} aria-label={title}>{children}</div>
  </div>;
}
export { Movements } from './movements';
function CommitmentCard({row,onClick}:{row:CommitmentListRow;onClick:()=>void}){
  const {commitment:c,pending,total,paid,next,nextFuture,excess,activeSubscription}=row;
  const money=(minor:number)=>formatMoney({minor,currency:c.currency});
  const formatDate=(value:string)=>new Intl.DateTimeFormat('es-CL',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z'));
  const nextLabel=next?.date?formatDate(next.date):'';
  const undated=c.dueItems.some(i=>i.date===null);
  const futureOnly=activeSubscription&&pending===0&&!!next;
  const status=excess>0?'Excedente':futureOnly?'Al día':pending===0?'Saldado':paid>0?'Parcial':'Pendiente';
  return <button type="button" className="panel commitment-card" onClick={onClick}>
    <div className="commitment-card-heading"><span className={'badge '+(c.direction==='receivable'?'badge-income':'')}>{c.direction==='payable'?'Por pagar':'Por cobrar'}</span><span className="commitment-state">{status}</span></div>
    <h3>{c.name}</h3><span className="muted-text">{undated?'Sin fecha límite':nextLabel?(next!.date!<moneyDate()?'Pendiente desde: ':'Próximo vencimiento: ')+nextLabel:'Sin vencimientos pendientes'}{c.schedule?' · '+frequencyLabel(c.schedule.frequency):''}</span>
    {nextFuture?.date&&nextFuture.date!==next?.date&&<span className="muted-text">Próximo vencimiento: {formatDate(nextFuture.date)}</span>}
    <span className="commitment-card-amount-label">{excess>0?'Excedente por devolver':futureOnly?'Próximo pago':activeSubscription?'Saldo generado pendiente':'Saldo pendiente total'}</span>
    <strong>{money(excess>0?excess:futureOnly?next!.amountMinor:pending)}</strong>
    {!(futureOnly&&total===0)&&<><div className="bar-track"><div className="bar-fill" style={{width:(total?Math.min(100,paid/total*100):0)+'%',background:'var(--brand)'}}/></div>
      <div className="commitment-card-bottom"><span>{money(paid)} abonado</span><span>{money(total)} {activeSubscription?'generado':'total'}</span></div></>}
  </button>;
}
function CommitmentCategoryBar({category,sub=false}:{category?:Category;sub?:boolean}){
  const name=category?.name??(sub?'Sin subcategoría':'Sin categoría');
  const style=category?{backgroundColor:categoryColor(category.color),color:categoryForeground(categoryColor(category.color))}:undefined;
  const Heading=sub?'h3':'h2';
  return <Heading className={'commitment-category-bar'+(sub?' is-subcategory':'')} style={style}>
    {category&&<CategoryIcon {...category} size={sub?25:30}/>}<span>{name}</span>
  </Heading>;
}

/** Each obligation is a dated (or undated) balance, not a completed payment. */
function CommitmentDueCard({ item, commitment }: { item: DueItem; commitment: Commitment }) {
  const pending = pendingCommitmentAmount([item]);
  const money = (minor: number) => formatMoney({ minor, currency: commitment.currency });
  const percentPaid = item.amountMinor > 0 ? Math.min(100, Math.max(0, (item.amountMinor - pending) / item.amountMinor * 100)) : 0;
  const status = pending === 0 ? 'Saldado' : item.paidMinor > 0 ? 'Abono parcial' : 'Pendiente';
  const totalLabel = commitment.type === 'installments' ? 'Monto de la cuota' : commitment.type === 'recurring' ? 'Monto del vencimiento' : 'Monto del compromiso';
  const month = item.date ? new Intl.DateTimeFormat('es-CL', { month: 'short', timeZone: 'UTC' }).format(new Date(item.date + 'T00:00:00Z')) : '';
  return <article className="commitment-due-card">
    <div className="commitment-due-date">
      {item.date ? <><span className="commitment-date-label">Vence</span><time dateTime={item.date}><strong>{item.date.slice(-2)}</strong><span>{month}</span><small>{item.date.slice(0,4)}</small></time></> :
        <><CalendarDays size={22} aria-hidden="true"/><strong className="commitment-undated-label">Sin fecha<br/>límite</strong></>}
    </div>
    <div className="commitment-due-body">
      <div className="commitment-due-heading">
        <div className="commitment-due-total"><span>{totalLabel}</span><strong>{money(item.amountMinor)}</strong></div>
        <span className={'commitment-due-status '+(pending===0?'is-settled':item.paidMinor>0?'is-partial':'')}>{status}</span>
      </div>
      <div className="commitment-due-progress" aria-hidden="true"><span style={{width:percentPaid+'%'}}/></div>
      <dl className="commitment-due-amounts">
        <div><dt>{commitment.direction === 'payable' ? 'Abonado' : 'Cobrado'}</dt><dd className="commitment-paid-amount">{money(item.paidMinor)}</dd></div>
        <div><dt>Pendiente</dt><dd>{money(pending)}</dd></div>
      </dl>
    </div>
  </article>;
}

function CommitmentDetail({ commitment, onNewMovement, onEdit, onDeleted }: { commitment: Commitment; onNewMovement:(refund:boolean)=>void;onEdit:()=>void;onDeleted:()=>void }) {
  const {data,update}=useData();
  const [deleting,setDeleting]=useState(false),[confirmDelete,setConfirmDelete]=useState(false);
  const [refund,setRefund]=useState(false),[movementId,setMovementId]=useState(''),[minor,setMinor]=useState(''),[error,setError]=useState('');
  const linked=data.transactions.filter(t=>t.commitmentLink?.commitmentId===commitment.id).sort((a,b)=>b.date.localeCompare(a.date));
  const net=linked.reduce((s,t)=>s+(t.commitmentLink!.refund?-1:1)*t.commitmentLink!.minor,0);
  const money = (minor: number) => formatMoney({ minor, currency: commitment.currency });
  const indefinite=commitment.schedule?.end.kind==='indefinite'&&!commitment.schedule.end.date;
  const items=commitmentItemsThrough(commitment,moneyDate()).filter(i=>!indefinite||i.date===null||i.date<=moneyDate());
  const nextSubscription=indefinite?futureCommitmentItems(commitment,moneyDate()).filter(i=>!items.some(existing=>existing.date===i.date)):[];
  const total = items.reduce((sum, item) => sum + item.amountMinor, 0);
  const paid = items.reduce((sum, item) => sum + item.paidMinor, 0);
  const excess=Math.max(0,net-total);
  const candidates=data.transactions.filter(t=>!t.commitmentLink&&t.amount.currency===commitment.currency&&t.kind===(((commitment.direction==='payable')!==refund)?'expense':'income'));
  const saveLink=async(id:string,remove=false)=>{setError('');try{const t=data.transactions.find(t=>t.id===id);if(!t)return;await update({kind:'link-movement',movementId:id,link:remove?undefined:{commitmentId:commitment.id,minor:Number(minor||Math.abs(t.amount.minor)),refund}});setMovementId('');setMinor('');}catch(err){setError(err instanceof Error?err.message:'No se pudo actualizar el abono.');}};
  return <div className="detail-block commitment-detail">
    <span className={'badge '+(commitment.direction === 'receivable' ? 'badge-income' : '')}>{commitment.direction === 'payable' ? 'Por pagar' : 'Por cobrar'}</span>
    <div className="commitment-detail-actions"><button className="button secondary" type="button" onClick={onEdit}><Pencil size={16}/> Editar</button><button className="button secondary commitment-delete-button" type="button" onClick={()=>setConfirmDelete(true)}><Trash2 size={16}/> Eliminar</button></div>
    {confirmDelete&&<section className="commitment-delete-confirm" role="group" aria-label="Confirmar eliminación"><h3>¿Eliminar este compromiso?</h3><p>Se eliminarán sus vencimientos y vínculos. Los movimientos y saldos de tus cuentas se conservarán.</p><div className="commitment-detail-actions"><button className="button secondary" type="button" disabled={deleting} onClick={()=>setConfirmDelete(false)}>Cancelar</button><button className="button primary commitment-delete-confirm-button" type="button" disabled={deleting} onClick={async()=>{setDeleting(true);setError('');try{await update({kind:'delete-commitment',commitmentId:commitment.id});onDeleted();}catch(err){setError(err instanceof Error?err.message:'No se pudo eliminar.');setDeleting(false);}}}>{deleting?'Eliminando…':'Confirmar eliminación'}</button></div>{error&&<p role="alert" className="form-error">{error}</p>}</section>}
    {commitment.description && <div><h3>Notas</h3><p>{commitment.description}</p></div>}
    <section className="commitment-detail-summary" aria-label="Resumen del compromiso">
      <div className="commitment-detail-main"><span>{indefinite?"Saldo vencido / vigente":"Saldo pendiente total"}</span><strong>{money(pendingCommitmentAmount(items))}</strong></div>
      <dl className="commitment-detail-totals"><div><dt>{indefinite?"Total generado hasta hoy":"Total del compromiso"}</dt><dd>{money(total)}</dd></div><div><dt>{commitment.direction === 'payable' ? 'Abonado al compromiso' : 'Cobrado del compromiso'}</dt><dd className="commitment-paid-amount">{money(paid)}</dd></div>{excess>0&&<div><dt>Total neto con excedente</dt><dd>{money(net)}</dd></div>}</dl>
    </section>
    {commitment.schedule && <div className="commitment-plan-summary"><CalendarDays size={19} aria-hidden="true"/><strong>{frequencyLabel(commitment.schedule.frequency)}</strong><span>{indefinite?"· Suscripción sin término":"· "+commitment.dueItems.length+" pagos programados"}</span>{!indefinite&&<span>· Último vencimiento: {new Intl.DateTimeFormat('es-CL', {dateStyle:'medium',timeZone:'UTC'}).format(new Date(commitment.dueItems[commitment.dueItems.length-1].date + 'T00:00:00Z'))}</span>}</div>}
    <section className="commitment-detail-obligations">
      <h3>{commitment.dueItems.some(i => i.date !== null) ? 'Vencimientos y saldos' : 'Saldo sin fecha límite'}</h3>
      <div className="commitment-due-list">{items.map(item => <CommitmentDueCard key={item.id} item={item} commitment={commitment}/>)}</div>
      {nextSubscription.length>0&&<><h3>Próximo pago previsto</h3><div className="commitment-due-list">{nextSubscription.map(item=><CommitmentDueCard key={item.id} item={item} commitment={commitment}/>)}</div></>}
      {!commitment.dueItems.length && <Empty title="Sin obligaciones registradas"/>}
    </section>
    <section className="form-stack"><h3>Historial de abonos y devoluciones</h3>{indefinite&&<button className="button secondary" type="button" onClick={async()=>{if(!window.confirm("¿Detener los vencimientos futuros de esta suscripción?"))return;try{await update({kind:"end-commitment",commitmentId:commitment.id});}catch(err){setError(err instanceof Error?err.message:"No se pudo finalizar.");}}}>Finalizar suscripción</button>}{excess>0&&<p className="form-help">Excedente pendiente de devolución: <strong>{money(excess)}</strong></p>}
      {linked.length?linked.map(t=><article className="commitment-due-card" key={t.id}><div className="commitment-due-body"><strong>{t.name}</strong><small>{t.date} · {t.commitmentLink!.refund?'Devolución':'Abono'}</small><strong>{money(t.commitmentLink!.minor)}</strong><button type="button" className="button secondary" onClick={()=>void saveLink(t.id,true)}>Desvincular</button></div></article>):<Empty title="Sin abonos registrados"/>}
      <button type="button" className="button primary" onClick={()=>onNewMovement(false)}>Registrar abono</button>{excess>0&&<button type="button" className="button secondary" onClick={()=>onNewMovement(true)}>Registrar devolución</button>}
      <label className="checkbox-label"><input type="checkbox" checked={refund} onChange={e=>{setRefund(e.target.checked);setMovementId('');}}/> Vincular una devolución</label>
      <label>Movimiento existente<select value={movementId} onChange={e=>setMovementId(e.target.value)}><option value="">Seleccionar movimiento</option>{candidates.map(t=><option key={t.id} value={t.id}>{t.date} · {t.name} · {money(Math.abs(t.amount.minor))}</option>)}</select></label>{movementId&&<><label>Abono parcial (vacío = total)<AmountInput currency="CLP" value={minor} onValueChange={setMinor}/></label><button type="button" className="button secondary" onClick={()=>void saveLink(movementId)}>Vincular movimiento</button></>}{error&&<p role="alert" className="form-error">{error}</p>}
    </section>
  </div>;
}

export function Commitments() {
  const { data,setMovementDraft } = useData();
  const [month, setMonth] = useState(currentMonth);
  const [direction, setDirection] = useState<'all' | 'payable' | 'receivable'>('all');
  const [categoryFilter,setCategoryFilter]=useState(ALL_COMMITMENTS);
  const [subcategoryFilter,setSubcategoryFilter]=useState(ALL_COMMITMENTS);
  const [statusFilter,setStatusFilter]=useState<CommitmentStatusFilter>('all');
  const [selected, setSelected] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing,setEditing]=useState<string>();
  const [addingMovement,setAddingMovement]=useState(false);
  const commitment = data.commitments.find(c=>c.id===selected);
  const allRows=commitmentListRows(data.commitments,data.categories,data.transactions,moneyDate());
  const allGroups=groupCommitmentRows(allRows);
  const availableCategories=allGroups.filter(g=>g.category).map(g=>g.category!);
  const effectiveCategory=categoryFilter===ALL_COMMITMENTS||categoryFilter===UNCATEGORIZED_COMMITMENTS||availableCategories.some(c=>c.id===categoryFilter)?categoryFilter:ALL_COMMITMENTS;
  const subGroups=allGroups.filter(g=>g.category&&(effectiveCategory===ALL_COMMITMENTS||g.category.id===effectiveCategory));
  const effectiveSubcategory=subGroups.some(g=>g.subgroups.some(s=>s.subcategory?.id===subcategoryFilter))?subcategoryFilter:ALL_COMMITMENTS;
  const rows=filterCommitmentRows(allRows,{direction,category:effectiveCategory,subcategory:effectiveSubcategory,status:statusFilter});
  const groups=groupCommitmentRows(rows);
  const summary=summarizeMonth({...data,commitments:rows.map(r=>r.commitment)},month);
  return <>
    <div className="page-heading"><div><h1>Compromisos<span className="accent-dot">.</span></h1><p>Conoce cuánto queda por pagar y cuánto queda por cobrar.</p></div><div className="heading-actions"><MonthPicker month={month} onChange={setMonth}/><button className="button primary" onClick={() => setAdding(true)}><Plus size={19}/> Nuevo compromiso</button></div></div>
    <div className="two-summary"><div className="panel small-summary"><CalendarDays size={20}/><span>Por pagar · {monthLabel(month)}</span><strong>{clp(summary.payable)}</strong></div><div className="panel small-summary"><ArrowDownLeft className="income-text"/><span>Por cobrar · {monthLabel(month)}</span><strong className="income-text">{clp(summary.receivable)}</strong></div></div>
    <div className="panel commitment-filters">
      <div className="segmented filter-segment" role="group" aria-label="Tipo de compromiso">{(['all','payable','receivable'] as const).map(v=><button key={v} className={direction===v?'selected':''} aria-pressed={direction===v} onClick={()=>setDirection(v)}>{v==='all'?'Todos':v==='payable'?'Por pagar':'Por cobrar'}</button>)}</div>
      <label>Categoría<select value={effectiveCategory} onChange={e=>{setCategoryFilter(e.target.value);setSubcategoryFilter(ALL_COMMITMENTS);}}><option value={ALL_COMMITMENTS}>Todas las categorías</option>{availableCategories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}{allGroups.some(g=>!g.category)&&<option value={UNCATEGORIZED_COMMITMENTS}>Sin categoría</option>}</select></label>
      <label>Subcategoría<select value={effectiveSubcategory} disabled={effectiveCategory===UNCATEGORIZED_COMMITMENTS} onChange={e=>setSubcategoryFilter(e.target.value)}><option value={ALL_COMMITMENTS}>Todas las subcategorías</option>{subGroups.map(g=><optgroup key={g.category!.id} label={g.category!.name}>{g.subgroups.filter(s=>s.subcategory).map(s=><option key={s.subcategory!.id} value={s.subcategory!.id}>{s.subcategory!.name}</option>)}</optgroup>)}</select></label>
      <label>Estado<select value={statusFilter} onChange={e=>setStatusFilter(e.target.value as CommitmentStatusFilter)}><option value="all">Todos</option><option value="pending">Pendientes o próximos</option><option value="settled">Saldados</option><option value="excess">Con excedente</option></select></label>
      <button type="button" className="button secondary" onClick={()=>{setDirection('all');setCategoryFilter(ALL_COMMITMENTS);setSubcategoryFilter(ALL_COMMITMENTS);setStatusFilter('all');}}>Limpiar filtros</button>
    </div>
    {groups.length?groups.map(g=><section className="commitment-category-section" key={g.category?.id??UNCATEGORIZED_COMMITMENTS}>
      <CommitmentCategoryBar category={g.category}/>
      {g.subgroups.map(s=><div className="commitment-subcategory-section" key={s.subcategory?.id??UNCATEGORIZED_COMMITMENTS}>
        {g.category&&<CommitmentCategoryBar category={s.subcategory} sub/>}
        <div className="commitments-grid">{s.rows.map(row=><CommitmentCard key={row.commitment.id} row={row} onClick={()=>setSelected(row.commitment.id)}/>)}</div>
      </div>)}
    </section>):<div className="panel"><Empty title="No hay compromisos para estos filtros"/></div>}
    {adding && <CommitmentForm onClose={() => setAdding(false)}/>}
    {editing&&data.commitments.some(c=>c.id===editing)&&<CommitmentForm key={editing} commitment={data.commitments.find(c=>c.id===editing)} onClose={()=>setEditing(undefined)}/>}
    {commitment && <SideDrawer title={commitment.name} onClose={() => setSelected('')}>
      <CommitmentDetail key={commitment.id} commitment={commitment} onEdit={()=>{setEditing(commitment.id);setSelected('');}} onDeleted={()=>setSelected('')} onNewMovement={refund=>{const kind=((commitment.direction==='payable')!==refund)?'expense':'income';setMovementDraft({...newMovementDraft(data),kind,productId:defaultMovementProduct(data,kind),name:commitment.name,commitmentId:commitment.id,refund});setSelected('');setAddingMovement(true);}}/>
    </SideDrawer>}
    {addingMovement&&<MovementForm onClose={()=>setAddingMovement(false)}/>}
  </>;
}
