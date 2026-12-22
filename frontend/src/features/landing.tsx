import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarClock, CalendarRange, ChartNoAxesCombined, CreditCard, Download, HandCoins, Landmark, LayoutDashboard, Pause, Play, ShieldCheck, Smartphone, Tags, Wallet, ArrowLeftRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useSession } from '../app/providers';
import { Brand, ThemeButton } from '../components/ui';
import { clp } from '../domain/finance';
import { latestAndroidRelease } from '../domain/android-release';
import { observeLandingReveals } from './landing-motion';

// Deliberately independent from the active profile and the account data.
const exampleExpenses = [
  { label: 'Hogar', amount: 210000, color: 'var(--brand-text)' },
  { label: 'Alimentación', amount: 126000, color: 'var(--brand-orange)' },
  { label: 'Transporte', amount: 84000, color: 'var(--brand-magenta)' },
];
const exampleTotal = exampleExpenses.reduce((total, item) => total + item.amount, 0);

function AndroidDownload() {
  const [url, setUrl] = useState<string>();
  const [status, setStatus] = useState('Consultando disponibilidad…');
  useEffect(() => {
    let active = true;
    latestAndroidRelease(import.meta.env.VITE_ANDROID_RELEASE_REPOSITORY)
      .then(release => {
        if (!active) return;
        setUrl(release?.apkUrl);
        setStatus(release ? '' : 'APK próximamente');
      })
      .catch(() => { if (active) setStatus('Descarga temporalmente no disponible'); });
    return () => { active = false; };
  }, []);
  return <div className="landing-android-download">
    {url ? <a className="button secondary" href={url}><Download size={19} aria-hidden="true"/> Descargar para Android (APK)</a>
      : <button className="button secondary" type="button" disabled><Download size={19} aria-hidden="true"/> Descargar para Android (APK)</button>}
    {status && <small role="status">{status}</small>}
  </div>;
}

function ExpensePreview() {
  return <div className="landing-expense-list">
    {exampleExpenses.map(item => <div className="landing-expense-row" key={item.label}>
      <div><span><i style={{ background: item.color }} aria-hidden="true"/>{item.label}</span><strong>{clp(item.amount)}</strong></div>
      <div className="landing-expense-track"><span style={{ width: `${item.amount / exampleTotal * 100}%`, background: item.color }}/></div>
    </div>)}
  </div>;
}

function DashboardPreview() {
  const previewRef = useRef<HTMLElement>(null);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const preview = previewRef.current;
    if (!preview || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(entries => {
      setInView(entries.some(entry => entry.isIntersecting));
    });
    observer.observe(preview);
    return () => observer.disconnect();
  }, []);

  return <figure ref={previewRef} className="landing-preview" data-landing-reveal="" data-backdrop-paused={paused || !inView}>
    <div className="landing-preview-backdrop" aria-hidden="true"><div className="landing-preview-blob"><div/></div></div>
    <div className="landing-preview-window">
      <div className="landing-preview-top">
        <div><LayoutDashboard size={17} aria-hidden="true"/><strong>Resumen</strong></div>
        <span>Diciembre</span>
      </div>
      <div className="landing-preview-body">
        <div className="landing-preview-balance">
          <span><Wallet size={18} aria-hidden="true"/> Disponible en CLP</span>
          <strong>{clp(785000)}</strong>
          <small>Saldo actual de cuentas y efectivo</small>
          <div className="hero-decoration" aria-hidden="true"><i/><i/><i/></div>
        </div>
        <div className="landing-preview-metrics">
          <div className="panel landing-preview-metric">
            <span><ArrowDownLeft size={16} className="income-text" aria-hidden="true"/> Ingresos del mes</span>
            <strong className="income-text">{clp(1150000)}</strong>
          </div>
          <div className="panel landing-preview-metric">
            <span><ArrowUpRight size={16} className="expense-text" aria-hidden="true"/> Gastos del mes</span>
            <strong className="expense-text">{clp(exampleTotal)}</strong>
          </div>
        </div>
        <div className="panel landing-preview-expenses">
          <h3>¿En qué gastaste?</h3>
          <ExpensePreview/>
        </div>
        <div className="panel landing-preview-commitments">
          <h3>Compromisos del mes</h3>
          <small>Vencimientos registrados</small>
          <div><span className="metric-icon brand"><CalendarClock size={18} aria-hidden="true"/></span><span>Por pagar<strong>{clp(125000)}</strong></span></div>
          <div><span className="metric-icon income"><HandCoins size={18} aria-hidden="true"/></span><span>Por cobrar<strong>{clp(60000)}</strong></span></div>
        </div>
      </div>
    </div>
    <figcaption><span>Vista ilustrativa del resumen</span><button type="button" className="landing-motion-button" onClick={() => setPaused(value => !value)} aria-label={paused ? 'Reanudar animación del fondo' : 'Pausar animación del fondo'} title={paused ? 'Reanudar animación del fondo' : 'Pausar animación del fondo'}>{paused ? <Play size={15} aria-hidden="true"/> : <Pause size={15} aria-hidden="true"/>}</button></figcaption>
  </figure>;
}

