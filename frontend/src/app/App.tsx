import { lazy, Suspense, useLayoutEffect, useState } from 'react';
import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeftRight, CalendarDays, CalendarRange, ChartNoAxesCombined, CreditCard, Landmark, LayoutDashboard, LogOut, Menu, Settings as SettingsIcon, Tags, Wallet, WalletCards, X } from 'lucide-react';

import { DataProvider, SessionProvider, ThemeProvider, useData, useSession } from './providers';
import { Brand, ThemeButton } from '../components/ui';
import { productAppearanceProps } from '../components/product-appearance';
import { MobileNavigation } from '../components/mobile-navigation';
import { Login, Register, Settings } from '../features/auth-privacy';
// Uso privado: las rutas legales y sus documentos no se incluyen en la aplicación.
// import { LegalPage } from '../features/legal-page';
import { Overview } from '../features/overview';
import { Landing } from '../features/landing';
import { Accounts, Commitments, Movements } from '../features/financial-pages';
import { Categories } from '../features/categories';
import { AccountDetail } from '../features/account-detail';

import { formatMoney, financialProductSections, productPath } from '../domain/finance';
import { availableCredit, creditExcess } from '../domain/products';
import type { FinancialProduct } from '../domain/models';

const Projections=lazy(()=>import('../features/projections').then(module=>({default:module.Projections})));
const Cards=lazy(()=>import('../features/credit-cards').then(module=>({default:module.Cards})));
const Calendar=lazy(()=>import('../features/calendar').then(module=>({default:module.Calendar})));
const OkanameAccounts=lazy(()=>import('../features/okaname-accounts').then(module=>({default:module.OkanameAccounts})));

