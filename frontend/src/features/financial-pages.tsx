import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, CalendarDays, Landmark, Plus, Star } from 'lucide-react';
import { useData } from '../app/providers';
import { addMonths, clp, commitmentItemsForMonth, dateLabel, currentMonth, formatMoney, financialProductSections, monthLabel, pendingCommitmentAmount, productPath, summarizeMonth, undatedCommitmentItems } from '../domain/finance';
import { Empty, SideDrawer, MonthPicker, ProductCard, SectionTitle } from '../components/ui';
import { AccountForm, CommitmentForm } from './forms';
import { defaultMovementProduct, movementSources, setDefaultMovementProduct } from '../domain/movements';
import { frequencyLabel } from '../domain/commitments';
import type { Commitment, DueItem } from '../domain/models';


export function Accounts() {
  const { data, update } = useData();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const sections = financialProductSections(data.products, true);
  const previousLink = params.get('producto');
  if (previousLink) return <Navigate to={productPath(previousLink)} replace/>;
  return <>
    <div className="page-heading"><div><h1>Cuentas y tarjetas<span className="accent-dot">.</span></h1><p>Administra tus productos sin mezclar dinero y cupo de crédito.</p></div><button className="button primary" onClick={() => setAdding(true)}><Plus size={19}/> Agregar producto</button></div>
    <section className="panel account-preference"><span className="metric-icon brand"><Star size={19}/></span><div><h2>Producto predeterminado</h2><p>Se seleccionará al registrar un nuevo gasto.</p></div><label><select aria-label="Producto predeterminado para gastos" value={defaultMovementProduct(data,'expense')} onChange={e=>{try{update(d=>setDefaultMovementProduct(d,e.target.value));}catch{/* El proveedor muestra el aviso. */}}}>{financialProductSections(movementSources(data,'expense')).map(group=><optgroup key={group.key} label={group.title}>{group.products.map(p=><option key={p.id} value={p.id}>{p.alias??p.name}{p.institutionName?' · '+p.institutionName:''}{p.last4?' · •••• '+p.last4:''}</option>)}</optgroup>)}</select></label></section>
    {sections.map(s => <section className="account-group" key={s.key}><SectionTitle title={s.title} subtitle={s.subtitle}/><div className="products-grid">{s.products.length ? s.products.map(p => <ProductCard key={p.id} product={p} onClick={() => navigate(productPath(p.id))}/>) : <div className="panel"><Empty title={s.empty}/></div>}</div></section>)}
    {adding && <AccountForm onClose={() => setAdding(false)}/>}
  </>;
}
export { Movements } from './movements';
function CommitmentCard({ commitment: c, items, undated = false, onClick }: { commitment: Commitment; items: DueItem[]; undated?: boolean; onClick: () => void }) {
  const total = items.reduce((s,i) => s + i.amountMinor, 0);
  const pending = pendingCommitmentAmount(items);
  const paid = total - pending;
  const money = (minor: number) => formatMoney({ minor, currency: c.currency });
  return <button type="button" className="panel commitment-card" onClick={onClick}>
    <div className="commitment-card-heading"><span className={'badge '+(c.direction === 'receivable' ? 'badge-income' : '')}>{c.direction === 'payable' ? 'Por pagar' : 'Por cobrar'}</span><span className="commitment-state">{pending === 0 ? 'Saldado' : paid > 0 ? 'Parcial' : 'Pendiente'}</span></div>
    <h3>{c.name}</h3><span className="muted-text">{undated ? 'Saldo pendiente · Sin fecha límite' : 'Pendiente del mes' + (c.schedule ? ' · ' + frequencyLabel(c.schedule.frequency) + (items.length > 1 ? ' · ' + items.length + ' vencimientos' : '') : '')}</span>
    <strong>{money(pending)}</strong>
    <div className="bar-track"><div className="bar-fill" style={{ width: (total ? paid/total*100 : 0)+'%', background:'var(--brand)' }}/></div>
    <div className="commitment-card-bottom"><span>{money(paid)} abonado</span><span>{money(total)} {undated?'total':'previsto'}</span></div>
  </button>;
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

function CommitmentDetail({ commitment }: { commitment: Commitment }) {
  const money = (minor: number) => formatMoney({ minor, currency: commitment.currency });
  const total = commitment.dueItems.reduce((sum, item) => sum + item.amountMinor, 0);
  const paid = commitment.dueItems.reduce((sum, item) => sum + item.paidMinor, 0);
  return <div className="detail-block commitment-detail">
    <span className={'badge '+(commitment.direction === 'receivable' ? 'badge-income' : '')}>{commitment.direction === 'payable' ? 'Por pagar' : 'Por cobrar'}</span>
    {commitment.description && <div><h3>Notas</h3><p>{commitment.description}</p></div>}
    <section className="commitment-detail-summary" aria-label="Resumen del compromiso">
      <div className="commitment-detail-main"><span>Saldo pendiente total</span><strong>{money(pendingCommitmentAmount(commitment.dueItems))}</strong></div>
      <dl className="commitment-detail-totals"><div><dt>Total del compromiso</dt><dd>{money(total)}</dd></div><div><dt>{commitment.direction === 'payable' ? 'Total abonado' : 'Total cobrado'}</dt><dd className="commitment-paid-amount">{money(paid)}</dd></div></dl>
    </section>
    {commitment.schedule && <div className="commitment-plan-summary"><CalendarDays size={19} aria-hidden="true"/><strong>{frequencyLabel(commitment.schedule.frequency)}</strong><span>· {commitment.dueItems.length} pagos programados</span><span>· Último vencimiento: {new Intl.DateTimeFormat('es-CL', {dateStyle:'medium',timeZone:'UTC'}).format(new Date(commitment.dueItems[commitment.dueItems.length-1].date + 'T00:00:00Z'))}</span></div>}
    <section className="commitment-detail-obligations">
      <h3>{commitment.dueItems.some(i => i.date !== null) ? 'Vencimientos y saldos' : 'Saldo sin fecha límite'}</h3>
      <div className="commitment-due-list">{commitment.dueItems.map(item => <CommitmentDueCard key={item.id} item={item} commitment={commitment}/>)}</div>
      {!commitment.dueItems.length && <Empty title="Sin obligaciones registradas"/>}
    </section>
    <p className="form-help">El detalle de abonos y las devoluciones se habilitarán con el flujo financiero definitivo.</p>
  </div>;
}

export function Commitments() {
  const { data } = useData();
  const [month, setMonth] = useState(currentMonth);
  const [direction, setDirection] = useState<'all' | 'payable' | 'receivable'>('all');
  const [selected, setSelected] = useState('');
  const [adding, setAdding] = useState(false);
  const summary = summarizeMonth(data, month);
  const commitment = data.commitments.find(c => c.id === selected);
  const records = data.commitments.filter(c => direction === 'all' || c.direction === direction);
  const dated = records.map(c => ({ c, items: commitmentItemsForMonth(c.dueItems, month) })).filter(r => r.items.length);
  const undated = records.map(c => ({ c, items: undatedCommitmentItems(c.dueItems) })).filter(r => r.items.length);
  return <>
    <div className="page-heading"><div><h1>Compromisos<span className="accent-dot">.</span></h1><p>Conoce cuánto queda por pagar y cuánto queda por cobrar.</p></div><div className="heading-actions"><MonthPicker month={month} onChange={setMonth}/><button className="button primary" onClick={() => setAdding(true)}><Plus size={19}/> Nuevo compromiso</button></div></div>
    <div className="two-summary"><div className="panel small-summary"><CalendarDays size={20}/><span>Por pagar este mes</span><strong>{clp(summary.payable)}</strong></div><div className="panel small-summary"><ArrowDownLeft className="income-text"/><span>Por cobrar este mes</span><strong className="income-text">{clp(summary.receivable)}</strong></div></div>
    <div className="segmented filter-segment">{(['all','payable','receivable'] as const).map(v => <button key={v} className={direction === v ? 'selected' : ''} aria-pressed={direction===v} onClick={() => setDirection(v)}>{v === 'all' ? 'Todos' : v === 'payable' ? 'Por pagar' : 'Por cobrar'}</button>)}</div>
    <section className="commitment-period"><SectionTitle title="Vencimientos del mes" subtitle={monthLabel(month)}/>
      <div className="commitments-grid">{dated.map(({c,items})=><CommitmentCard key={c.id} commitment={c} items={items} onClick={()=>setSelected(c.id)}/>)}{!dated.length && <div className="panel"><Empty title="No hay vencimientos este mes"/></div>}</div>
    </section>
    {undated.length>0 && <section className="commitment-period"><SectionTitle title="Sin fecha límite" subtitle="Saldos independientes del mes seleccionado, excluidos de las proyecciones."/>
      <div className="commitments-grid">{undated.map(({c,items})=><CommitmentCard key={c.id} commitment={c} items={items} undated onClick={()=>setSelected(c.id)}/>)}</div>
    </section>}
    {adding && <CommitmentForm onClose={() => setAdding(false)}/>}
    {commitment && <SideDrawer title={commitment.name} onClose={() => setSelected('')}>
      <CommitmentDetail commitment={commitment}/>
    </SideDrawer>}
  </>;
}
export function Projections() {
  const { data } = useData(); const [month,setMonth] = useState(currentMonth); const [horizon,setHorizon] = useState(6);
  const months = Array.from({length:horizon},(_,i)=>addMonths(month,i));
  const rows = months.map(m=>({month:m,...summarizeMonth(data,m)}));
  const max = Math.max(1,...rows.flatMap(r=>[r.payable,r.receivable]));
  const due = data.commitments.filter(c=>c.currency==='CLP').flatMap(c=>commitmentItemsForMonth(c.dueItems,month).filter(i=>i.paidMinor<i.amountMinor).map(i=>({...i,commitment:c,pending:i.amountMinor-i.paidMinor}))).sort((a,b)=>a.date.localeCompare(b.date));
  const types = [{type:'recurring',title:'Recurrentes'},{type:'installments',title:'Cuotas'},{type:'balance',title:'Otros compromisos'}] as const;
  return <><div className="page-heading"><div><h1>Próximamente<span className="accent-dot">.</span></h1><p>Anticipa tus pagos y cobros según los vencimientos registrados.</p></div><div className="heading-actions"><MonthPicker month={month} onChange={setMonth}/><Link to="/compromisos" className="button secondary">Administrar compromisos</Link></div></div>
    <section className="panel forward-panel"><SectionTitle title="Proyección de compromisos" subtitle="Montos pendientes por mes · CLP" action={<select aria-label="Horizonte de proyección" value={horizon} onChange={e=>setHorizon(Number(e.target.value))}><option value={6}>6 meses</option><option value={12}>12 meses</option></select>}/><div className="activity-metrics"><div><span>Por pagar en el mes</span><strong>{clp(rows[0].payable)}</strong></div><div><span>Por cobrar en el mes</span><strong className="income-text">{clp(rows[0].receivable)}</strong></div><div><span>Pagos previstos en {horizon} meses</span><strong>{clp(rows.reduce((sum,r)=>sum+r.payable,0))}</strong></div></div><div className="forward-chart-scroll"><div className="forward-chart" style={{gridTemplateColumns:`repeat(${horizon},minmax(76px,1fr))`}}>{rows.map(r=><div className="forward-column" key={r.month}><div className="forward-bars"><div title={`Por pagar: ${clp(r.payable)}`} style={{height:`${r.payable/max*100}%`}} className="forward-payable"/><div title={`Por cobrar: ${clp(r.receivable)}`} style={{height:`${r.receivable/max*100}%`}} className="forward-receivable"/></div><strong>{monthLabel(r.month).split(' ')[0].slice(0,3)} {r.month.slice(2,4)}</strong><small>{clp(r.payable)}</small><small className="income-text">{clp(r.receivable)}</small></div>)}</div></div><div className="legend"><span><i className="legend-payable"/> Por pagar</span><span><i className="legend-receivable"/> Por cobrar</span></div></section>
    <div className="upcoming-groups">{types.map(g=><section className="panel upcoming-group" key={g.type}><SectionTitle title={g.title}/>{due.filter(i=>i.commitment.type===g.type).length?due.filter(i=>i.commitment.type===g.type).map(i=><div className="due-row" key={i.id}><span className="due-date"><b>{i.date.slice(-2)}</b><small>{dateLabel(i.date).split(' ').at(-1)}</small></span><div><strong>{i.commitment.name}</strong><small>{i.commitment.direction==='payable'?'Por pagar':'Por cobrar'}</small></div><strong className={i.commitment.direction==='receivable'?'income-text':''}>{clp(i.pending)}</strong></div>):<Empty title="Sin vencimientos este mes"/>}</section>)}</div>
    <div className="panel info-panel"><Landmark size={22}/><div><h3>Proyección, no saldo disponible</h3><p>Solo se incluyen vencimientos registrados y pendientes. Los compromisos sin fecha límite, estados de cuenta y gastos futuros sin datos confirmados no se proyectan.</p></div></div></>;
}
