import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, CreditCard, Landmark, X } from 'lucide-react';
import { useData } from '../app/providers';
import { Empty, MonthPicker, SectionTitle } from '../components/ui';
import { AmountInput } from '../components/amount-input';
import { OkanameCardArtwork } from '../components/okaname-card-artwork';
import { productAppearanceProps } from '../components/product-appearance';
import { addMonths, clp, commitmentMonthItems, currentMonth, dateLabel, formatMoney, moneyDate, monthLabel, productPath } from '../domain/finance';
import { cardCycleEstimates } from '../domain/card-projections';
import { hasCardSchedule } from '../domain/card-schedule';
import { forecastEntries, forecastTotals, sumMinor, undatedProjectionCandidates, type ForecastEntry, type ProjectionScenario, type SimulatedForecastEntry } from '../domain/cashflow';
import { isCommitmentDate } from '../domain/commitments';
import { parseMovementMinor } from '../domain/movements';

const fullDate=(date:string)=>dateLabel(date)+' '+date.slice(0,4);
const clpTotal=(minor:number|null)=>minor===null||!Number.isSafeInteger(minor)?'Fuera de rango':clp(minor);
const simulated=(e:ForecastEntry):e is SimulatedForecastEntry=>e.kind==='simulated-payable'||e.kind==='simulated-receivable';
type SimulationDraft={month:string;mode:ProjectionScenario['mode'];partial:string};
const emptyDraft:SimulationDraft={month:'',mode:'full',partial:''};