function FeatureCards() {
  return <div className="landing-bento">
    <article className="panel landing-feature landing-feature-wide" data-landing-reveal="">
      <span className="landing-feature-icon"><Wallet size={23} aria-hidden="true"/></span>
      <h3>Todas tus cuentas, en un lugar.</h3>
      <p>Organiza cuentas de depósito, tarjetas, líneas de crédito y efectivo. Consulta su actividad y distingue tu dinero disponible de tus cupos de crédito.</p>
      <div className="landing-account-preview">
        <div className="landing-account-tile landing-account-bank"><Landmark size={21} aria-hidden="true"/><span>Cuenta de depósito</span><small>Saldo disponible</small><strong>{clp(725000)}</strong></div>
        <div className="landing-account-tile landing-account-credit"><CreditCard size={21} aria-hidden="true"/><span>Tarjeta de crédito</span><small>Cupo disponible</small><strong>{clp(240000)}</strong></div>
      </div>
    </article>
    <article className="panel landing-feature landing-feature-wide" data-landing-reveal="">
      <span className="landing-feature-icon"><ArrowLeftRight size={23} aria-hidden="true"/></span>
      <h3>Cada movimiento cuenta.</h3>
      <p>Registra ingresos, gastos y transferencias entre tus cuentas. Revisa el historial, edita movimientos manuales, clasifícalos y agrega notas.</p>
      <div className="landing-transaction-preview">
        <div><span className="transaction-icon income"><ArrowDownLeft size={18} aria-hidden="true"/></span><span><strong>Ingreso mensual</strong><small>Ingresos / Sueldo</small></span><strong className="income-text">+{clp(1150000)}</strong></div>
        <div><span className="transaction-icon expense"><ArrowUpRight size={18} aria-hidden="true"/></span><span><strong>Supermercado</strong><small>Alimentación / Compras</small></span><strong className="expense-text">−{clp(46000)}</strong></div>
        <div><span className="transaction-icon neutral"><ArrowLeftRight size={18} aria-hidden="true"/></span><span><strong>Entre mis cuentas</strong><small>Transferencia propia</small></span><strong>{clp(20000)}</strong></div>
      </div>
    </article>
    <article className="panel landing-feature" data-landing-reveal="">
      <span className="landing-feature-icon"><Tags size={23} aria-hidden="true"/></span>
      <h3>Entiende tus gastos.</h3>
      <p>Personaliza categorías y subcategorías y consulta el desglose mensual de tus gastos.</p>
      <div className="landing-category-preview">
        <div className="landing-donut" aria-hidden="true"><span>{clp(exampleTotal)}</span></div>
        <div>{exampleExpenses.map(item => <div key={item.label}><i style={{ background: item.color }} aria-hidden="true"/><span>{item.label}</span><strong>{Math.round(item.amount / exampleTotal * 100)}%</strong></div>)}</div>
      </div>
    </article>
    <article className="panel landing-feature" data-landing-reveal="">
      <span className="landing-feature-icon"><CalendarRange size={23} aria-hidden="true"/></span>
      <h3>Compromisos bajo control.</h3>
      <p>Organiza lo que debes pagar y cobrar, con fechas, cuotas, recurrencias o sin fecha límite.</p>
      <div className="landing-due-preview">
        <div><span className="landing-date"><b>20</b><small>DIC</small></span><span><strong>Servicios</strong><small>Por pagar</small></span><strong>{clp(85000)}</strong></div>
        <div><span className="landing-date"><b>28</b><small>DIC</small></span><span><strong>Reembolso</strong><small>Por cobrar</small></span><strong className="income-text">{clp(60000)}</strong></div>
      </div>
    </article>
    <article className="panel landing-feature" data-landing-reveal="">
      <span className="landing-feature-icon"><ChartNoAxesCombined size={23} aria-hidden="true"/></span>
      <h3>Mira lo que viene.</h3>
      <p>Consulta una proyección de los próximos 6 o 12 meses según los compromisos que hayas registrado.</p>
      <div className="landing-projection-preview">
        <div><span>Por pagar</span><span>Por cobrar</span></div>
        <div className="landing-projection-months">{[{ month: 'Ene', pay: 180000, get: 90000 }, { month: 'Feb', pay: 120000, get: 60000 }, { month: 'Mar', pay: 150000, get: 30000 }].map(item =>
          <div key={item.month}><div className="landing-projection-bars" aria-label={`${item.month}: por pagar ${clp(item.pay)}, por cobrar ${clp(item.get)}`} role="img"><i style={{ height: `${item.pay / 180000 * 100}%` }}/><i style={{ height: `${item.get / 180000 * 100}%` }}/></div><small>{item.month}</small></div>
        )}</div>
      </div>
    </article>
  </div>;
}

