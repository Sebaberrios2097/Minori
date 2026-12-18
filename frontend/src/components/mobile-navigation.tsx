import { useLayoutEffect, useRef, type CSSProperties, type RefObject } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ArrowLeftRight, CalendarRange, ChartNoAxesCombined, LayoutDashboard, WalletCards } from 'lucide-react';
import { getMobileNavIndex, MOBILE_NAV_PATHS } from '../app/mobile-navigation';
import { getPaintBlobPath, getPaintFrame, PAINT_DURATION_MS, restingPaint, type PaintCircle, type PaintFrame } from '../app/mobile-navigation-motion';

const destinations = {
  '/resumen': { title: 'Resumen', icon: LayoutDashboard },
  '/cuentas': { title: 'Cuentas', icon: WalletCards },
  '/movimientos': { title: 'Movimientos', icon: ArrowLeftRight },
  '/proximamente': { title: 'Próximamente', icon: ChartNoAxesCombined },
  '/compromisos': { title: 'Compromisos', icon: CalendarRange },
};

function usePaintHighlight(activeIndex: number, track: RefObject<HTMLDivElement | null>, paint: RefObject<HTMLSpanElement | null>) {
  const current = useRef<PaintFrame | null>(null);
  useLayoutEffect(() => {
    const row = track.current, overlay = paint.current;
    if (!row || !overlay || !CSS.supports('clip-path', 'path("M 0 0 L 1 1 Z")')) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let animation = 0;

    const measure = (): PaintCircle | null => {
      if (activeIndex < 0) return null;
      const icon = row.querySelectorAll<HTMLElement>('.mobile-nav-icon')[activeIndex];
      const rect = icon?.getBoundingClientRect(), bounds = overlay.getBoundingClientRect();
      if (!rect?.width || !bounds.width) return null;
      return { x: rect.left + rect.width / 2 - bounds.left, y: rect.top + rect.height / 2 - bounds.top, radius: rect.width / 2 + (activeIndex === 2 ? 5 : 1) };
    };
    const render = (frame: PaintFrame) => {
      current.current = frame;
      overlay.style.clipPath = `path("${getPaintBlobPath(frame)}")`;
      overlay.style.visibility = 'visible';
      row.dataset.paintReady = 'true';
    };
    const hide = () => {
      current.current = null;
      overlay.style.visibility = 'hidden';
      row.dataset.paintReady = 'true';
    };
    const snap = () => {
      cancelAnimationFrame(animation);
      const target = measure();
      if (target) render(restingPaint(target)); else hide();
    };

    const target = measure();
    const start = current.current;
    if (!target || !start || reduced.matches) snap();
    else {
      const startedAt = performance.now();
      const animate = (now: number) => {
        const progress = Math.min(1, (now - startedAt) / PAINT_DURATION_MS);
        render(getPaintFrame(start, target, progress));
        if (progress < 1) animation = requestAnimationFrame(animate);
      };
      animation = requestAnimationFrame(animate);
    }

    window.addEventListener('resize', snap);
    reduced.addEventListener('change', snap);
    return () => {
      cancelAnimationFrame(animation);
      window.removeEventListener('resize', snap);
      reduced.removeEventListener('change', snap);
    };
  }, [activeIndex, track, paint]);
}

export function MobileNavigation() {
  const { pathname } = useLocation();
  const activeIndex = getMobileNavIndex(pathname);
  const trackRef = useRef<HTMLDivElement>(null);
  const paintRef = useRef<HTMLSpanElement>(null);
  usePaintHighlight(activeIndex, trackRef, paintRef);
  const style = { '--mobile-nav-index': Math.max(activeIndex, 0) } as CSSProperties;
  return <nav className="bottom-nav" aria-label="Navegación móvil">
    <div ref={trackRef} className="mobile-nav-track" data-active={activeIndex} style={style}>
      <span className="mobile-nav-highlight" aria-hidden="true"/>
      <span ref={paintRef} className="mobile-nav-paint" aria-hidden="true"/>
      {MOBILE_NAV_PATHS.map((to, index) => {
        const { title, icon: Icon } = destinations[to];
        const central = to === '/movimientos';
        return <NavLink key={to} to={to} end={to === '/resumen'}
          className={`mobile-nav-link${central ? ' mobile-nav-link--center' : ''}${activeIndex === index ? ' active' : ''}`}
          aria-label={title}
          title={title}
        >
          <span className="mobile-nav-icon"><Icon size={central ? 32 : 22} strokeWidth={1.85} aria-hidden="true"/></span>
        </NavLink>;
      })}
    </div>
  </nav>;
}