const nav = [
  { title: 'Resumen', to: '/resumen', icon: LayoutDashboard },
  { title: 'Cuentas', to: '/cuentas', icon: WalletCards },
  { title: 'Movimientos', to: '/movimientos', icon: ArrowLeftRight },
  { title: 'Calendario', to: '/calendario', icon: CalendarDays },
  { title: 'Categorías', to: '/categorias', icon: Tags },
  { title: 'Proyección', to: '/proyeccion', icon: ChartNoAxesCombined },
  { title: 'Compromisos', to: '/compromisos', icon: CalendarRange },
  { title: 'Facturación de tarjetas', to: '/tarjetas', icon: CreditCard },
];
function Navigation({ close }: { close?: () => void }) {
  return <nav className="nav-list" aria-label="Navegación principal">{nav.map(({ title, to, icon: Icon }) =>
    <NavLink key={to} to={to} end className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`} onClick={close}><Icon size={19} strokeWidth={1.75}/><span>{title}</span></NavLink>
  )}</nav>;
}
function AccountShortcut({ product, close }: { product: FinancialProduct; close?: () => void }) {
  const Icon = product.type === 'cash' || product.accountKind === 'wallet' ? Wallet : product.type === 'depositary' ? Landmark : product.type === 'credit-line' ? ArrowLeftRight : product.type === 'credit-card' ? CreditCard : WalletCards;
  const isCredit = product.type === 'credit-card' || product.type === 'credit-line';
  const credit = isCredit ? product.creditBalances.find(b => b.currency === 'CLP') ?? product.creditBalances[0] : undefined;
  const balance = isCredit ? credit && { minor: availableCredit(credit.limitMinor,credit.usedMinor), currency: credit.currency } : product.availableBalance;
  const appearance=productAppearanceProps(product.appearance);
  return <NavLink to={productPath(product.id)} onClick={close} className={({ isActive }) => `account-shortcut ${isActive ? 'active' : ''}`}>
    <span className={`shortcut-icon ${product.type}${appearance.className}`} style={appearance.style} aria-hidden="true"><Icon size={23} strokeWidth={1.7}/></span>
    <span className="shortcut-text"><strong>{product.alias ?? product.name}</strong><span className={'shortcut-balance'+(isCredit&&credit&&creditExcess(credit)>0?' is-over-limit':'')}>{isCredit ? 'Cupo ' : ''}{balance ? formatMoney(balance) : 'no disponible'}</span></span>
  </NavLink>;
}
function AccountNavigation({ close }: { close?: () => void }) {
  const { data } = useData();
  const sections = financialProductSections(data.products);
  return <nav className="account-navigation" aria-label="Mis productos financieros"><h2>Mis cuentas</h2>{sections.map(g =>
    <section key={g.key} className="shortcut-group"><h3>{g.title}</h3>{g.products.map(p => <AccountShortcut key={p.id} product={p} close={close}/>)}</section>
  )}</nav>;
}
function SettingsLink({ close }: { close?: () => void }) {
  return <NavLink to="/configuracion" className={({ isActive }) => `nav-item nav-settings ${isActive ? 'active' : ''}`} onClick={close}><SettingsIcon size={19} strokeWidth={1.75}/>Configuración</NavLink>;
}
function Shell() {
  const { user, signOut } = useSession(); const { data } = useData(); const navigate = useNavigate(); const location = useLocation(); const [drawer, setDrawer] = useState(false);
  const product = data.products.find(p => productPath(p.id) === location.pathname);
  const current = product?.alias ?? product?.name ?? [...nav, { title: 'Configuración', to: '/configuracion' }].find(n => n.to === location.pathname)?.title ?? 'Minori';
  const [logoutError, setLogoutError] = useState('');
  const logout = async () => { try { await signOut(); navigate('/login', { replace: true }); } catch (error) { setLogoutError(error instanceof Error ? error.message : 'No se pudo cerrar la sesión.'); } };
  return <div className="app-shell"><a className="skip-link" href="#main-content">Saltar al contenido</a>
    <aside className="sidebar"><div className="sidebar-brand"><Link className="landing-brand-link" to="/" aria-label="Sitio de Minori"><Brand/></Link></div><div className="sidebar-scroll"><Navigation/><AccountNavigation/></div>
      <div className="sidebar-footer"><SettingsLink/><div className="sidebar-user"><span className="avatar">{user?.initials}</span><div><strong>{user?.name}</strong><small>Mi cuenta</small></div><button className="icon-button compact" title="Cerrar sesión" aria-label="Cerrar sesión" onClick={logout}><LogOut size={18}/></button></div></div>
    </aside>
    <div className={location.pathname==='/movimientos'?'workspace workspace--movements':'workspace'}><header className="topbar"><div className="topbar-title"><button className="icon-button mobile-menu" onClick={() => setDrawer(v => !v)} aria-label="Abrir menú" aria-expanded={drawer}><Menu size={23}/></button><span className="topbar-breadcrumb">Minori <i>/</i> {current}</span><span className="mobile-brand"><Link className="landing-brand-link" to="/" aria-label="Sitio de Minori"><Brand small/></Link></span></div><div className="topbar-actions"><ThemeButton/><button className="profile-button" onClick={() => navigate('/configuracion')} title="Configuración de perfil" aria-label="Configuración de perfil"><span className="avatar">{user?.initials}</span></button></div></header><main className="main-content" id="main-content">{logoutError && <p className="form-error" role="alert">{logoutError}</p>}<Outlet/></main><footer className="workspace-footer">Minori · Finanzas personales</footer></div>
    <MobileNavigation/>
    {drawer && <div className="drawer-backdrop" onClick={() => setDrawer(false)}><aside className="drawer" onClick={e => e.stopPropagation()} aria-label="Menú"><div className="drawer-top"><Brand/><button className="icon-button" aria-label="Cerrar menú" onClick={() => setDrawer(false)}><X size={22}/></button></div><Navigation close={() => setDrawer(false)}/><AccountNavigation close={() => setDrawer(false)}/><SettingsLink close={() => setDrawer(false)}/><button className="button secondary" onClick={logout}><LogOut size={18}/>Cerrar sesión</button></aside></div>}
  </div>;
}
function Authenticated() { const { user, loading } = useSession(); if (loading) return <main className="legal-page" role="status">Comprobando sesión...</main>; if (!user) return <Navigate to="/login" replace/>; return <DataProvider key={user.id} userId={user.id}><Shell/></DataProvider>; }
const publicPaths = new Set(['/', '/login', '/registro' /* , '/privacidad', '/terminos' */]);
function PublicPageScroll() {
  const { pathname, hash } = useLocation();
  useLayoutEffect(() => {
    if (hash) {
      document.getElementById(hash.slice(1))?.scrollIntoView();
    } else if (publicPaths.has(pathname) || pathname === '/resumen') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  }, [pathname, hash]);
  return null;
}
export default function App() { return <ThemeProvider><SessionProvider><BrowserRouter><PublicPageScroll/><Routes><Route path="/" element={<Landing/>}/><Route path="/login" element={<Login/>}/><Route path="/registro" element={<Register/>}/>{/* <Route path="/privacidad" element={<LegalPage kind="privacy"/>}/><Route path="/terminos" element={<LegalPage kind="terms"/>}/> */}<Route element={<Authenticated/>}><Route path="resumen" element={<Overview/>}/><Route path="cuentas" element={<Accounts/>}/><Route path="okaname" element={<Suspense fallback={<p role="status">Cargando Okaname…</p>}><OkanameAccounts/></Suspense>}/><Route path="cuentas/:productId" element={<AccountDetail/>}/><Route path="tarjetas" element={<Suspense fallback={<div className="panel detail-missing" role="status">Cargando estados de cuenta...</div>}><Cards/></Suspense>}/><Route path="movimientos" element={<Movements/>}/><Route path="calendario" element={<Suspense fallback={<div className="panel detail-missing" role="status">Cargando calendario...</div>}><Calendar/></Suspense>}/><Route path="compromisos" element={<Commitments/>}/><Route path="categorias" element={<Categories/>}/><Route path="proyeccion" element={<Suspense fallback={<div className="panel detail-missing" role="status">Cargando proyección...</div>}><Projections/></Suspense>}/><Route path="proximamente" element={<Navigate to="/proyeccion" replace/>}/><Route path="proyecciones" element={<Navigate to="/proyeccion" replace/>}/><Route path="beneficios" element={<Navigate to="/resumen" replace/>}/><Route path="configuracion" element={<Settings/>}/></Route><Route path="*" element={<Navigate to="/" replace/>}/></Routes></BrowserRouter></SessionProvider></ThemeProvider>; }
