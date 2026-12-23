import { useEffect, useRef, useState } from 'react';
import { Link2 } from 'lucide-react';
import { ApiError, okanameApi, type OkanameConnectorState } from '../data/account-api';

type ConnectorSdk = {
  create: (options: {
    token: string;
    publicKey: string;
    theme: 'system';
    onSuccess: () => void;
    onExit: (event: { reason?: string; error?: string }) => void;
  }) => { open: () => void };
};

let loadingSdk: Promise<ConnectorSdk> | undefined;

function loadConnector(): Promise<ConnectorSdk> {
  const connectorWindow = window as Window & { Okaname?: ConnectorSdk };
  if (connectorWindow.Okaname) return Promise.resolve(connectorWindow.Okaname);
  loadingSdk ??= new Promise<ConnectorSdk>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://connect.okaname.ai/v1/okaname.js';
    script.async = true;
    const failed = () => {
      script.remove();
      reject(new Error('No se pudo cargar el conector de Okaname.'));
    };
    script.onerror = failed;
    script.onload = () => connectorWindow.Okaname ? resolve(connectorWindow.Okaname) : failed();
    document.head.appendChild(script);
  }).catch(error => {
    loadingSdk = undefined;
    throw error;
  });
  return loadingSdk;
}

export function OkanameConnector({ owner, linking, disabled, setLinking, onLinked }: {
  owner: string;
  linking: boolean;
  disabled: boolean;
  setLinking: (linking: boolean) => void;
  onLinked: () => Promise<void>;
}) {
  const [state, setState] = useState<OkanameConnectorState>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const mounted = useRef(false);

  useEffect(() => {
    let active = true;
    mounted.current = true;
    okanameApi.connector(owner).then(result => { if (active) setState(result); }).catch(failure => {
      if (active && !(failure instanceof ApiError && [401, 404].includes(failure.status))) {
        setError('No se pudo consultar el conector de Okaname.');
      }
    });
    return () => { active = false; mounted.current = false; };
  }, [owner]);

  async function complete(intentId: string) {
    if (!mounted.current) return;
    setLinking(true);
    setError('');
    setMessage('');
    try {
      let result = await okanameApi.completeLink(owner, intentId);
      for (let retry = 0; result.pending && retry < 12; retry++) {
        if (!mounted.current) return;
        setMessage('Esperando la sincronización inicial de Okaname…');
        await new Promise(resolve => window.setTimeout(resolve, 5000));
        if (!mounted.current) return;
        result = await okanameApi.completeLink(owner, intentId);
      }
      if (!mounted.current) return;
      void okanameApi.connector(owner).then(next => { if (mounted.current) setState(next); }).catch(() => undefined);
      if (result.pending) {
        setMessage('Okaname aún está preparando el vínculo. Puedes comprobarlo de nuevo en unos momentos.');
      } else {
        setMessage('Banco vinculado.');
        setLinking(false);
        await onLinked();
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudo completar el vínculo.');
      if (failure instanceof ApiError && [404, 410].includes(failure.status)) {
        void okanameApi.connector(owner).then(setState).catch(() => undefined);
      }
    } finally { setLinking(false); }
  }

  async function connect() {
    setLinking(true);
    setError('');
    setMessage('');
    try {
      const sdk = await loadConnector();
      if (!mounted.current) return;
      const intent = await okanameApi.startLink(owner);
      if (!mounted.current) return;
      sdk.create({
        token: intent.connectorToken,
        publicKey: intent.publicKey,
        theme: 'system',
        onSuccess: () => { void complete(intent.intentId); },
        onExit: event => {
          if (!mounted.current) return;
          setLinking(false);
          if (event.reason !== 'user_closed' && event.reason !== 'user_stopped') {
            setError(event.error === 'originNotAllowed'
              ? 'El dominio de Minori aún no está autorizado para abrir el conector de Okaname en live.'
              : 'Okaname cerró el intento. Puedes iniciar otra conexión.');
          }
          void okanameApi.connector(owner).then(setState).catch(() => undefined);
        },
      }).open();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudo abrir el conector de Okaname.');
      setLinking(false);
    }
  }

  if (!state?.available) return error ? <p className="form-error" role="alert">{error}</p> : null;
  const links = state.ready ? state.links : [];
  const pending = links.filter(link => !link.institutionCode);
  return <>
    <button type="button" className="button secondary" disabled={!state.ready || linking || disabled} onClick={() => void connect()}>
      <Link2 size={17} aria-hidden="true"/> {linking ? 'Vinculando…' : 'Vincular banco con Okaname'}
    </button>
    {!state.ready && <p className="form-help">Falta habilitar el almacenamiento del conector en Minori.</p>}
    {pending.map(link => <button key={link.intentId} type="button" className="button secondary" disabled={linking || disabled} onClick={() => void complete(link.intentId)}>
      Completar vínculo del {new Date(link.createdAt).toLocaleString('es-CL')}
    </button>)}
    {message && <p className="form-help" role="status">{message}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </>;
}
