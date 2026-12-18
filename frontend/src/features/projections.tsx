import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CreditCard, Landmark } from 'lucide-react';
import { useData } from '../app/providers';
import { Empty, MonthPicker, SectionTitle } from '../components/ui';
import { productAppearanceProps } from '../components/product-appearance';
import { addMonths, clp, commitmentItemsForMonth, currentMonth, dateLabel, formatMoney, moneyDate, monthLabel, productPath, summarizeMonth } from '../domain/finance';
import { cardCycleEstimates, estimatedPaymentsForMonth } from '../domain/card-projections';
import { hasCardSchedule } from '../domain/card-schedule';

const fullDate=(date:string)=>dateLabel(date)+' '+date.slice(0,4);
const clpTotal=(minor:number|null)=>minor===null||!Number.isSafeInteger(minor)?'Fuera de rango':clp(minor);
const sum=(a:number,b:number|null)=>b===null||!Number.isSafeInteger(a+b)?null:a+b;

export function Projections(){
  const {data}=useData();
  const [month,setMonth]=useState(currentMonth);
  const [horizon,setHorizon]=useState(6);
  const [excluded,setExcluded]=useState<Set<string>>(()=>new Set());
  const today=moneyDate();
  const cycles=cardCycleEstimates(data,today);
  const rows=Array.from({length:horizon},(_,i)=>{
    const m=addMonths(month,i),summary=summarizeMonth(data,m);
    const cards=estimatedPaymentsForMonth(cycles,m,'CLP',excluded);
    return {month:m,payable:summary.payable,receivable:summary.receivable,cards,total:sum(summary.payable,cards)};
  });
  const max=Math.max(1,...rows.flatMap(r=>[r.payable,r.receivable,r.cards??0]));
  const due=data.commitments.filter(c=>c.currency==='CLP').flatMap(c=>commitmentItemsForMonth(c.dueItems,month).filter(i=>i.paidMinor<i.amountMinor).map(i=>({...i,commitment:c,pending:i.amountMinor-i.paidMinor}))).sort((a,b)=>a.date.localeCompare(b.date));
  const types=[{type:'recurring',title:'Recurrentes'},{type:'installments',title:'Cuotas'},{type:'balance',title:'Otros compromisos'}] as const;
  const toggle=(id:string)=>setExcluded(old=>{const next=new Set(old);if(next.has(id))next.delete(id);else next.add(id);return next;});
  return <>
    <div className="page-heading"><div><h1>Proyección<span className="accent-dot">.</span></h1><p>Anticipa tus pagos y cobros por fecha de vencimiento.</p></div><div className="heading-actions"><MonthPicker month={month} onChange={setMonth}/><Link to="/compromisos" className="button secondary">Administrar compromisos</Link></div></div>
    <section className="panel forward-panel">
      <SectionTitle title="Flujo previsto" subtitle="Por mes de pago · CLP" action={<select aria-label="Horizonte de proyección" value={horizon} onChange={e=>setHorizon(Number(e.target.value))}><option value={6}>6 meses</option><option value={12}>12 meses</option></select>}/>
      <div className="activity-metrics">
        <div><span>Por pagar proyectado en el mes</span><strong>{clpTotal(rows[0].total)}</strong></div>
        <div><span>Compras de tarjeta estimadas</span><strong>{clpTotal(rows[0].cards)}</strong></div>
        <div><span>Por cobrar en el mes</span><strong className="income-text">{clpTotal(rows[0].receivable)}</strong></div>
      </div>
      <div className="forward-chart-scroll"><div className="forward-chart" style={{gridTemplateColumns:`repeat(${horizon},minmax(86px,1fr))`}}>{rows.map(r=><div className="forward-column" key={r.month}>
        <div className="forward-bars">
          <div title={`Compromisos por pagar: ${clpTotal(r.payable)}`} style={{height:`${r.payable/max*100}%`}} className="forward-payable"/>
          <div title={`Compras de tarjeta estimadas: ${clpTotal(r.cards)}`} style={{height:`${(r.cards??0)/max*100}%`}} className="forward-card-estimate"/>
          <div title={`Por cobrar: ${clpTotal(r.receivable)}`} style={{height:`${r.receivable/max*100}%`}} className="forward-receivable"/>
        </div>
        <strong>{monthLabel(r.month).split(' ')[0].slice(0,3)} {r.month.slice(2,4)}</strong>
        <small title="Total por pagar proyectado">{clpTotal(r.total)}</small><small className="income-text" title="Por cobrar">{clpTotal(r.receivable)}</small>
      </div>)}</div></div>
      <div className="legend"><span><i className="legend-payable"/> Compromisos por pagar</span><span><i className="forward-card-estimate"/> Compras de tarjeta (estimadas)</span><span><i className="legend-receivable"/> Por cobrar</span></div>
      <div className="projection-horizon">Pagos previstos en {horizon} meses <strong>{clpTotal(rows.reduce<number|null>((total,r)=>total===null||r.total===null?null:sum(total,r.total),0))}</strong></div>
    </section>
    <section className="panel projection-cycles">
      <SectionTitle title="Ciclos de facturación" subtitle="Compras registradas del ciclo actual y cierres estimados con pago en este mes o siguientes." action={<Link to="/tarjetas" className="text-link">Ver estados de cuenta</Link>}/>
      {!cycles.length?<Empty title="No tienes tarjetas de crédito activas"/>:<div className="projection-cycle-list">{cycles.map(c=>{
        const name=c.product.alias??c.product.name;
        const appearance=productAppearanceProps(c.product.appearance);
        const included=!excluded.has(c.product.id);
        const hasClp=c.amounts.some(a=>a.currency==='CLP');
        return <article className="projection-cycle" key={c.product.id+':'+(c.cycle?.closingDate??'unknown')}>
          <div className="projection-cycle-product">
            <span className={`shortcut-icon credit-card statement-thumb${appearance.className}`} style={appearance.style} aria-hidden="true"><CreditCard size={19}/></span>
            <div><Link to={productPath(c.product.id)}><strong>{name}</strong></Link><small>{c.product.institutionName??'Tarjeta de crédito'}</small></div>
          </div>
          {c.cycle?<><dl className="projection-cycle-dates">
            <div><dt>Compras del período</dt><dd>{fullDate(c.cycle.start)} – {fullDate(c.cycle.end)}</dd></div>
            <div><dt>{hasCardSchedule(c.product)?'Cierre estimado':'Cierre previsto'}</dt><dd>{fullDate(c.cycle.closingDate)}{c.cycle.closingDate<=today&&<small>Sin confirmar</small>}</dd></div>
            <div><dt>Pago {c.payment?.estimated?'estimado':c.payment?'informado':''}</dt><dd>{c.payment?fullDate(c.payment.date):'Sin fecha · no incluido'}</dd></div>
          </dl><div className="projection-cycle-amounts">
            <small>{c.purchaseCount} {c.purchaseCount===1?'compra registrada':'compras registradas'}</small>
            {c.amounts.length?c.amounts.map(a=><strong key={a.currency}>{a.minor===null?'Fuera de rango':formatMoney({minor:a.minor,currency:a.currency})}</strong>):<strong>{clp(0)}</strong>}
            {c.payment&&hasClp&&<button type="button" className="button secondary projection-toggle" aria-pressed={included} aria-label={`Incluir ${name} en proyección CLP`} onClick={()=>toggle(c.product.id)}>{included?'Incluida · excluir':'Excluida · incluir'}</button>}
          </div>{c.skippedInstallments>0&&<p className="form-help projection-cycle-note">{c.skippedInstallments} compra(s) en cuotas sin calendario confirmado, excluidas de la estimación.</p>}</>:<p className="form-help projection-cycle-note">Configura los días de facturación y pago de la tarjeta para calcular sus ciclos.</p>}
        </article>;
      })}</div>}
      {cycles.length>0&&<p className="form-help">Excluye una tarjeta si sus pagos previstos ya están registrados como compromisos. Se excluirán todos sus ciclos. Las monedas distintas de CLP se muestran por separado.</p>}
    </section>
    <div className="upcoming-groups">{types.map(g=><section className="panel upcoming-group" key={g.type}><SectionTitle title={g.title}/>{due.filter(i=>i.commitment.type===g.type).length?due.filter(i=>i.commitment.type===g.type).map(i=><div className="due-row" key={i.id}><span className="due-date"><b>{i.date.slice(-2)}</b><small>{dateLabel(i.date).split(' ').at(-1)}</small></span><div><strong>{i.commitment.name}</strong><small>{i.commitment.direction==='payable'?'Por pagar':'Por cobrar'}</small></div><strong className={i.commitment.direction==='receivable'?'income-text':''}>{clp(i.pending)}</strong></div>):<Empty title="Sin vencimientos este mes"/>}</section>)}</div>
    <div className="panel info-panel"><Landmark size={22}/><div><h3>Proyección, no saldo disponible</h3><p>Los compromisos pendientes y las compras estimadas son fuentes distintas. No se incluyen estados de cuenta reales ya registrados, compras futuras, intereses ni otros cargos desconocidos. No se concilian pagos de tarjeta automáticamente.</p></div></div>
  </>;
}
