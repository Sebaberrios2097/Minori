import { createContext, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { flushSync } from 'react-dom';
import type { MovementDraft } from '../domain/movements';
import type { DemoData, Session, UserProfile } from '../domain/models';
import { DEMO_PASSWORD, DEMO_USERS } from '../data/fixtures';
import { demoRepository } from '../data/repository';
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
const sessionKey = 'minori:demo:session:v1';
function readSession(): Session | null { try { const raw = sessionStorage.getItem(sessionKey); if (raw) { const s = JSON.parse(raw) as Session; if (s.expiresAt > Date.now() && DEMO_USERS.some(u => u.id === s.userId)) return s; } } catch { /* unavailable */ } return null; }
const SessionContext = createContext<{ user: UserProfile | null; signIn: (email: string, password: string) => boolean; signOut: () => void } | null>(null);
export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(readSession);
  const user = DEMO_USERS.find(u => u.id === session?.userId) ?? null;
  const signOut = () => { setSession(null); try { sessionStorage.removeItem(sessionKey); } catch { /* unavailable */ } };
  useEffect(() => { if (!session) return; const timer = setTimeout(signOut, Math.max(0, session.expiresAt - Date.now())); return () => clearTimeout(timer); }, [session]);
  const signIn = (email: string, password: string) => {
    const resolved = DEMO_USERS.find(u => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!resolved || password !== DEMO_PASSWORD) return false;
    const s = { userId: resolved.id, expiresAt: Date.now() + 8 * 60 * 60 * 1000 };
    try { sessionStorage.setItem(sessionKey, JSON.stringify(s)); } catch { /* session in memory */ }
    setSession(s); return true;
  };
  return <SessionContext.Provider value={{ user, signIn, signOut }}>{children}</SessionContext.Provider>;
}
export const useSession = () => { const context = useContext(SessionContext); if (!context) throw new Error('SessionProvider requerido'); return context; };
const DataContext = createContext<{ data: DemoData; update: (updater: (data: DemoData) => DemoData) => void; reset: () => void; movementDraft: MovementDraft | null; setMovementDraft: (draft: MovementDraft | null) => void } | null>(null);
export function DataProvider({ userId, children }: PropsWithChildren<{ userId: string }>) {
  const [data, setData] = useState(() => demoRepository.load(userId));
  const [movementDraft, setMovementDraft] = useState<MovementDraft | null>(null);
  const update = (updater: (data: DemoData) => DemoData) => { const next = demoRepository.save(userId, updater(data), data); setData(next); };
  return <DataContext.Provider value={{ data, update, movementDraft, setMovementDraft, reset: () => { setMovementDraft(null); setData(demoRepository.reset(userId)); } }}>{children}</DataContext.Provider>;
}
export const useData = () => { const context = useContext(DataContext); if (!context) throw new Error('DataProvider requerido'); return context; };
