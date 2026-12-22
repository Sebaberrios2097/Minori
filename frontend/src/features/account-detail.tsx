import { Fragment, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowLeft, ArrowLeftRight, ArrowUpRight, CreditCard, Landmark, Pencil, Plus, Search, Star, Wallet } from 'lucide-react';
import { useData } from '../app/providers';
import { Empty, MonthPicker, SectionTitle, TransactionList } from '../components/ui';
import { categorySpending, dateLabel, currentMonth, formatMoney, isSupportedProduct, productActivity, productLabel, productPath } from '../domain/finance';
import type { Currency, FinancialProduct } from '../domain/models';
import { defaultMovementProduct, isMovementProduct } from '../domain/movements';
import { MovementForm } from './forms';
import { AccountForm } from './account-form';
import { ExpenseBreakdown } from '../components/expense-breakdown';
import { hasCardSchedule, upcomingCardClose } from '../domain/card-schedule';
import { expectedCardPayment } from '../domain/card-projections';
import { CardStatusBadges } from '../components/card-status';
import { OkanameCardArtwork } from '../components/okaname-card-artwork';
import { availableCredit, creditExcess } from '../domain/products';

export function AccountDetail() {
  const { productId } = useParams();
  const { data } = useData();
  const product = data.products.find(p => p.id === productId && p.active && isSupportedProduct(p));
  if (!product) return <div className="panel detail-missing"><Empty title="Producto no disponible" text="Selecciona una de tus cuentas activas."/><Link className="button secondary" to="/cuentas">Volver a cuentas</Link></div>;
  return <ProductDetail key={product.id} product={product}/>;
}

