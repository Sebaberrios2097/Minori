import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, CalendarDays, ArrowLeftRight } from 'lucide-react';
import { useData } from '../app/providers';
import { Empty, MonthPicker, SectionTitle } from '../components/ui';
import { ProductGlyph } from '../components/movement-ui';
import { currencyFactors, currentMonth, formatMoney, isInternalTransfer, moneyDate, monthLabel, signedMoney } from '../domain/finance';
import { monthlyCalendar } from '../domain/cashflow';
import { movementKindLabel } from '../domain/movements';
import type { Currency } from '../domain/models';

const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const currencies: Currency[] = ['CLP', 'USD', 'CLF'];
const longDate = (date: string) => new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'));
const amount = (minor: number | null, currency: Currency) => minor === null ? 'Fuera de rango' : formatMoney({ minor, currency });
const compact = (minor: number | null, currency: Currency) => minor === null ? '—' : new Intl.NumberFormat('es-CL', { notation: 'compact', maximumFractionDigits: 1 }).format(minor / currencyFactors[currency]);

export function Calendar() {
  const { data } = useData();
  const today = moneyDate();
  const [month, setMonth] = useState(currentMonth);
  const [date, setDate] = useState(today);
  const [currency, setCurrency] = useState<Currency>('CLP');
  const flow = useMemo(() => monthlyCalendar(data, month, currency), [data, month, currency]);
  const selected = flow.days.find(d => d.date === date) ?? flow.days[0];
  const products = new Map(data.products.map(p => [p.id, p]));
  const changeMonth = (value: string) => { setMonth(value); setDate(value === today.slice(0, 7) ? today : value + '-01'); };
  return <div className="calendar-page">
    <div className="page-heading"><div><h1>Calendario<span className="accent-dot">.</span></h1><p>Consulta el flujo de tus movimientos registrados en todas tus cuentas.</p></div><div className="heading-actions calendar-heading-actions"><MonthPicker month={month} onChange={changeMonth}/><button className="button secondary" type="button" onClick={() => {changeMonth(today.slice(0,7));setDate(today);}}>Hoy</button><select aria-label="Moneda del calendario" value={currency} onChange={e=>setCurrency(e.target.value as Currency)}>{currencies.map(c=><option key={c} value={c}>{c==='CLF'?'UF':c}</option>)}</select></div></div>
    <section className="panel calendar-summary" aria-label={`Resumen de ${monthLabel(month)}`}>
      <SectionTitle title="Flujo del mes" subtitle={monthLabel(month) + ' · ' + (currency==='CLF'?'UF':currency)}/>
      <div className="calendar-metrics">
        <div><span><ArrowDownLeft size={18} aria-hidden="true"/> Ingresos</span><strong className="income-text">{amount(flow.income,currency)}</strong></div>
        <div><span><ArrowUpRight size={18} aria-hidden="true"/> Gastos</span><strong className="expense-text">{amount(flow.expenses,currency)}</strong></div>
        <div><span><ArrowLeftRight size={18} aria-hidden="true"/> Flujo neto</span><strong className={(flow.net??0)<0?'expense-text':(flow.net??0)>0?'income-text':''}>{amount(flow.net,currency)}</strong></div>
      </div>
      <p className="form-help">Ingresos menos gastos, incluyendo compras a crédito en su fecha. Las transferencias propias y los pagos de tarjeta no duplican el flujo. No representa un saldo bancario histórico.</p>
    </section>
    <div className="calendar-layout">
      <section className="panel calendar-month">
        <SectionTitle title={monthLabel(month)} action={<span className="calendar-month-count"><CalendarDays size={17} aria-hidden="true"/>{flow.transactions.length} movimientos</span>}/>
        <div className="calendar-grid" aria-label={`Calendario de ${monthLabel(month)}`}>
          {weekdays.map(day=><div className="calendar-weekday" key={day}>{day}</div>)}
          {flow.cells.map((day,index)=>day===null?<div key={`empty-${index}`} className="calendar-empty-cell" aria-hidden="true"/>:<button key={day.date} type="button" className={'calendar-day'+(day.date===today?' is-today':'')+(day.date===selected.date?' is-selected':'')+(day.transactions.length?' has-activity':'')} aria-pressed={day.date===selected.date} aria-current={day.date===today?'date':undefined} aria-label={`${longDate(day.date)}. ${day.transactions.length} movimientos. Ingresos ${amount(day.income,currency)}. Gastos ${amount(day.expenses,currency)}.`} onClick={()=>setDate(day.date)}>
            <span className="calendar-day-number">{Number(day.date.slice(-2))}</span>
            {day.income!==0&&<span className="calendar-day-amount income-text"><span className="calendar-amount-full">+{amount(day.income,currency)}</span><span className="calendar-amount-compact">+{compact(day.income,currency)}</span></span>}
            {day.expenses!==0&&<span className="calendar-day-amount expense-text"><span className="calendar-amount-full">−{amount(day.expenses,currency)}</span><span className="calendar-amount-compact">−{compact(day.expenses,currency)}</span></span>}
            {day.transactions.some(isInternalTransfer)&&<span className="calendar-day-transfer" title="Transferencias o pagos de tarjeta"><ArrowLeftRight size={13} aria-hidden="true"/><span>Traslados</span></span>}
          </button>)}
        </div>
        <div className="calendar-legend"><span><i className="calendar-income-dot"/> Ingresos</span><span><i className="calendar-expense-dot"/> Gastos</span><span><ArrowLeftRight size={14} aria-hidden="true"/> Transferencias y pagos</span></div>
      </section>
      <section className="panel calendar-detail" aria-labelledby="calendar-day-title">
        <div className="section-title"><div><h2 id="calendar-day-title">{longDate(selected.date)}</h2><p>{selected.transactions.length} movimientos registrados</p></div></div>
        <div className="calendar-day-summary"><div><span>Ingresos</span><strong className="income-text">{amount(selected.income,currency)}</strong></div><div><span>Gastos</span><strong className="expense-text">{amount(selected.expenses,currency)}</strong></div><div><span>Flujo neto del día</span><strong>{amount(selected.net,currency)}</strong></div></div>
        {selected.transactions.length?<ul className="calendar-movements">{selected.transactions.map(t=>{const product=products.get(t.productId);return <li key={t.id}><ProductGlyph product={product}/><div><strong>{t.name}</strong><small>{product?.alias??product?.name??'Producto no disponible'} · {movementKindLabel[t.kind]}</small></div><strong className={isInternalTransfer(t)?'':t.amount.minor<0?'expense-text':'income-text'}>{signedMoney(t.amount)}</strong></li>;})}</ul>:<Empty title="Sin movimientos este día"/>}
        <Link to="/movimientos" className="text-link">Ir a Movimientos</Link>
      </section>
    </div>
    <section className="panel calendar-products"><SectionTitle title="Flujo por cuenta" subtitle="Ingresos y gastos del mes seleccionado, sin traslados internos."/>
      {flow.byProduct.length?<div className="calendar-product-list"><div className="calendar-product-row calendar-product-header"><span>Cuenta</span><span>Ingresos</span><span>Gastos</span><span>Flujo neto</span></div>{flow.byProduct.map(row=>{const p=products.get(row.productId);return <div className="calendar-product-row" key={row.productId}><div className="calendar-product-identity"><ProductGlyph product={p}/><div><strong>{p?.alias??p?.name??'Producto no disponible'}</strong><small>{row.transactions.length} movimientos</small></div></div><strong className="income-text"><small>Ingresos</small>{amount(row.income,currency)}</strong><strong className="expense-text"><small>Gastos</small>{amount(row.expenses,currency)}</strong><strong><small>Flujo neto</small>{amount(row.net,currency)}</strong></div>;})}</div>:<Empty title="Sin movimientos en este mes"/>}
    </section>
  </div>;
}
