import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, CalendarDays, Plus } from 'lucide-react';
import { useData } from '../app/providers';
import { clp, commitmentItemsForMonth, currentMonth, formatMoney, financialProductSections, monthLabel, pendingCommitmentAmount, productPath, summarizeMonth, undatedCommitmentItems } from '../domain/finance';
import { Empty, SideDrawer, MonthPicker, SectionTitle } from '../components/ui';
import { AccountForm, CommitmentForm } from './forms';
import { ManagedProductCard } from './managed-product-card';
import { frequencyLabel } from '../domain/commitments';
import type { Commitment, DueItem, ProductType } from '../domain/models';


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
      <SectionTitle title={s.title} subtitle={s.subtitle}/>
      <div className="products-grid">
        {s.products.map(p => <ManagedProductCard key={p.id} product={p}/>)}
        {s.addLabel ? <button type="button" className="product-card product-add-card" onClick={() => setAdding(s.key)}>
          <Plus size={32} aria-hidden="true"/><span>{s.addLabel}</span>
        </button> : !s.products.length && <div className="panel"><Empty title={s.empty}/></div>}
      </div>
    </section>)}
    {adding && <AccountForm initialType={adding} onClose={() => setAdding(null)}/>}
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