function ProductDetail({ product }: { product: FinancialProduct }) {
  const { data, update } = useData();
  const [month, setMonth] = useState(currentMonth);
  const currencies = [...new Set([...(product.availableBalance ? [product.availableBalance.currency] : []), ...product.creditBalances.map(b => b.currency), ...data.transactions.filter(t => t.productId === product.id).map(t => t.amount.currency)])];
  const [currency, setCurrency] = useState<Currency>(currencies.includes('CLP') ? 'CLP' : currencies[0] ?? 'CLP');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [addingLine,setAddingLine]=useState(false);
  const nextClose=upcomingCardClose(product);
  const nextPayment=expectedCardPayment(product);
  const linkedDeposit=data.products.find(p=>p.active&&p.id===product.linkedDepositAccountId);
  const linkedLines=data.products.filter(p=>p.active&&p.type==='credit-line'&&p.linkedDepositAccountId===product.id);
  const activity = productActivity(data.transactions, product.id, month, currency);
  const money = (minor: number) => formatMoney({ minor, currency });
  const max = Math.max(1, ...activity.daily.flatMap(d => [d.incoming, d.outgoing]));
  const categories = categorySpending(data.categories, activity.records, month, currency).filter(c => c.amount > 0);
  const debit = data.instruments.filter(i => i.productId === product.id);
  const Icon = product.type === 'cash' ? Wallet : product.type==='credit-line' ? ArrowLeftRight : product.type==='credit-card' ? CreditCard : Landmark;
  const records = activity.records.filter(t => `${t.name} ${t.description}`.toLowerCase().includes(search.toLowerCase())).sort((a,b) => b.date.localeCompare(a.date));
  return <>
    <Link to="/cuentas" className="text-link back-link"><ArrowLeft size={16}/> Todas las cuentas</Link>
    <div className="page-heading product-detail-heading"><div><h1>{product.alias ?? product.name}<span className="accent-dot">.</span></h1><p>{product.institutionName ?? productLabel[product.type]} {product.last4 && `· •••• ${product.last4}`}</p></div><div className="heading-actions"><MonthPicker month={month} onChange={setMonth}/>{product.source==='manual'&&<button type="button" className="button secondary" onClick={()=>setEditing(true)}><Pencil size={17}/> Editar</button>}<button className="button primary" onClick={() => setAdding(true)}><Plus size={18}/> Movimiento</button></div></div>
    <div className="account-detail-grid">
      <section className="panel account-current"><div className="account-identity"><OkanameCardArtwork product={product} fallback={<span className="account-identity-icon"><Icon size={26}/></span>}/><div><h2>{productLabel[product.type]}</h2><small>{product.systemManaged ? 'Producto permanente' : product.source === 'okaname' ? 'Cuenta vinculada' : 'Registro manual'}</small></div>{isMovementProduct(product,'expense') && <button type="button" className={`product-card-action product-star account-detail-star${defaultMovementProduct(data,'expense')===product.id?' is-default':''}`} title="Predeterminado para gastos" aria-label="Producto predeterminado para gastos" aria-pressed={defaultMovementProduct(data,'expense')===product.id} onClick={async ()=>{try{await update({kind:'default-product',productId:product.id});}catch{/* El proveedor muestra el aviso. */}}}><Star size={16} fill={defaultMovementProduct(data,'expense')===product.id?'currentColor':'none'}/></button>}</div>
      {product.type==='credit-card'&&<div className="card-status-detail"><h3>Estado de la tarjeta</h3><CardStatusBadges product={product} transactions={data.transactions} detailed/><p className="form-help">Estado de pago estimado a partir del último cierre informado y los abonos registrados después del cierre, por moneda. El banco confirma la mora y el bloqueo. Puedes marcar el estado manualmente desde Editar.</p></div>}
      {product.availableBalance && <div className="account-current-balance"><span>Saldo actual</span><strong>{formatMoney(product.availableBalance)}</strong></div>}
      {product.creditBalances.map(b => <div className={'currency-balance'+(creditExcess(b)>0?' is-over-limit':'')} key={b.currency}><h3>Cupo {b.currency}</h3><div className="account-current-balance"><span>Disponible</span><strong>{formatMoney({ minor:availableCredit(b.limitMinor,b.usedMinor),currency:b.currency })}</strong></div><div className="bar-track"><div className="bar-fill" style={{width:`${b.limitMinor ? Math.min(100,b.usedMinor/b.limitMinor*100) : b.usedMinor>0?100:0}%`,background:creditExcess(b)>0?'var(--alert)':'var(--brand)'}}/></div><dl><dt>Utilizado</dt><dd>{formatMoney({minor:b.usedMinor,currency:b.currency})}</dd><dt>Límite</dt><dd>{formatMoney({minor:b.limitMinor,currency:b.currency})}</dd>{creditExcess(b)>0&&<><dt className="credit-excess-label">Cupo excedido</dt><dd className="credit-excess-label">{formatMoney({minor:creditExcess(b),currency:b.currency})}</dd></>}</dl></div>)}
      {product.type==='credit-card'&&<div className="credit-billing-details"><h3>Facturación y pago</h3><dl>
        {hasCardSchedule(product)&&<><dt>Día de facturación</dt><dd>{product.billingDay} de cada mes</dd><dt>Día de pago</dt><dd>{product.paymentDay} de cada mes</dd></>}
        <dt>Próximo cierre {nextClose?.estimated?'estimado':''}</dt><dd>{nextClose?dateLabel(nextClose.date)+' '+nextClose.date.slice(0,4):'Sin configurar'}</dd>
        <dt>Pago del próximo cierre {nextPayment?.estimated?'estimado':''}</dt><dd>{nextPayment?dateLabel(nextPayment.date)+' '+nextPayment.date.slice(0,4):'Sin informar'}</dd>
        <dt>Último cierre registrado</dt><dd>{product.lastBillingDate?dateLabel(product.lastBillingDate)+' '+product.lastBillingDate.slice(0,4):'Sin informar'}</dd>
        <dt>Pago del último cierre</dt><dd>{product.paymentDueDate?dateLabel(product.paymentDueDate)+' '+product.paymentDueDate.slice(0,4):'Sin informar'}</dd>
        {(product.statementAmounts??[]).map(a=><Fragment key={a.currency}><dt>Monto facturado · {a.currency}</dt><dd>{formatMoney({minor:a.billedMinor,currency:a.currency})}</dd>{a.minimumPaymentMinor!==undefined&&<><dt>Pago mínimo · {a.currency}</dt><dd>{formatMoney({minor:a.minimumPaymentMinor,currency:a.currency})}</dd></>}</Fragment>)}
      </dl><p className="form-help">Las fechas estimadas se calculan según el calendario mensual; los montos facturados son los estados de cuenta informados, no deuda pendiente calculada.</p><Link to="/tarjetas" className="text-link">Ver estados de cuenta <ArrowUpRight size={14}/></Link></div>}
      {product.observedAt&&<p className="muted-text">Última observación: {new Date(product.observedAt).toLocaleString('es-CL')}</p>}
      {(linkedDeposit||product.type==='depositary')&&<div className="linked-products-detail"><h3>{linkedDeposit?'Cuenta de depósito vinculada':'Líneas de crédito vinculadas'}</h3>
        {linkedDeposit&&<Link className="linked-product-row" to={productPath(linkedDeposit.id)}><Landmark size={18}/><strong>{linkedDeposit.alias??linkedDeposit.name}</strong><ArrowUpRight size={16}/></Link>}
        {linkedLines.map(line=><Link className="linked-product-row" to={productPath(line.id)} key={line.id}><CreditCard size={18}/><span><strong>{line.alias??line.name}</strong>{line.creditBalances.map(b=><small key={b.currency}>Cupo disponible {formatMoney({minor:availableCredit(b.limitMinor,b.usedMinor),currency:b.currency})}</small>)}</span><ArrowUpRight size={16}/></Link>)}
        <p className="form-help">El saldo de la cuenta y los cupos informados se mantienen separados.</p>{product.type==="depositary"&&linkedLines.some(l=>l.creditBalances.some(b=>b.currency===currency))&&<p><strong>Disponible combinado: </strong>{money((product.availableBalance?.currency===currency?product.availableBalance.minor:0)+linkedLines.reduce((sum,line)=>sum+(line.creditBalances.find(b=>b.currency===currency)?.availableMinor??0),0))}</p>}{product.type==="depositary"&&product.source==="manual"&&<button className="button secondary" type="button" onClick={()=>setAddingLine(true)}><Plus size={16}/> Agregar línea de crédito</button>}
      </div>}
      {debit.map(d => <div className="instrument" key={d.id}><CreditCard size={18}/><span>{d.name}{d.last4 && ` · •••• ${d.last4}`}</span><small>Débito</small></div>)}
      {product.systemManaged && <p className="form-help">El efectivo no puede eliminarse ni desactivarse.</p>}</section>
      <section className="panel activity-panel"><SectionTitle title="Actividad diaria" subtitle="Entradas y salidas registradas, incluidas transferencias y pagos" action={currencies.length > 1 ? <select aria-label="Moneda de análisis" value={currency} onChange={e => setCurrency(e.target.value as Currency)}>{currencies.map(c => <option key={c}>{c}</option>)}</select> : <span className="badge">{currency}</span>}/>
        <div className="activity-metrics"><div><span><ArrowDownLeft size={15}/> Entradas</span><strong className="income-text">+{money(activity.incoming)}</strong></div><div><span><ArrowUpRight size={15}/> Salidas</span><strong className="expense-text">−{money(activity.outgoing)}</strong></div><div><span>Flujo neto</span><strong>{money(activity.net)}</strong></div></div>
        <div className="activity-chart" aria-label="Gráfico de entradas y salidas por día">{activity.daily.map(d => <div className="daily-column" key={d.day} title={`Día ${d.day}: entradas ${money(d.incoming)}, salidas ${money(d.outgoing)}`}><div className="daily-bars"><i className="incoming" style={{height:`${d.incoming/max*100}%`}}/><i className="outgoing" style={{height:`${d.outgoing/max*100}%`}}/></div><small>{d.day === 1 || d.day % 5 === 0 ? d.day : ''}</small></div>)}</div><div className="legend"><span><i className="legend-incoming"/> Entradas</span><span><i className="legend-outgoing"/> Salidas</span></div>
        {!activity.records.length && <p className="muted-text">No hay actividad registrada para este mes y moneda.</p>}
      </section>
    </div>
    <div className="account-analysis-grid"><section className="panel account-spending"><SectionTitle title="Gastos por clasificación" subtitle="Sin transferencias ni pagos de tarjeta"/><div className="chart-total"><strong>{money(activity.expenses)}</strong><span>{activity.records.filter(t => t.kind === 'expense').length} gastos</span></div><ExpenseBreakdown rows={categories} currency={currency} limit={8}/></section>
      <section className="panel records-panel"><SectionTitle title="Movimientos de la cuenta" subtitle={`${activity.records.length} registros en ${currency}`}/><label className="search-field"><Search size={17}/><input aria-label="Buscar movimientos de esta cuenta" placeholder="Buscar en esta cuenta" value={search} onChange={e => setSearch(e.target.value)}/></label><TransactionList compact transactions={records} categories={data.categories} products={data.products}/></section></div>
    {adding && <MovementForm initialProductId={product.id} onClose={() => setAdding(false)}/>}
    {editing&&<AccountForm product={product} onClose={()=>setEditing(false)}/> }
    {addingLine&&<AccountForm product={product} initialAddLine onClose={()=>setAddingLine(false)}/>}
  </>;
}
