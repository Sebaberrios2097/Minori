import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useData, useSession } from '../app/providers';
import { ApiError, okanameApi, type OkanameImportResult } from '../data/account-api';

export function OkanameImport() {
  const { user } = useSession();
  return user ? <ImportControls key={user.id} owner={user.id}/> : null;
}

function ImportControls({ owner }: { owner: string }) {
  const { refreshFinance } = useData();
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<OkanameImportResult>();

  useEffect(() => {
    let active = true;
    okanameApi.availability(owner).then(status => { if (active) setAvailable(status.available); }).catch(failure => {
      if (active && !(failure instanceof ApiError && failure.status === 401)) {
        setError('No se pudo consultar la disponibilidad de Okaname.');
      }
    });
    return () => { active = false; };
  }, [owner]);

  async function importData() {
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      const imported = await okanameApi.importData(owner);
      setResult(imported);
      await refreshFinance();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudieron traer los datos de Okaname.');
    } finally { setBusy(false); }
  }

  return <>
    {available && <button className="button secondary" type="button" disabled={busy} onClick={() => void importData()}>
      <RefreshCw size={17} aria-hidden="true"/> {busy ? 'Trayendo datos…' : 'Traer datos de Okaname'}
    </button>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {result && <div className="form-stack" role="status">
      <p>{result.changedProducts} productos actualizados, {result.imported} movimientos nuevos y {result.matched} asociados a registros existentes.</p>
      {result.ambiguousProducts > 0 && <p>{result.ambiguousProducts} productos quedaron fuera porque no se pudieron asociar con certeza.</p>}
      {result.unmatchedProducts > 0 && <p>{result.unmatchedProducts} movimientos quedaron fuera porque no se pudo asociar su producto.</p>}
      {result.ambiguousMovements > 0 && <p>{result.ambiguousMovements} movimientos quedaron fuera por posibles duplicados.</p>}
      {result.omitted > 0 && <p>{result.omitted} movimientos quedaron fuera por tipo de producto, moneda o monto.</p>}
    </div>}
  </>;
}
