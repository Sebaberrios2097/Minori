import { createContext, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { flushSync } from 'react-dom';
import type { MovementDraft } from '../domain/movements';
import type { FinancialData, Session, UserProfile } from '../domain/models';
import type { Registration /* , LegalAcceptance */ } from '../data/account-api';
import { accountApi, financeApi, ApiError, type FinanceCommand, type FinancialSnapshot } from '../data/account-api';
import { getThemeReveal } from './theme-transition';

type Theme = 'light' | 'dark';
const ThemeContext = createContext<{ theme: Theme; toggle: (origin?: HTMLElement) => void } | null>(null);

function applyDocumentTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

export function ThemeProvider({ children }: PropsWithChildren) {
  const [theme, setTheme] = useState<Theme>(() => { try { const val = localStorage.getItem('minori:theme'); if (val === 'dark' || val === 'light') return val; } catch { /* unavailable */ } return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; });
  const transitionInProgress = useRef(false);

  useEffect(() => {
    applyDocumentTheme(theme);
    try { localStorage.setItem('minori:theme', theme); } catch { /* unavailable */ }
  }, [theme]);

  const toggle = (origin?: HTMLElement) => {
    // A rapid second click must not start a competing snapshot/animation.
    if (transitionInProgress.current) return;
    const next = theme === 'light' ? 'dark' : 'light';
    const prefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (typeof document.startViewTransition !== 'function' || prefersReducedMotion) {
      applyDocumentTheme(next);
      setTheme(next);
      return;
    }

    const root = document.documentElement;
    const { x, y, radius } = getThemeReveal(origin?.getBoundingClientRect() ?? null, window.innerWidth, window.innerHeight);
    root.style.setProperty('--theme-reveal-x', `${x}px`);
    root.style.setProperty('--theme-reveal-y', `${y}px`);
    root.style.setProperty('--theme-reveal-radius', `${radius}px`);
    root.classList.add('theme-revealing');
    transitionInProgress.current = true;

    const cleanup = () => {
      root.classList.remove('theme-revealing');
      root.style.removeProperty('--theme-reveal-x');
      root.style.removeProperty('--theme-reveal-y');
      root.style.removeProperty('--theme-reveal-radius');
      transitionInProgress.current = false;
    };

    let updated = false;
    const updateTheme = () => {
      updated = true;
      // The new snapshot must contain all of the new theme, including React icons.
      flushSync(() => {
        applyDocumentTheme(next);
        setTheme(next);
      });
    };

    try {
      const transition = document.startViewTransition(updateTheme);
      // Browsers may skip a transition (for example, while the tab is hidden).
      void transition.ready.catch(() => {});
      void transition.updateCallbackDone.catch(() => {});
      void transition.finished.catch(() => {
        if (!updated) updateTheme();
      }).finally(cleanup);
    } catch {
      cleanup();
      if (!updated) {
        applyDocumentTheme(next);
        setTheme(next);
      }
    }
  };

  return <ThemeContext.Provider value={{ theme, toggle }}>{children}</ThemeContext.Provider>;
}
export const useTheme = () => { const context = useContext(ThemeContext); if (!context) throw new Error('ThemeProvider requerido'); return context; };
type SessionState = { session: Session; user: UserProfile };
const SessionContext = createContext<{ user: UserProfile | null; loading: boolean; sessionError: string; sessionValid: () => boolean; invalidateSession: () => void; signIn: (email: string, password: string /* , acceptance?: LegalAcceptance */) => Promise<boolean>; register: (input: Registration) => Promise<void>; changeAlias: (alias: string) => Promise<void>; signOut: () => Promise<void> } | null>(null);
export function SessionProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<SessionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState('');
  const invalidateSession = () => setState(null);
  const signOut = async () => {
    try { await accountApi.logout(state?.user.id); }
    catch (error) { if (!(error instanceof ApiError && (error.status === 401 || error.status === 409))) throw error; }
    setState(null);
  };
  useEffect(() => {
    let active = true;
    accountApi.session().then(value => { if (active) setState(value); })
      .catch(error => { if (active) setSessionError(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!state) return;
    let active = true;
    const timer = setTimeout(() => setState(null), Math.max(0, state.session.expiresAt - Date.now()));
    const check = () => {
      accountApi.session().then(value => {
        if (active && value?.user.id !== state.user.id) setState(null);
      }).catch(error => { if (active) setSessionError(error.message); });
    };
    window.addEventListener('focus', check);
    return () => { active = false; clearTimeout(timer); window.removeEventListener('focus', check); };
  }, [state]);
  const signIn = async (email: string, password: string /* , acceptance?: LegalAcceptance */) => {
    setSessionError('');
    const result = await accountApi.login(email, password /* , acceptance */);
    if (!result) return false;
    setState(result); return true;
  };
  const register = async (input: Registration) => { setSessionError(''); setState(await accountApi.register(input)); };
  const changeAlias = async (alias: string) => {
    if (!state) throw new Error('Inicia sesión para editar el alias.');
    const user = await accountApi.changeAlias(state.user.id, alias);
    if (user.id !== state.user.id) { setState(null); throw new Error('Tu sesión cambió.'); }
    setState({ ...state, user });
  };
  const sessionValid = () => !!state && state.session.expiresAt > Date.now();
  return <SessionContext.Provider value={{ user: state?.user ?? null, loading, sessionError, sessionValid, invalidateSession, signIn, register, changeAlias, signOut }}>{children}</SessionContext.Provider>;
}
export const useSession = () => { const context = useContext(SessionContext); if (!context) throw new Error('SessionProvider requerido'); return context; };
const DataContext = createContext<{ data: FinancialData; revision: number; update: (command: FinanceCommand, expectedRevision?: number) => Promise<FinancialData>; refreshFinance: () => Promise<number>; reset: () => Promise<void>; saving: boolean; movementDraft: MovementDraft | null; setMovementDraft: (draft: MovementDraft | null) => void } | null>(null);
export function DataProvider({ userId, children }: PropsWithChildren<{ userId: string }>) {
  const [snapshot, setSnapshot] = useState<FinancialSnapshot | null>(null);
  const current = useRef<FinancialSnapshot | null>(null);
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [reload, setReload] = useState(0);
  const { signOut, sessionValid, invalidateSession } = useSession();
  const [movementDraft, setMovementDraft] = useState<MovementDraft | null>(null);
  const accept = (next: FinancialSnapshot) => { current.current = next; setSnapshot(next); };
  useEffect(() => {
    let active = true;
    setStorageError('');
    financeApi.load(userId).then(next => { if (active) accept(next); }).catch(error => {
      if (!active) return;
      if (error instanceof ApiError && error.status === 401) invalidateSession();
      else setStorageError(error.message);
    });
    return () => { active = false; };
  }, [userId, reload]);
  const update = async (command: FinanceCommand, expectedRevision?: number) => {
    if (pending.current) throw new Error('Espera a que termine la operación anterior.');
    if (!sessionValid() || !current.current) { invalidateSession(); throw new Error('Tu sesión terminó.'); }
    if (expectedRevision !== undefined && expectedRevision !== current.current.revision) throw new Error('Tus registros cambiaron. Genera otra vista previa.');
    pending.current = true; setSaving(true); setStorageError('');
    try {
      const next = await financeApi.execute(userId, current.current.revision, command);
      accept(next); return next.data;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) invalidateSession();
      if (error instanceof ApiError && error.status === 409) {
        try { accept(await financeApi.load(userId)); }
        catch { setStorageError('No se pudieron recuperar los registros actualizados. Recarga antes de guardar.'); }
      }
      const message = error instanceof Error ? error.message : 'No se pudo guardar el cambio.';
      setStorageError(message); throw new Error(message);
    } finally { pending.current = false; setSaving(false); }
  };
  if (!snapshot) return <main className="legal-page"><section className="panel settings-panel">
    <h1>{storageError ? 'No se pudieron cargar tus registros' : 'Cargando tus finanzas'}</h1>
    <p role={storageError ? 'alert' : 'status'}>{storageError || 'Consultando la API de Minori...'}</p>
    {storageError && <button className="button primary" onClick={() => setReload(n=>n+1)}>Reintentar</button>}
    <button className="button secondary" onClick={() => void signOut().catch(error => setStorageError(error.message))}>Cerrar sesión</button>
  </section></main>;
  return <DataContext.Provider value={{ data: snapshot.data, revision: snapshot.revision, update, saving, movementDraft, setMovementDraft, refreshFinance: async () => {
    const next = await financeApi.load(userId);
    if (!current.current || next.revision >= current.current.revision) accept(next);
    return current.current?.revision ?? next.revision;
  }, reset: async () => { await update({kind:'reset'}); setMovementDraft(null); } }}>
    {saving && <div className="local-storage-notice" role="status">Guardando en el servidor...</div>}
    {storageError && <div className="local-storage-notice form-error" role="alert">{storageError} <button className="button secondary" onClick={() => setStorageError('')}>Cerrar aviso</button></div>}
    {children}
  </DataContext.Provider>;
}
export const useData = () => { const context = useContext(DataContext); if (!context) throw new Error('DataProvider requerido'); return context; };
