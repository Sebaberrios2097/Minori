import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { AccountSession, FinancialSnapshot } from '../../frontend/src/data/account-api';
import { ApiError, createApi, type MobileApi } from './api';

const message = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la solicitud.';

export function useMinoriSession() {
  const [account, setAccount] = useState<AccountSession | null>(null);
  const [snapshot, setSnapshot] = useState<FinancialSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pendingLogout, setPendingLogout] = useState<string | null>(null);
  const lock = useRef(false);
  const apiRef = useRef<MobileApi | null>(null);
  const getApi = () => apiRef.current ??= createApi(process.env.EXPO_PUBLIC_MINORI_API_ORIGIN ?? '');
  const run = useCallback(async (work: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { await work(); }
    catch (e) { setError(message(e)); }
    finally { lock.current = false; setBusy(false); }
  }, []);
  const verify = async (api: MobileApi, expected: AccountSession) => {
    const actual = await api.session();
    if (actual.user.id !== expected.user.id || actual.session.userId !== expected.user.id || actual.session.expiresAt <= Date.now()) {
      throw new ApiError(403, 'La sesión del dispositivo cambió. Inicia sesión nuevamente.');
    }
    return actual;
  };
  const login = (email: string, password: string) => run(async () => {
    setSnapshot(null); setAccount(null);
    const api = getApi();
    const signedIn = await api.login(email.trim(), password);
    try {
      const verified = await verify(api, signedIn);
      const data = await api.load(verified.user.id);
      if (verified.session.expiresAt <= Date.now()) throw new ApiError(401, 'Tu sesión expiró.');
      setAccount(verified); setSnapshot(data);
    } catch (e) {
      // The cookie must actually work on Android; a login response alone is insufficient.
      try { await api.logout(signedIn.user.id); }
      catch { setPendingLogout(signedIn.user.id); }
      throw e;
    }
  });
  const refresh = useCallback(() => run(async () => {
    if (!account) return;
    const api = getApi();
    setSnapshot(null);
    try {
      const verified = await verify(api, account);
      const data = await api.load(verified.user.id);
      if (verified.session.expiresAt <= Date.now()) throw new ApiError(401, 'Tu sesión expiró.');
      setAccount(verified); setSnapshot(data);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) setAccount(null);
      throw e;
    }
  }), [account, run]);
  const logout = () => run(async () => {
    const owner = account?.user.id ?? pendingLogout;
    setAccount(null); setSnapshot(null);
    if (!owner) return;
    setPendingLogout(owner);
    try {
      const api = getApi();
      await api.logout(owner);
      try { await api.session(); }
      catch (e) { if (e instanceof ApiError && e.status === 401) { setPendingLogout(null); return; } throw e; }
      throw new Error('La sesión continúa activa.');
    }
    catch (e) {
      if (e instanceof ApiError && e.status === 401) { setPendingLogout(null); return; }
      throw new Error('Los datos se ocultaron, pero no se confirmó el cierre en el servidor. Reintenta con conexión.');
    }
  });
  useEffect(() => {
    if (!account) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => sub.remove();
  }, [account, refresh]);
  useEffect(() => {
    if (!account) return;
    const timer = setTimeout(() => {
      setSnapshot(null); setAccount(null); setError('Tu sesión expiró. Ingresa nuevamente.');
    }, Math.max(0, account.session.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [account]);
  return { account, snapshot, busy, error, pendingLogout, login, refresh, logout };
}