export function Projections(){
  const {data}=useData();
  const [month,setMonth]=useState(currentMonth);
  const [horizon,setHorizon]=useState(6);
  const [excluded,setExcluded]=useState<Set<string>>(()=>new Set());
  const [scenarioDrafts,setScenarioDrafts]=useState<Record<string,SimulationDraft>>({});
  const today=moneyDate();
  const cycles=cardCycleEstimates(data,today);
  const candidates=undatedProjectionCandidates(data);
  const scenarios:Record<string,ProjectionScenario>=Object.fromEntries(Object.entries(scenarioDrafts).map(([id,draft])=>[id,draft.mode==='full'?{month:draft.month,mode:'full'}:{month:draft.month,mode:'partial',minor:parseMovementMinor(draft.partial,'CLP')}]));
  const entries=forecastEntries(data,cycles,excluded,scenarios,addMonths(month,horizon)+"-01");
  const selectedSimulations=entries.filter(e=>e.month===month).filter(simulated);
  const scenarioCount=entries.filter(simulated).length;
  const changeScenario=(id:string,patch:Partial<SimulationDraft>)=>{
    if(patch.month&&!isCommitmentDate(patch.month+'-01'))return;
    setScenarioDrafts(previous=>({...previous,[id]:{...(previous[id]??emptyDraft),...patch}}));
    if(patch.month)setMonth(patch.month);
  };
  const removeScenario=(id:string)=>setScenarioDrafts(previous=>{const next={...previous};delete next[id];return next;});
  const rows=Array.from({length:horizon},(_,i)=>{
    const m=addMonths(month,i);
    return {month:m,...forecastTotals(entries.filter(e=>e.month===m))};
  });
  const max=Math.max(1,...rows.flatMap(r=>[r.payable??0,r.receivable??0,r.cards??0,r.simulatedPayable??0,r.simulatedReceivable??0]));
  const height=(amount:number|null)=>`${(amount??0)/max*100}%`;
  const due=data.commitments.filter(c=>c.currency==='CLP').flatMap(c=>commitmentMonthItems(c,month).filter(i=>i.paidMinor<i.amountMinor).map(i=>({...i,commitment:c,pending:i.amountMinor-i.paidMinor}))).sort((a,b)=>a.date.localeCompare(b.date));
  const types=[{type:'recurring',title:'Recurrentes'},{type:'installments',title:'Cuotas'},{type:'balance',title:'Otros compromisos'}] as const;
  const toggle=(id:string)=>setExcluded(old=>{const next=new Set(old);if(next.has(id))next.delete(id);else next.add(id);return next;});
  return <>
    <div className="page-heading"><div><h1>Proyección<span className="accent-dot">.</span></h1><p>Anticipa tus pagos y cobros por fecha de vencimiento.</p></div><div className="heading-actions"><MonthPicker month={month} onChange={setMonth}/><Link to="/compromisos" className="button secondary">Administrar compromisos</Link></div></div>
    <section className="panel projection-simulation">
      <SectionTitle title="Simular compromisos sin fecha límite" subtitle="Elige un mes y simula el saldo completo o un abono. No se registran movimientos ni se modifican los compromisos." action={Object.keys(scenarioDrafts).length>0?<button type="button" className="button secondary" onClick={()=>setScenarioDrafts({})}>Limpiar simulación</button>:undefined}/>
      {candidates.length?<div className="simulation-list">{candidates.map(c=>{
        const draft=scenarioDrafts[c.id]??emptyDraft;
        const partialMinor=parseMovementMinor(draft.partial,'CLP');
        const invalid=draft.mode==='partial'&&(!Number.isSafeInteger(partialMinor)||partialMinor>c.minor);
        const active=entries.some(e=>simulated(e)&&e.id===c.id);
        return <div key={c.id} className={'simulation-row'+(active?' is-simulated':'')}>
          <div className="simulation-identity"><strong>{c.name}</strong><small>{c.direction==='payable'?'Por pagar':'Por cobrar'} · {clp(c.minor)} pendiente</small></div>
          <div className="simulation-actions">
            <label className="simulation-field simulation-date"><span>Mes a simular</span><span className="simulation-month-input"><CalendarDays size={17} aria-hidden="true"/><input type="month" aria-label={`Mes simulado: ${c.name}`} value={draft.month} onChange={e=>changeScenario(c.id,{month:e.target.value})}/></span></label>
            <div className="simulation-field"><span>Modalidad</span><div className="simulation-mode" role="group" aria-label={`Modalidad de simulación: ${c.name}`}><button type="button" className="button secondary" aria-pressed={draft.mode==='full'} onClick={()=>changeScenario(c.id,{mode:'full'})}>Saldo completo</button><button type="button" className="button secondary" aria-pressed={draft.mode==='partial'} onClick={()=>changeScenario(c.id,{mode:'partial'})}>Abono</button></div></div>
            {draft.mode==='partial'&&<label className="simulation-field simulation-amount"><span>Monto del abono (CLP)</span><AmountInput currency="CLP" aria-label={`Monto del abono: ${c.name}`} aria-invalid={invalid} value={draft.partial} placeholder="0" onValueChange={partial=>changeScenario(c.id,{partial})}/></label>}
            {scenarioDrafts[c.id]&&<button type="button" className="icon-button compact simulation-remove" aria-label={`Quitar simulación de ${c.name}`} onClick={()=>removeScenario(c.id)}><X size={18}/></button>}
            {invalid&&<small className="simulation-error" role="status">Ingresa un abono mayor a $0 y de hasta {clp(c.minor)}.</small>}
          </div>
        </div>;
      })}</div>:<p className="form-help">No tienes compromisos pendientes en CLP sin fecha límite.</p>}
      {scenarioCount>0&&<p className="simulation-status" role="status">{scenarioCount} {scenarioCount===1?'compromiso simulado':'compromisos simulados'} · {selectedSimulations.length} en {monthLabel(month)}. Los saldos originales se conservan.</p>}
    </section>
    <section className="panel forward-panel">
      <SectionTitle title="Flujo previsto" subtitle={'Por mes de pago · CLP'+(scenarioCount?' · con simulación':'')} action={<select aria-label="Horizonte de proyección" value={horizon} onChange={e=>setHorizon(Number(e.target.value))}><option value={6}>6 meses</option><option value={12}>12 meses</option></select>}/>
      <div className="activity-metrics">
        <div><span>Por pagar proyectado en el mes</span><strong>{clpTotal(rows[0].total)}</strong></div>
        <div><span>Compras de tarjeta estimadas</span><strong>{clpTotal(rows[0].cards)}</strong></div>
        <div><span>Por cobrar en el mes</span><strong className="income-text">{clpTotal(rows[0].totalReceivable)}</strong></div>
      </div>
      {selectedSimulations.length>0&&<div className="simulation-impact" aria-live="polite"><div><span>Flujo neto sin simulación</span><strong>{clpTotal(rows[0].baselineNet)}</strong></div><div><span>Pagos / cobros simulados</span><strong><span className="expense-text">−{clpTotal(rows[0].simulatedPayable)}</span> / <span className="income-text">+{clpTotal(rows[0].simulatedReceivable)}</span></strong></div><div><span>Flujo neto con simulación</span><strong className={(rows[0].net??0)<0?'expense-text':'income-text'}>{clpTotal(rows[0].net)}</strong></div></div>}
      <div className="forward-chart-scroll"><div className="forward-chart" style={{gridTemplateColumns:`repeat(${horizon},minmax(86px,1fr))`}}>{rows.map(r=><div className="forward-column" key={r.month}>
        <div className="forward-bars">
          <div title={`Compromisos por pagar: ${clpTotal(r.payable)}`} style={{height:height(r.payable)}} className="forward-payable"/>
          <div title={`Compras de tarjeta estimadas: ${clpTotal(r.cards)}`} style={{height:height(r.cards)}} className="forward-card-estimate"/>
          <div title={`Por cobrar: ${clpTotal(r.receivable)}`} style={{height:height(r.receivable)}} className="forward-receivable"/>
          {scenarioCount>0&&<><div title={`Pago simulado: ${clpTotal(r.simulatedPayable)}`} style={{height:height(r.simulatedPayable)}} className="forward-simulated-payable"/><div title={`Cobro simulado: ${clpTotal(r.simulatedReceivable)}`} style={{height:height(r.simulatedReceivable)}} className="forward-simulated-receivable"/></>}
        </div>
        <strong>{monthLabel(r.month).split(' ')[0].slice(0,3)} {r.month.slice(2,4)}</strong>
        <small title="Total por pagar proyectado">{clpTotal(r.total)}</small><small className="income-text" title="Por cobrar">{clpTotal(r.totalReceivable)}</small>
      </div>)}</div></div>
      <div className="legend"><span><i className="legend-payable"/> Compromisos por pagar</span><span><i className="forward-card-estimate"/> Compras de tarjeta (estimadas)</span><span><i className="legend-receivable"/> Por cobrar</span>{scenarioCount>0&&<><span><i className="forward-simulated-payable"/> Pagos simulados</span><span><i className="forward-simulated-receivable"/> Cobros simulados</span></>}</div>
      <div className="projection-horizon">Pagos previstos en {horizon} meses <strong>{clpTotal(sumMinor(rows.map(r=>r.total)))}</strong></div>
    </section>
    {selectedSimulations.length>0&&<section className="panel projection-timeline">
      <SectionTitle title="Detalle de la simulación" subtitle={`${monthLabel(month)} · Importes hipotéticos y saldo restante, sin asignar un día de pago o cobro.`}/>
      {selectedSimulations.map(e=><div className="simulation-month-detail" key={e.id}><div><strong>{e.name}</strong><small>{e.kind==='simulated-receivable'?'Cobro':'Pago'} simulado · {e.mode==='full'?'Saldo completo':'Abono'}</small></div><div><small>Monto simulado</small><strong className={e.kind==='simulated-receivable'?'income-text':'expense-text'}>{e.kind==='simulated-receivable'?'+':'−'}{clp(e.minor)}</strong></div><div><small>Saldo pendiente después de simular</small><strong>{clp(e.remainingMinor)}</strong></div></div>)}
    </section>}
    <section className="panel projection-cycles">
      <SectionTitle title="Ciclos de facturación" subtitle="Compras registradas del ciclo actual y cierres estimados con pago en este mes o siguientes." action={<Link to="/tarjetas" className="text-link">Ver estados de cuenta</Link>}/>
      {!cycles.length?<Empty title="No tienes tarjetas de crédito activas"/>:<div className="projection-cycle-list">{cycles.map(c=>{
        const name=c.product.alias??c.product.name;
        const appearance=productAppearanceProps(c.product);
        const included=!excluded.has(c.product.id);
        const hasClp=c.amounts.some(a=>a.currency==='CLP');
        return <article className="projection-cycle" key={c.product.id+':'+(c.installmentPayment?'cuotas:'+c.payment?.date:c.cycle?.closingDate??'unknown')}>
          <div className="projection-cycle-product">
            <OkanameCardArtwork product={c.product} fallback={<span className={`shortcut-icon credit-card statement-thumb${appearance.className}`} style={appearance.style} aria-hidden="true"><CreditCard size={19}/></span>}/>
            <div><Link to={productPath(c.product.id)}><strong>{name}</strong></Link><small>{c.product.institutionName??'Tarjeta de crédito'}</small></div>
          </div>
          {c.installmentPayment?<><dl className="projection-cycle-dates"><div><dt>Cuotas pendientes</dt><dd>{c.purchaseCount}</dd></div><div><dt>Pago previsto</dt><dd>{fullDate(c.payment!.date)}</dd></div></dl><div className="projection-cycle-amounts"><strong>{clpTotal(c.amounts[0].minor)}</strong><button type="button" className="button secondary" aria-pressed={included} onClick={()=>toggle(c.product.id)}>{included?'Incluida · excluir':'Excluida · incluir'}</button></div></>:c.cycle?<><dl className="projection-cycle-dates">
            <div><dt>Compras del período</dt><dd>{fullDate(c.cycle.start)} – {fullDate(c.cycle.end)}</dd></div>
            <div><dt>{c.product.nextBillingDate===c.cycle.closingDate?'Cierre informado':hasCardSchedule(c.product)?'Cierre estimado':'Cierre previsto'}</dt><dd>{fullDate(c.cycle.closingDate)}{c.cycle.closingDate<=today&&<small>Sin confirmar</small>}</dd></div>
            <div><dt>Pago {c.payment?.estimated?'estimado':c.payment?'informado':''}</dt><dd>{c.payment?fullDate(c.payment.date):'Sin fecha · no incluido'}</dd></div>
          </dl><div className="projection-cycle-amounts">
            <small>{c.purchaseCount} {c.purchaseCount===1?'compra registrada':'compras registradas'}</small>
            {c.amounts.length?c.amounts.map(a=><strong key={a.currency}>{a.minor===null?'Fuera de rango':formatMoney({minor:a.minor,currency:a.currency})}</strong>):<strong>{clp(0)}</strong>}
            {c.payment&&hasClp&&<button type="button" className="button secondary projection-toggle" aria-pressed={included} aria-label={`Incluir ${name} en proyección CLP`} onClick={()=>toggle(c.product.id)}>{included?'Incluida · excluir':'Excluida · incluir'}</button>}
          </div>{c.skippedInstallments>0&&<p className="form-help projection-cycle-note">{c.skippedInstallments} compra(s) en cuotas sin calendario confirmado, excluidas de la estimación.</p>}</>:<div className="projection-cycle-amounts"><p className="form-help projection-cycle-note">Próximo cierre por confirmar. No incluido en el flujo mensual.</p>{c.amounts.map(a=><strong key={a.currency}>{a.minor===null?"Fuera de rango":formatMoney({minor:a.minor,currency:a.currency})}</strong>)}</div>}
        </article>;
      })}</div>}
      {cycles.length>0&&<p className="form-help">Excluye una tarjeta si sus pagos previstos ya están registrados como compromisos. Se excluirán todos sus ciclos. Las monedas distintas de CLP se muestran por separado.</p>}
    </section>
    <div className="upcoming-groups">{types.map(g=><section className="panel upcoming-group" key={g.type}><SectionTitle title={g.title}/>{due.filter(i=>i.commitment.type===g.type).length?due.filter(i=>i.commitment.type===g.type).map(i=><div className="due-row" key={i.id}><span className="due-date"><b>{i.date.slice(-2)}</b><small>{dateLabel(i.date).split(' ').at(-1)}</small></span><div><strong>{i.commitment.name}</strong><small>{i.commitment.direction==='payable'?'Por pagar':'Por cobrar'}</small></div><strong className={i.commitment.direction==='receivable'?'income-text':''}>{clp(i.pending)}</strong></div>):<Empty title="Sin vencimientos este mes"/>}</section>)}</div>
    <div className="panel info-panel"><Landmark size={22}/><div><h3>Proyección, no saldo disponible</h3><p>Los compromisos pendientes y las compras estimadas son fuentes distintas. No se incluyen estados de cuenta reales ya registrados, compras futuras, intereses ni otros cargos desconocidos. No se concilian pagos de tarjeta automáticamente.</p></div></div>
  </>;
}