function LandingFooter({ destination, loggedIn }: { destination: string; loggedIn: boolean }) {
  return <footer className="landing-footer" id="sobre-minori" aria-labelledby="landing-about-title">
    <div className="landing-container landing-footer-grid">
      <div className="landing-footer-story" data-landing-reveal="">
        <Link className="landing-brand-link" to="/" aria-label="Minori, inicio"><Brand/></Link>
        <h2 id="landing-about-title">Minori</h2>
        <p>Minori toma su nombre de la palabra japonesa <em>minori</em> (<span lang="ja">実り</span>), que representa la cosecha, el fruto de aquello que se ha cultivado con tiempo y dedicación.</p>
        <p>Una semilla no da frutos de un día para otro. Requiere cuidado, paciencia y constancia. Lo mismo ocurre con nuestras finanzas. Cada gasto, cada ahorro y cada compromiso que cumplimos forman parte de lo que estamos construyendo para el futuro.</p>
      </div>
      <div className="landing-footer-links" data-landing-reveal="">
        <nav aria-label="Explorar Minori"><h3>Explorar</h3><a href="#funcionalidades">Funcionalidades</a><a href="#comenzar">Comenzar</a><Link to={destination}>{loggedIn ? 'Ir a mi resumen' : 'Crear cuenta'}</Link></nav>
        {/* <nav aria-label="Información legal"><h3>Información</h3><Link to="/terminos" state={{ from: 'landing' }}>Términos de uso</Link><Link to="/privacidad" state={{ from: 'landing' }}>Aviso de privacidad</Link></nav> */}
        <span className="landing-footer-kanji" lang="ja" aria-hidden="true">実り</span>
      </div>
    </div>
    <div className="landing-container landing-footer-bottom"><span>© {new Date().getFullYear()} Minori · Finanzas personales</span></div>
  </footer>;
}

