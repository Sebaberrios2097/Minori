import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarClock, Eye, EyeOff, HandCoins, Plus, Wallet } from 'lucide-react';
import { useData, useSession } from '../app/providers';
import { categorySpending, clp, commitmentMonthItems, availableWithCreditLines, dateLabel, currentMonth, isSupportedProduct, monthLabel, summarizeMonth, latestMovements } from '../domain/finance';
import { Empty, MonthPicker, SectionTitle, TransactionList } from '../components/ui';
import { MovementForm } from './forms';
import { ExpenseBreakdown } from '../components/expense-breakdown';
import { ManagedProductCard } from './managed-product-card';
import { futureCommitmentItems, commitmentMonthEnd } from '../domain/commitments';
import { defaultMovementProduct } from '../domain/movements';
import type { Category, FinancialProduct, Transaction } from '../domain/models';

function MonthlyFlowRow({kind,amount,transactions,categories,products}:{kind:'income'|'expense';amount:number;transactions:Transaction[];categories:Category[];products:FinancialProduct[]}){
  const income=kind==='income';
  const Icon=income?ArrowDownLeft:ArrowUpRight;
  const heading=income?'Ingresos del mes':'Gastos del mes';
  const recent=latestMovements(transactions);
  return <section className="monthly-flow-row" aria-label={heading}>
    <div className="monthly-flow-summary">
      <div className="metric-top"><span className={'metric-icon '+kind}><Icon size={19}/></span><h2>{heading}</h2></div>
      <strong className={income?'income-text':'expense-text'}>{clp(amount)}</strong>
      <small>{transactions.length} {transactions.length===1?'movimiento':'movimientos'}</small>
    </div>
    <div className="monthly-flow-recent">
      <h3>{income?'Últimos ingresos':'Últimos gastos'}</h3>
      {recent.length?<TransactionList compact transactions={recent} categories={categories} products={products}/>:<p className="monthly-flow-empty">{income?'Sin ingresos confirmados':'Sin gastos confirmados'}</p>}
    </div>
  </section>;
}

