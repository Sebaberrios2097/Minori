import { createContext, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { flushSync } from 'react-dom';
import type { MovementDraft } from '../domain/movements';
import type { DemoData, Session, UserProfile } from '../domain/models';
import { authenticateLocal, changeLocalAlias, clearLocalSession, readLocalSession, registerLocal, startLocalSession, type Registration } from '../data/local-accounts';
import { localRepository } from '../data/repository';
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
const SessionContext = createContext<{ user: UserProfile | null; signIn: (email: string, password: string) => Promise<boolean>; register: (input: Registration) => Promise<void>; changeAlias: (alias: string) => void; signOut: () => void } | null>(null);
export function SessionProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<SessionState | null>(readLocalSession);
  const signOut = () => { clearLocalSession(); setState(null); };
  useEffect(() => {
    if (!state) return;
    const timer = setTimeout(signOut, Math.max(0, state.session.expiresAt - Date.now()));
    const check = () => { if (!readLocalSession()) signOut(); };
    window.addEventListener('storage', check);
    window.addEventListener('focus', check);
    return () => { clearTimeout(timer); window.removeEventListener('storage', check); window.removeEventListener('focus', check); };
  }, [state]);
  const enter = (user: UserProfile) => { const session = startLocalSession(user); setState({ session, user }); };
  const signIn = async (email: string, password: string) => {
    const user = await authenticateLocal(email, password);
    if (!user) return false;
    enter(user);
    return true;
  };
  const register = async (input: Registration) => { const user = await registerLocal(input); enter(user); };
  const changeAlias = (alias: string) => {
    if (!state) throw new Error('Inicia sesión para editar el alias.');
    setState({ ...state, user: changeLocalAlias(state.user.id, alias) });
  };
  return <SessionContext.Provider value={{ user: state?.user ?? null, signIn, register, changeAlias, signOut }}>{children}</SessionContext.Provider>;
}
export const useSession = () => { const context = useContext(SessionContext); if (!context) throw new Error('SessionProvider requerido'); return context; };
const DataContext = createContext<{ data: DemoData; update: (updater: (data: DemoData) => DemoData) => void; reset: () => void; movementDraft: MovementDraft | null; setMovementDraft: (draft: MovementDraft | null) => void } | null>(null);
export function DataProvider({ userId, children }: PropsWithChildren<{ userId: string }>) {
  const [initial] = useState(() => { try { return { data: localRepository.load(userId), error: '' }; } catch { return { data: null, error: 'No se pudieron leer los datos de esta cuenta. No se han reemplazado.' }; } });
  const [data, setData] = useState(initial.data);
  const [storageError, setStorageError] = useState('');
  const { signOut } = useSession();
  const [movementDraft, setMovementDraft] = useState<MovementDraft | null>(null);
  if (!data) return <main className="legal-page"><section className="panel settings-panel"><h1>Error de almacenamiento local</h1><p role="alert">{initial.error}</p><button className="button secondary" onClick={signOut}>Cerrar sesión</button></section></main>;
  const update = (updater: (data: DemoData) => DemoData) => {
    setStorageError('');
    try {
      // Avoid recreating data after account deletion and overwriting a newer snapshot
      // observed in another tab. This is not transactional cross-tab synchronization.
      if (readLocalSession()?.user.id !== userId) { signOut(); throw new Error('Tu sesión terminó.'); }
      const latest = localRepository.load(userId);
      if (JSON.stringify(latest) !== JSON.stringify(data)) {
        setData(latest);
        throw new Error('Los registros cambiaron en otra pestaña. Revisa los datos e inténtalo nuevamente.');
      }
      const next = localRepository.save(userId, updater(data), data);
      setData(next);
    } catch (error) {
      const message = error instanceof DOMException ? 'No se pudo guardar en el navegador. Revisa el espacio y los permisos de almacenamiento.' : error instanceof Error ? error.message : 'No se pudo guardar el cambio.';
      setStorageError(message);
      throw new Error(message);
    }
  };
  return <DataContext.Provider value={{ data, update, movementDraft, setMovementDraft, reset: () => { if (readLocalSession()?.user.id !== userId) { signOut(); throw new Error('Tu sesión terminó.'); } setData(localRepository.reset(userId)); setMovementDraft(null); setStorageError(''); } }}>
    {storageError && <div className="local-storage-notice form-error" role="alert">{storageError} <button className="button secondary" onClick={() => setStorageError('')}>Cerrar aviso</button></div>}
    {children}
  </DataContext.Provider>;
}
export const useData = () => { const context = useContext(DataContext); if (!context) throw new Error('DataProvider requerido'); return context; };
