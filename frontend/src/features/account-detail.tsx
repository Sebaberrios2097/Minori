import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowLeft, ArrowUpRight, CreditCard, Landmark, Plus, Search, Star, Wallet } from 'lucide-react';
import { useData } from '../app/providers';
import { Empty, MonthPicker, ProductCard, SectionTitle, TransactionList } from '../components/ui';
import { categorySpending, dateLabel, currentMonth, formatMoney, isSupportedProduct, productActivity, productLabel, productPath } from '../domain/finance';
import type { Currency, FinancialProduct } from '../domain/models';
import { defaultMovementProduct, isMovementProduct, setDefaultMovementProduct } from '../domain/movements';
import { MovementForm } from './forms';
import { ExpenseBreakdown } from '../components/expense-breakdown';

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
  const activity = productActivity(data.transactions, product.id, month, currency);
  const money = (minor: number) => formatMoney({ minor, currency });
  const max = Math.max(1, ...activity.daily.flatMap(d => [d.incoming, d.outgoing]));
  const categories = categorySpending(data.categories, activity.records, month, currency).filter(c => c.amount > 0);
  const debit = data.instruments.filter(i => i.productId === product.id);
  const Icon = product.type === 'cash' ? Wallet : product.type.startsWith('credit') ? CreditCard : Landmark;
  const records = activity.records.filter(t => `${t.name} ${t.description}`.toLowerCase().includes(search.toLowerCase())).sort((a,b) => b.date.localeCompare(a.date));
  return <>
    <Link to="/cuentas" className="text-link back-link"><ArrowLeft size={16}/> Todas las cuentas</Link>
    <div className="page-heading"><div><h1>{product.alias ?? product.name}<span className="accent-dot">.</span></h1><p>{product.institutionName ?? productLabel[product.type]} {product.last4 && `· •••• ${product.last4}`}</p></div><div className="heading-actions"><MonthPicker month={month} onChange={setMonth}/><button className="button primary" onClick={() => setAdding(true)}><Plus size={18}/> Movimiento</button></div></div>
    <div className="account-detail-grid">
      <section className="panel account-current"><div className="account-identity"><span className="account-identity-icon"><Icon size={26}/></span><div><h2>{productLabel[product.type]}</h2><small>{product.systemManaged ? 'Producto permanente' : product.source === 'okaname' ? 'Cuenta vinculada' : 'Registro manual'}</small></div></div>
      {product.availableBalance && <div className="account-current-balance"><span>Saldo actual</span><strong>{formatMoney(product.availableBalance)}</strong></div>}
      {product.creditBalances.map(b => <div className="currency-balance" key={b.currency}><h3>Cupo {b.currency}</h3><div className="account-current-balance"><span>Disponible</span><strong>{formatMoney({ minor:b.availableMinor,currency:b.currency })}</strong></div><div className="bar-track"><div className="bar-fill" style={{width:`${b.limitMinor ? Math.min(100,b.usedMinor/b.limitMinor*100) : 0}%`,background:'var(--brand)'}}/></div><dl><dt>Utilizado</dt><dd>{formatMoney({minor:b.usedMinor,currency:b.currency})}</dd><dt>Límite</dt><dd>{formatMoney({minor:b.limitMinor,currency:b.currency})}</dd></dl></div>)}
      {product.nextBillingDate && <p className="muted-text">Próxima facturación: {dateLabel(product.nextBillingDate)}</p>}{product.observedAt && <p className="muted-text">Última observación: {new Date(product.observedAt).toLocaleString('es-CL')}</p>}
      {debit.map(d => <div className="instrument" key={d.id}><CreditCard size={18}/><span>{d.name}{d.last4 && ` · •••• ${d.last4}`}</span><small>Débito</small></div>)}
      {isMovementProduct(product,'expense') && <button type="button" className="button secondary account-default-button" aria-pressed={defaultMovementProduct(data,'expense')===product.id} onClick={()=>{try{update(d=>setDefaultMovementProduct(d,product.id));}catch{/* El proveedor muestra el aviso. */}}}><Star size={16} fill={defaultMovementProduct(data,'expense')===product.id?'currentColor':'none'}/>{defaultMovementProduct(data,'expense')===product.id?'Producto predeterminado':'Usar como predeterminado'}</button>}{product.systemManaged && <p className="form-help">El efectivo no puede eliminarse ni desactivarse.</p>}</section>
      <section className="panel activity-panel"><SectionTitle title="Actividad diaria" subtitle="Entradas y salidas registradas, incluidas transferencias y pagos" action={currencies.length > 1 ? <select aria-label="Moneda de análisis" value={currency} onChange={e => setCurrency(e.target.value as Currency)}>{currencies.map(c => <option key={c}>{c}</option>)}</select> : <span className="badge">{currency}</span>}/>
        <div className="activity-metrics"><div><span><ArrowDownLeft size={15}/> Entradas</span><strong className="income-text">+{money(activity.incoming)}</strong></div><div><span><ArrowUpRight size={15}/> Salidas</span><strong className="expense-text">−{money(activity.outgoing)}</strong></div><div><span>Flujo neto</span><strong>{money(activity.net)}</strong></div></div>
        <div className="activity-chart" aria-label="Gráfico de entradas y salidas por día">{activity.daily.map(d => <div className="daily-column" key={d.day} title={`Día ${d.day}: entradas ${money(d.incoming)}, salidas ${money(d.outgoing)}`}><div className="daily-bars"><i className="incoming" style={{height:`${d.incoming/max*100}%`}}/><i className="outgoing" style={{height:`${d.outgoing/max*100}%`}}/></div><small>{d.day === 1 || d.day % 5 === 0 ? d.day : ''}</small></div>)}</div><div className="legend"><span><i className="legend-incoming"/> Entradas</span><span><i className="legend-outgoing"/> Salidas</span></div>
        {!activity.records.length && <p className="muted-text">No hay actividad registrada para este mes y moneda.</p>}
      </section>
    </div>
    <div className="account-analysis-grid"><section className="panel account-spending"><SectionTitle title="Gastos por clasificación" subtitle="Sin transferencias ni pagos de tarjeta"/><div className="chart-total"><strong>{money(activity.expenses)}</strong><span>{activity.records.filter(t => t.kind === 'expense').length} gastos</span></div><ExpenseBreakdown rows={categories} currency={currency} limit={8}/></section>
      <section className="panel records-panel"><SectionTitle title="Movimientos de la cuenta" subtitle={`${activity.records.length} registros en ${currency}`}/><label className="search-field"><Search size={17}/><input aria-label="Buscar movimientos de esta cuenta" placeholder="Buscar en esta cuenta" value={search} onChange={e => setSearch(e.target.value)}/></label><TransactionList compact transactions={records} categories={data.categories} products={data.products}/></section></div>
    {adding && <MovementForm initialProductId={product.id} onClose={() => setAdding(false)}/>}
  </>;
}