export function Overview() {
  const { user } = useSession(); const { data } = useData(); const [month, setMonth] = useState(currentMonth); const [hidden, setHidden] = useState(false); const [newMovement, setNewMovement] = useState(false);
  const defaultId=defaultMovementProduct(data,'expense');
  const featured=data.products.filter(p=>p.active&&isSupportedProduct(p)).sort((a,b)=>Number(b.id===defaultId)-Number(a.id===defaultId)).slice(0,3);
  const summary = summarizeMonth(data, month), available = availableWithCreditLines(data), spending = summary.spent;
  const balanceText=(minor:number|null)=>hidden?"••••••":minor===null?"Fuera de rango":clp(minor);
  const breakdown = categorySpending(data.categories, data.transactions, month).filter(c => c.amount > 0);
  const due = data.commitments.flatMap(c => [...commitmentMonthItems(c,month),...futureCommitmentItems(c,commitmentMonthEnd(month))].filter(i => i.date!==null&&i.paidMinor<i.amountMinor).map(i => ({ ...i, date:i.date!, name: c.name, direction: c.direction }))).sort((a, b) => a.date.localeCompare(b.date));
  return <><div className="page-heading"><div><p className="eyebrow">Tu resumen financiero</p><h1>Hola, {user?.name}<span className="accent-dot">.</span></h1><p>Conoce tus gastos y compromisos de un vistazo.</p></div><div className="heading-actions"><MonthPicker month={month} onChange={setMonth}/><button className="button primary" onClick={() => setNewMovement(true)}><Plus size={19}/> Movimiento</button></div></div>
    <div className="dashboard-grid"><section className="balance-hero"><div className="hero-top"><span><Wallet size={18} strokeWidth={1.75}/> Disponible en CLP</span><button className="hero-visibility" onClick={() => setHidden(v => !v)} aria-label={hidden ? 'Mostrar saldo' : 'Ocultar saldo'}>{hidden ? <EyeOff size={20}/> : <Eye size={20}/>}</button></div><div className="hero-number">{balanceText(available.real)}</div><p>Saldo disponible de tus cuentas y efectivo{available.reserved!==0&&<small className="hero-balance-explanation"> (cuentas sobregiradas: $0 disponibles)</small>}</p>{available.hasLines&&<div className="hero-credit-breakdown"><div><span>Líneas de crédito disponibles</span><strong>{balanceText(available.creditAfterOverdraft)}</strong>{available.reserved!==0&&<small>Cupo informado: {balanceText(available.credit)}<br/>Cupo reservado por sobregiro: {balanceText(available.reserved)}</small>}</div><div><span>Saldo combinado</span><strong>{balanceText(available.total)}</strong><small>Saldo disponible de cuentas y efectivo + líneas de crédito disponibles.</small></div></div>}<div className="hero-bottom"><Link to="/cuentas">Ver mis cuentas <ArrowRight size={16}/></Link><span className="hero-currency">CLP</span></div><div className="hero-decoration" aria-hidden="true"><i/><i/><i/></div></section>
      <div className="panel monthly-flow-panel">
        <MonthlyFlowRow kind="income" amount={summary.earned} transactions={summary.income} categories={data.categories} products={data.products}/>
        <MonthlyFlowRow kind="expense" amount={summary.spent} transactions={summary.expenses} categories={data.categories} products={data.products}/>
        {summary.unclassifiedCount > 0 && <p className="monthly-flow-empty">{summary.unclassifiedCount} {summary.unclassifiedCount === 1 ? 'movimiento' : 'movimientos'} por clasificar. Los totales solo incluyen ingresos y gastos confirmados en CLP.</p>}
      </div>

      <section className="panel expense-panel"><SectionTitle title="¿En qué gastaste?" subtitle={monthLabel(month)} action={<Link className="text-link" to="/categorias">Ver detalle <ArrowRight size={15}/></Link>}/><div className="chart-total"><strong>{clp(spending)}</strong><span>Gastos registrados</span></div><ExpenseBreakdown rows={breakdown} limit={6}/></section>
      <section className="panel upcoming-panel"><SectionTitle title="Próximos vencimientos" action={<Link className="text-link" to="/compromisos">Todos <ArrowRight size={14}/></Link>}/>{due.length ? <div className="due-list">{due.slice(0, 4).map(i => <div className="due-row" key={i.id}><span className="due-date"><b>{i.date.slice(-2)}</b><small>{dateLabel(i.date).split(' ').at(-1)?.replace('.', '')}</small></span><div><strong>{i.name}</strong><small>{i.direction === 'payable' ? 'Por pagar' : 'Por cobrar'}</small></div><strong className={i.direction === 'receivable' ? 'income-text' : ''}>{clp(i.amountMinor - i.paidMinor)}</strong></div>)}</div> : <Empty title="Sin vencimientos pendientes"/>}</section>
      <section className="panel commitment-summary" aria-labelledby="commitments-month-title"><header className="section-title commitment-summary-heading"><div><h2 id="commitments-month-title">Compromisos del mes</h2><p>Solo vencimientos de compromisos registrados.</p></div></header><div><span className="metric-icon brand"><CalendarClock size={19}/></span><span className="muted-text">Por pagar este mes</span><strong>{clp(summary.payable)}</strong><Link className="text-link" to="/compromisos">Ver pendientes <ArrowRight size={14}/></Link></div><div><span className="metric-icon income"><HandCoins size={19}/></span><span className="muted-text">Por cobrar este mes</span><strong>{clp(summary.receivable)}</strong><Link className="text-link" to="/compromisos">Ver cobros <ArrowRight size={14}/></Link></div></section>
      <section className="accounts-overview"><SectionTitle title="Tus cuentas" subtitle="Saldos y cupos actuales" action={<Link className="text-link" to="/cuentas">Todas las cuentas <ArrowRight size={15}/></Link>}/><div className="account-strip">{featured.map(p => <ManagedProductCard key={p.id} product={p}/>)}</div></section>
      <section className="panel recent-panel"><SectionTitle title="Últimos movimientos" subtitle={monthLabel(month)} action={<Link className="text-link" to="/movimientos">Ver todos <ArrowRight size={15}/></Link>}/><TransactionList compact transactions={latestMovements(summary.transactions,5)} categories={data.categories} products={data.products}/></section>
    </div>{newMovement && <MovementForm onClose={() => setNewMovement(false)}/>}</>;
}
