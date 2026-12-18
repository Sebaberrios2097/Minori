import { useId, useState, type FormEvent, type PropsWithChildren } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Download, Eye, EyeOff, LockKeyhole, Moon, ShieldCheck, Sun, UserRound } from 'lucide-react';
import { useData, useSession, useTheme } from '../app/providers';
import { deleteLocalAccount, localAccountInfo, setLocalAnalytics } from '../data/local-accounts';
import { Brand, SideDrawer, ThemeButton } from '../components/ui';
import { LegalDocumentDialog, type LegalKind } from './legal-page';

function errorMessage(error: unknown) {
  if (error instanceof DOMException) return 'No se pudo completar la operación local. Comprueba que el navegador permite almacenar datos y tiene espacio disponible.';
  return error instanceof Error ? error.message : 'No se pudo completar la operación.';
}
function AuthLayout({ title, description, children }: PropsWithChildren<{ title: string; description: string }>) {
  return <main className="login-layout">
    <section className="login-art">
      <Link className="login-home-link" to="/" aria-label="Volver al inicio"><Brand/></Link>
      <div className="login-art-content"><span className="login-kicker">Tus finanzas, en orden.</span><h1>Empieza hoy.<br/>A tu ritmo<span>.</span></h1><p>Organiza tus cuentas, movimientos y compromisos desde cero.</p></div>
      <span className="login-art-footer">Minori · Finanzas personales</span>
    </section>
    <section className="login-side">
      <div className="login-top"><Link className="login-home-link" to="/" aria-label="Volver al inicio"><Brand small/></Link><ThemeButton/></div>
      <div className="login-card">
        <h2>{title}<span className="accent-dot">.</span></h2><p>{description}</p>
        <div className="demo-box"><ShieldCheck size={20}/><div><strong>Prueba de almacenamiento local</strong><p>Utiliza un correo inventado, una clave exclusiva para esta prueba y datos financieros ficticios. No hay servidor de cuentas ni recuperación remota.</p></div></div>
        {children}
        <div className="legal-links"><Link to="/terminos">Términos de uso</Link><span>·</span><Link to="/privacidad">Privacidad</Link></div>
      </div>
      <p className="login-footer"><LockKeyhole size={14}/> Los datos de prueba quedan en este navegador.</p>
    </section>
  </main>;
}
function PasswordField({ label, value, onChange, autoComplete, registration = false }: { label: string; value: string; onChange: (value: string) => void; autoComplete: string; registration?: boolean }) {
  const [show, setShow] = useState(false);
  return <label>{label}<div className="password-input">
    <input autoComplete={autoComplete} type={show ? 'text' : 'password'} required minLength={registration ? 12 : undefined} maxLength={128} value={value} onChange={e => onChange(e.target.value)}/>
    <button type="button" className="icon-button" onClick={() => setShow(v => !v)} aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}>{show ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
  </div></label>;
}
export function Login() {
  const { user, signIn } = useSession(); const navigate = useNavigate();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  if (user) return <Navigate to="/resumen" replace/>;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return; setBusy(true); setError('');
    try {
      if (!await signIn(email, password)) { setError('Correo o contraseña incorrectos, o la cuenta no existe en este navegador.'); return; }
      navigate('/resumen', { replace: true });
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return <AuthLayout title="Bienvenido a Minori" description="Ingresa a tu cuenta de prueba.">
    <form className="form-stack" onSubmit={submit}>
      <label>Correo electrónico<input autoComplete="username" type="email" maxLength={254} required value={email} onChange={e => setEmail(e.target.value)} placeholder="usuario@example.com"/></label>
      <PasswordField label="Contraseña" value={password} onChange={setPassword} autoComplete="current-password"/>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button primary login-submit" disabled={busy}>{busy ? 'Ingresando…' : 'Iniciar sesión'} <ArrowRight size={18}/></button>
    </form>
    <p className="auth-switch">¿No tienes una cuenta? <Link className="text-link" to="/registro">Crear cuenta</Link></p>
  </AuthLayout>;
}
function LegalConsent({ kind, checked, onChange, onOpen }: { kind: LegalKind; checked: boolean; onChange: (value: boolean) => void; onOpen: () => void }) {
  const id = useId();
  const terms = kind === 'terms';
  return <div className="checkbox-label legal-consent">
    <input id={id} type="checkbox" required checked={checked} aria-labelledby={id + '-text'} onChange={event => onChange(event.target.checked)}/>
    <span id={id + '-text'}>
      <label htmlFor={id}>He leído el </label>
      <button type="button" className="text-link legal-consent-link" aria-haspopup="dialog" onClick={onOpen}>{terms ? 'borrador de términos y condiciones' : 'borrador de privacidad'}</button>
      <label htmlFor={id}>{terms ? ' y acepto participar en esta prueba.' : ' y autorizo almacenar los datos ficticios de esta prueba en mi navegador.'}</label>
    </span>
  </div>;
}
export function Register() {
  const { user, register } = useSession(); const navigate = useNavigate();
  const [adult, setAdult] = useState(false); const [testOnly, setTestOnly] = useState(false);
  const [alias, setAlias] = useState(''); const [email, setEmail] = useState('');
  const [password, setPassword] = useState(''); const [confirmation, setConfirmation] = useState('');
  const [terms, setTerms] = useState(false); const [privacy, setPrivacy] = useState(false);
  const [legalDocument, setLegalDocument] = useState<LegalKind | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  if (user) return <Navigate to="/resumen" replace/>;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return; setBusy(true); setError('');
    try {
      await register({ email, alias, password, confirmation, adult, terms, privacy, testOnly });
      navigate('/resumen', { replace: true });
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return <AuthLayout title="Crea tu cuenta" description="Empieza con tus finanzas en blanco. No necesitas indicar tu nombre real.">
    <form className="form-stack" onSubmit={submit}>
      <label className="checkbox-label"><input type="checkbox" required checked={adult} disabled={busy} onChange={e => setAdult(e.target.checked)}/> Declaro que tengo 18 años o más.</label>
      <label className="checkbox-label"><input type="checkbox" required checked={testOnly} disabled={busy} onChange={e => setTestOnly(e.target.checked)}/> Entiendo que es una prueba local y utilizaré datos inventados. Si borro los datos del sitio, perderé la cuenta y sus registros.</label>
      {adult && testOnly && <>
        <label>Alias<input required maxLength={40} autoComplete="off" value={alias} onChange={e => setAlias(e.target.value)} placeholder="Cómo quieres que te llamemos"/></label>
        <label>Correo electrónico<input autoComplete="username" type="email" maxLength={254} required value={email} onChange={e => setEmail(e.target.value)} placeholder="usuario@example.com"/></label>
        <PasswordField label="Contraseña de prueba" value={password} onChange={setPassword} autoComplete="new-password" registration/>
        <span className="form-help">Mínimo 12 caracteres. No utilices una contraseña que uses en otros servicios.</span>
        <PasswordField label="Confirmar contraseña" value={confirmation} onChange={setConfirmation} autoComplete="new-password" registration/>
        <LegalConsent kind="terms" checked={terms} onChange={setTerms} onOpen={() => setLegalDocument('terms')}/>
        <LegalConsent kind="privacy" checked={privacy} onChange={setPrivacy} onOpen={() => setLegalDocument('privacy')}/>
      </>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button primary login-submit" disabled={busy || !adult || !testOnly}>{busy ? 'Creando cuenta…' : 'Crear cuenta'} <ArrowRight size={18}/></button>
    </form>
    <p className="auth-switch">¿Ya tienes una cuenta? <Link className="text-link" to="/login">Iniciar sesión</Link></p>
    {legalDocument && <LegalDocumentDialog key={legalDocument} kind={legalDocument} onClose={() => setLegalDocument(null)}/> }
  </AuthLayout>;
}

export function Settings() {
  const { user, changeAlias, signOut } = useSession(); const { theme, toggle } = useTheme(); const { data, reset } = useData(); const navigate = useNavigate();
  const [info, setInfo] = useState(() => localAccountInfo(user!.id));
  const [alias, setAlias] = useState(user!.name);
  const [confirm, setConfirm] = useState<'reset' | 'delete' | null>(null); const [notice, setNotice] = useState(''); const [error, setError] = useState('');
  const action = (fn: () => void) => { setError(''); setNotice(''); try { fn(); } catch (err) { setError(errorMessage(err)); } };
  const choose = () => action(() => setInfo(setLocalAnalytics(user!.id, !info.analytics.active)));
  const exportData = () => action(() => {
    const file = new Blob([JSON.stringify({ ...localAccountInfo(user!.id), testOnly: true, data }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(file); const a = document.createElement('a'); a.href = url; a.download = 'minori-datos-locales.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 3000); setNotice('Se preparó la descarga de tus datos de prueba, sin hash ni contraseña.');
  });
  const date = (value: string) => new Date(value).toLocaleString('es-CL');
  return <><div className="page-heading"><div><h1>Configuración<span className="accent-dot">.</span></h1><p>Personaliza tu experiencia y administra los datos de esta prueba.</p></div></div>
    <div className="settings-grid">
      <section className="panel settings-panel"><div className="settings-title"><UserRound size={23}/><h2>Perfil</h2></div><div className="profile-info"><span className="avatar large">{user?.initials}</span><div><strong>{user?.name}</strong><p>{user?.email}</p></div></div><span className="badge">Cuenta local · Correo no verificado</span>
        <form className="form-stack" onSubmit={e => { e.preventDefault(); action(() => { changeAlias(alias); setNotice('Alias actualizado.'); }); }}><label>Alias<input required maxLength={40} value={alias} onChange={e => setAlias(e.target.value)}/></label><button className="button secondary">Guardar alias</button></form>
      </section>
      <section className="panel settings-panel"><div className="settings-title">{theme === 'dark' ? <Moon size={23}/> : <Sun size={23}/>}<h2>Apariencia</h2></div><div className="setting-row"><div><strong>Modo oscuro</strong><p>Adapta colores y contraste de la interfaz.</p></div><button className={`toggle ${theme === 'dark' ? 'on' : ''}`} role="switch" aria-checked={theme === 'dark'} aria-label="Modo oscuro" onClick={event => toggle(event.currentTarget)}><span/></button></div></section>
      <section className="panel settings-panel privacy-settings"><div className="settings-title"><ShieldCheck size={23}/><h2>Privacidad y datos</h2></div><p>La cuenta y los registros se conservan en este navegador. No se envían a un servidor de Minori ni se pueden recuperar en otros dispositivos. No almacenes información verdadera.</p>
        <div className="settings-links"><Link to="/privacidad">Borrador de privacidad <ArrowRight size={17}/></Link><Link to="/terminos">Borrador de términos <ArrowRight size={17}/></Link></div>
        <div className="setting-row"><div><strong>Declaración de mayoría de edad</strong><p>Autodeclaración, no verificación · {date(info.evidence.adult.recordedAt)}</p><p>Borradores de términos y privacidad v{info.evidence.terms.version} aceptados para la prueba · {date(info.evidence.terms.recordedAt)}</p></div></div>
        <div className="setting-row"><div><strong>Consentimiento opcional de prueba</strong><p>Simula permitir estadísticas de uso. No se recoge ni se envía información de analítica.</p>{info.analytics.recordedAt && <small>{info.analytics.active ? 'Otorgado' : 'Revocado'} · versión {info.analytics.version} · {date(info.analytics.recordedAt)}</small>}</div><button className={`toggle ${info.analytics.active ? 'on' : ''}`} role="switch" aria-label="Consentimiento opcional de prueba" aria-checked={info.analytics.active} onClick={choose}><span/></button></div>
        <div className="setting-row"><div><strong>Exportar datos locales</strong><p>Descarga un archivo JSON de este perfil de prueba.</p></div><button className="button secondary" onClick={exportData}><Download size={17}/> Exportar</button></div>
        <div className="setting-row"><div><strong>Vaciar registros financieros</strong><p>Conserva la cuenta y restablece solo el efectivo base de $0.</p></div><button className="button danger-outline" onClick={() => setConfirm('reset')}>Restablecer</button></div>
        <div className="setting-row"><div><strong>Eliminar cuenta local</strong><p>Elimina esta cuenta y sus registros de prueba de este navegador.</p></div><button className="button danger-outline" onClick={() => setConfirm('delete')}>Eliminar</button></div>
        {notice && <p className="success-message" role="status"><CheckCircle2 size={17}/>{notice}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </section>
    </div>
    {confirm && <SideDrawer title={confirm==='reset' ? 'Vaciar registros financieros' : 'Eliminar cuenta local'} onClose={() => setConfirm(null)}><div className="detail-block"><p>{confirm==='reset' ? 'Se eliminarán todos los registros financieros de esta cuenta. Tu alias y correo permanecerán.' : 'Se eliminarán la cuenta, preferencias y registros financieros de este perfil local. No afectará a las otras cuentas ni podrás recuperar lo eliminado.'}</p><div className="drawer-actions"><button className="button secondary" onClick={() => setConfirm(null)}>Cancelar</button><button className="button danger" onClick={() => action(() => {
      if (confirm === 'reset') { reset(); setConfirm(null); setNotice('Registros financieros vaciados.'); }
      else { deleteLocalAccount(user!.id); signOut(); navigate('/login', {replace:true}); }
    })}>{confirm==='reset' ? 'Restablecer' : 'Eliminar cuenta'}</button></div>{error && <p className="form-error" role="alert">{error}</p>}</div></SideDrawer>}
  </>;
}
