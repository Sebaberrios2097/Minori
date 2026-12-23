import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useData, useSession } from '../app/providers';
import { SideDrawer } from '../components/ui';
import { ApiError, okanameApi, type OkanameDecision, type OkanameReconciliation } from '../data/account-api';
import { OkanameConnector } from './okaname-connector';

type Review = { snapshotAt: string; revision: number; result: OkanameReconciliation };

function Choices({ decisions, values, onChange, newLabel }: { decisions: OkanameDecision[]; values: Record<string,string>;
  onChange: (id: string, value: string) => void; newLabel: string }) {
  return decisions.map(decision => <label key={decision.id}>{decision.label}
    <select value={values[decision.id] ?? ''} onChange={event => onChange(decision.id,event.target.value)}>
      <option value="">Selecciona una opción</option>
      {decision.options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
      <option value="new">{newLabel}</option>
    </select>
  </label>);
}

export function OkanameImport() {
  const { user } = useSession();
  return user ? <OkanameControls key={user.id} owner={user.id}/> : null;
}

function OkanameControls({ owner }: { owner: string }) {
  const { refreshFinance } = useData();
  const [review, setReview] = useState<Review>();
  const [products, setProducts] = useState<Record<string,string>>({});
  const [movements, setMovements] = useState<Record<string,string>>({});
  const [busy, setBusy] = useState(false);
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<OkanameReconciliation>();

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await action(); }
    catch (failure) {
      if (failure instanceof ApiError && failure.status === 409) { setReview(undefined); await refreshFinance().catch(() => undefined); }
      setError(failure instanceof ApiError && failure.status === 404 ? 'Okaname no está configurado para esta cuenta de Minori.'
        : failure instanceof Error ? failure.message : 'No se pudo traer la información de Okaname.');
    } finally { setBusy(false); }
  }

  async function reconcile(snapshotAt: string, expected: number, p: Record<string,string>, m: Record<string,string>) {
    const next = await okanameApi.reconcile(owner, expected, snapshotAt, p, m);
    if (next.applied) {
      setResult(next);
      setReview(undefined);
      await refreshFinance();
    } else setReview({ snapshotAt, revision: expected, result: next });
  }

  async function bring() {
    if (busy || review) return;
    setResult(undefined); setProducts({}); setMovements({}); setReview(undefined);
    await run(async () => {
      const source = await okanameApi.refresh(owner);
      if (!source.available || !source.snapshot) throw new Error('Okaname aún no tiene una lectura disponible.');
      const revision = await refreshFinance();
      await reconcile(source.snapshot.updatedAt, revision, {}, {});
    });
  }
  const incomplete = review?.result.products.some(p => !products[p.id]) || review?.result.movements.some(m => !movements[m.id]);
  return <>
    <OkanameConnector owner={owner} linking={linking} disabled={busy || !!review} setLinking={setLinking} onLinked={bring}/>
    <button className="button secondary" type="button" onClick={() => void bring()} disabled={busy || linking || !!review}><RefreshCw size={17}/>{busy ? 'Trayendo datos…' : 'Traer datos de Okaname'}</button>
    {error && !review && <p className="form-error" role="alert">{error}</p>}
    {result && <div role="status" className="form-stack">
      <p>Okaname actualizado en Minori. {result.newProducts} productos nuevos, {result.linkedProducts} vinculados, {result.newMovements} movimientos nuevos y {result.linkedMovements} conciliados. {result.statements} cierres recibidos.</p>
      {!result.hasBillingAccess && <p>Para incorporar estados de cuenta detallados, habilita el vínculo del conector de Okaname.</p>}
      {result.artworkUnavailable && <p>Algunos datos del vínculo, como imágenes o estados de cuenta, quedaron pendientes.</p>}
      {result.cardsWithoutArtwork > 0 && <p>Minori no obtuvo el diseño para {result.cardsWithoutArtwork} {result.cardsWithoutArtwork === 1 ? 'tarjeta' : 'tarjetas'} en esta lectura.
        {!result.artworkLinkConfigured && ' El arte individual se obtiene con un vínculo del conector de Okaname.'}
        {!result.artworkOriginsConfigured && ' Falta autorizar el origen de las imágenes en Minori.'}
      </p>}
      {result.omittedMovements > 0 && <p>{result.omittedMovements} movimientos quedaron fuera por tipo de producto, moneda o monto.</p>}
    </div>}
    {review && <SideDrawer title="Conciliar datos de Okaname" onClose={() => { if (!busy) setReview(undefined); }}>
      {() => <div className="form-stack detail-block">
        {review.result.products.length > 0 && <><p>Elige dónde registrar cada producto de Okaname.</p>
          <Choices decisions={review.result.products} values={products} onChange={(id,value)=>setProducts(old=>({...old,[id]:value}))} newLabel="Crear producto en Minori"/></>}
        {review.result.movements.length > 0 && <><p>Estos movimientos coinciden por producto, fecha y monto. Selecciona el registro que corresponda o agrega el movimiento si es distinto.</p>
          <Choices decisions={review.result.movements} values={movements} onChange={(id,value)=>setMovements(old=>({...old,[id]:value}))} newLabel="Registrar como movimiento distinto"/></>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button primary" type="button" disabled={busy||incomplete} onClick={()=>void run(()=>reconcile(review.snapshotAt,review.revision,products,movements))}>Confirmar conciliación</button>
      </div>}
    </SideDrawer>}
  </>;
}