export function Landing() {
  const { user } = useSession();
  const landingRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (landingRef.current) return observeLandingReveals(landingRef.current);
  }, []);
  const destination = user ? '/resumen' : '/registro';
  const action = user ? 'Ir a mi resumen' : 'Crear cuenta';
  return <div className="landing" ref={landingRef}>
    <a className="skip-link" href="#landing-content">Saltar al contenido</a>
    <header className="landing-header">
      <div className="landing-container landing-nav">
        <Link to="/" className="landing-brand-link" aria-label="Minori, inicio"><Brand small/><span className="landing-nav-kanji" lang="ja">実り</span></Link>
        <nav className="landing-nav-links" aria-label="Navegación del sitio"><a href="#funcionalidades">Funcionalidades</a><a href="#comenzar">Comenzar</a><a href="#sobre-minori">Sobre Minori</a></nav>
        <div className="landing-nav-actions"><ThemeButton/><Link className="button primary" to={user ? '/resumen' : '/login'}>{user ? 'Mi resumen' : 'Iniciar sesión'}<ArrowRight size={16} aria-hidden="true"/></Link></div>
      </div>
    </header>
    <main id="landing-content" tabIndex={-1}>
      <section className="landing-container landing-hero" aria-labelledby="landing-title">
        <div className="landing-hero-copy" data-landing-reveal="">
          <p className="landing-kicker"><span lang="ja">実り</span><span>Finanzas personales</span></p>
          <h1 id="landing-title">El futuro que quieres se <em>cultiva hoy<span className="accent-dot">.</span></em></h1>
          <p>Conoce cuánto tienes, en qué gastas y qué compromisos vienen por delante. Minori te ayuda a organizar tus finanzas personales, una decisión a la vez.</p>
          <div className="landing-hero-actions"><Link className="button primary" to={destination}>{action}<ArrowRight size={19} aria-hidden="true"/></Link><a className="landing-discover" href="#funcionalidades">Conoce Minori <ArrowDown size={17} aria-hidden="true"/></a></div>
          <AndroidDownload/>
          <span className="landing-hero-note"><ShieldCheck size={17} aria-hidden="true"/> Registra tus finanzas sin conectar tu banco.</span>
        </div>
        <DashboardPreview/>
      </section>
      <section className="landing-container landing-features" id="funcionalidades" aria-labelledby="landing-features-title">
        <div className="landing-section-heading" data-landing-reveal=""><h2 id="landing-features-title">Más claridad en cada etapa<span className="accent-dot">.</span></h2><p>Organiza tus cuentas, movimientos y compromisos en un solo lugar.</p></div>
        <FeatureCards/>
      </section>
      <section className="landing-container landing-start" id="comenzar" aria-labelledby="landing-start-title">
        <div className="landing-start-panel" data-landing-reveal="">
          <div><h2 id="landing-start-title">Empieza por conocer tus finanzas.</h2><p>Crea tu cuenta y comienza desde cero. Tus registros se guardan en Minori.</p><Link className="button landing-start-button" to={destination}>{action}<ArrowRight size={18} aria-hidden="true"/></Link></div>
          <div className="landing-start-details">
            <div><Smartphone size={23} aria-hidden="true"/><span><strong>En tu computador o teléfono</strong><small>Interfaz adaptable, con modo claro y oscuro.</small></span></div>
            <div><ShieldCheck size={23} aria-hidden="true"/><span><strong>Control de tus datos</strong><small>Exporta, restablece o elimina los datos de tu cuenta desde Configuración. No ingreses claves de tu banco ni datos completos de tarjetas.</small></span></div>
            <div><CalendarClock size={23} aria-hidden="true"/><span><strong>Tu cuenta en cualquier dispositivo</strong><small>Accede a tus registros al iniciar sesión.</small></span></div>
          </div>
        </div>
      </section>
    </main>
    <LandingFooter destination={destination} loggedIn={!!user}/>
  </div>;
}