export function Cards() {
  const { data } = useData(); const navigate = useNavigate();
  const credit = data.products.filter(p => p.active && p.type === 'credit-card');
  const debit = data.instruments.filter(i => data.products.some(p => p.id === i.productId && p.active && p.type === 'depositary'));
  return <><div className="page-heading"><div><h1>Tarjetas<span className="accent-dot">.</span></h1><p>Consulta tus tarjetas y los productos asociados.</p></div><Link to="/cuentas" className="button secondary">Administrar productos</Link></div><section className="account-group"><SectionTitle title="Tarjetas de crédito"/><div className="products-grid">{credit.length ? credit.map(p => <ProductCard key={p.id} product={p} onClick={() => navigate(productPath(p.id))}/>) : <div className="panel"><Empty title="Sin tarjetas de crédito"/></div>}</div></section><section className="account-group"><SectionTitle title="Tarjetas de débito" subtitle="El saldo pertenece a la cuenta asociada"/><div className="products-grid">{debit.length ? debit.map(d => <Link className="panel debit-link" key={d.id} to={productPath(d.productId)}><CreditCard size={24}/><strong>{d.name} {d.last4 && `· •••• ${d.last4}`}</strong><span>{data.products.find(p => p.id === d.productId)?.institutionName}</span><small>Ver cuenta asociada →</small></Link>) : <div className="panel"><Empty title="Sin tarjetas de débito registradas"/></div>}</div></section></>;
}
