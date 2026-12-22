import { useEffect, useState } from 'react';
import { CreditCard } from 'lucide-react';
import { useSession } from '../app/providers';
import { Empty } from '../components/ui';
import { okanameApi, type OkanameProduct, type OkanameState } from '../data/account-api';
import { formatMoney, productLabel, signedMoney } from '../domain/finance';

const dateTime = new Intl.DateTimeFormat('es-CL', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Santiago' });
const dateOnly = new Intl.DateTimeFormat('es-CL', { dateStyle: 'short', timeZone: 'UTC' });
const showDate = (date: string) => dateOnly.format(new Date(`${date}T00:00:00Z`));
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'No se pudo consultar Okaname.';
const rowsPerPage = 25;

function ProductArtwork({ product }: { product: OkanameProduct }) {
  const [failed, setFailed] = useState<string[]>([]);
  const image = [product.artworkUrl, product.logoUrl].find(url => url && !failed.includes(url));
  if (!image) return product.type === 'credit-card' ? <CreditCard className="okaname-logo" aria-hidden="true"/> : null;
  return <img className={image === product.artworkUrl ? 'okaname-card-art' : 'okaname-logo'} src={image} alt=""
    loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(old => [...old, image])}/>;
}

function LinkedProduct({ product }: { product: OkanameProduct }) {
  return <article className="panel settings-panel">
    <ProductArtwork product={product}/>
    <div><h3>{product.name}{product.last4 ? ` · •••• ${product.last4}` : ''}</h3><p>{product.institution} · {productLabel[product.type]}</p></div>
    {product.balances.map(balance => <div className="form-stack" key={balance.currency}>
      <p>{product.type === 'depositary' ? balance.calculated ? 'Saldo total calculado' : 'Saldo disponible' : 'Cupo disponible'} · {balance.currency}<br/>
        <strong>{balance.availableMinor == null ? 'No informado' : formatMoney({ currency: balance.currency, minor: balance.availableMinor })}</strong></p>
      {balance.spendableMinor != null && <p>Disponible sin reservas: {formatMoney({ currency: balance.currency, minor: balance.spendableMinor })}</p>}
      {balance.limitMinor != null && <p>Cupo total: {formatMoney({ currency: balance.currency, minor: balance.limitMinor })}</p>}
    </div>)}
    {!product.balances.length && <p>Saldo o cupo sin informar.</p>}
    <p className="muted-text">Lectura del {dateTime.format(new Date(product.observedAt))}{product.connectionStatus !== 'active' ? ' · Conexión por revisar' : ''}</p>
  </article>;
}

export function OkanameAccounts() {
  const { user } = useSession();
  const owner = user?.id;
  const [state, setState] = useState<OkanameState>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(0);

  useEffect(() => {
    if (!owner) return;
    let current = true;
    okanameApi.load(owner).then(result => { if (current) setState(result); })
      .catch(err => { if (current) setError(errorMessage(err)); });
    return () => { current = false; };
  }, [owner]);

  async function refresh() {
    if (!owner || busy) return;
    setBusy(true);
    setError('');
    try { setState(await okanameApi.refresh(owner)); setFilter(''); setPage(0); }
    catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  const snapshot = state?.available ? state.snapshot : undefined;
  const products = snapshot?.products ?? [];
  const movements = snapshot?.movements.filter(m => !filter || m.productId === filter) ?? [];
  const rows = movements.slice(page * rowsPerPage, (page + 1) * rowsPerPage);
  const names = new Map(products.map(p => [p.id, p.name]));
  return <>
    <div className="page-heading"><div><h1>Okaname<span className="accent-dot">.</span></h1><p>Cuentas, tarjetas y movimientos leídos de tus conexiones.</p></div>
      {state?.available && <button className="button primary" type="button" disabled={busy} onClick={() => void refresh()}>Actualizar desde Okaname</button>}
    </div>
    {!state && !error && <p role="status">Consultando la conexión…</p>}
    {state?.available === false && <section className="panel settings-panel"><Empty title="Okaname no está habilitado para esta cuenta"/></section>}
    {state?.available && <p role="status" className="muted-text">{state.environment === 'test' ? 'Ambiente de prueba · datos ficticios' : 'Ambiente en vivo'}{snapshot ? ` · Última actualización en Minori: ${dateTime.format(new Date(snapshot.updatedAt))}` : ' · Sin lecturas guardadas'}{busy ? ' · Actualizando…' : ''}</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
    {snapshot && <>
      <section className="account-group"><h2>Cuentas y tarjetas conectadas</h2>
        {products.length ? <div className="products-grid">{products.map(p => <LinkedProduct key={p.id} product={p}/>)}</div>
          : <div className="panel settings-panel"><Empty title="Okaname aún no informa productos de esta conexión"/></div>}
        {snapshot.artworkUnavailable && <p className="muted-text">Okaname no pudo actualizar alguna imagen. Se usa la última imagen disponible o el logo de la institución.</p>}
      </section>
      <section className="panel settings-panel"><h2>Movimientos bancarios</h2>
        <p>{showDate(snapshot.from)} al {showDate(snapshot.to)} · {movements.length} movimientos</p>
        <p className="muted-text">Los cargos y abonos del banco se muestran sin clasificar.</p>
        {!!snapshot.omittedMovements && <p className="muted-text">{snapshot.omittedMovements} registros quedaron fuera por producto, moneda o monto.</p>}
        <label>Cuenta o tarjeta<select value={filter} onChange={event => { setFilter(event.target.value); setPage(0); }}>
          <option value="">Todos los productos</option>{products.map(p => <option key={p.id} value={p.id}>{p.name}{p.last4 ? ` · •••• ${p.last4}` : ''}</option>)}
        </select></label>
        <ul className="okaname-movements">{rows.map(row => <li key={row.id}><span><strong>{row.description}</strong><br/>{showDate(row.date)} · {names.get(row.productId)}{row.billingStatus === 'billed' ? ' · Facturado' : row.billingStatus === 'unbilled' ? ' · Por facturar' : ''}</span><strong>{signedMoney(row.amount)}</strong></li>)}</ul>
        {!rows.length && <Empty title="Sin movimientos para este producto"/>}
        {movements.length > rowsPerPage && <div className="heading-actions">
          <button className="button secondary" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Anterior</button>
          <span>Página {page + 1} de {Math.ceil(movements.length / rowsPerPage)}</span>
          <button className="button secondary" disabled={(page + 1) * rowsPerPage >= movements.length} onClick={() => setPage(p => p + 1)}>Siguiente</button>
        </div>}
      </section>
    </>}
  </>;
}
