import { useEffect, /* useId, */ useState, type FormEvent, type PropsWithChildren } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Download, Eye, EyeOff, LockKeyhole, Moon, ShieldCheck, Sun, UserRound } from 'lucide-react';
import { useData, useSession, useTheme } from '../app/providers';
import { accountApi, financeApi /* , LEGAL_VERSION, ApiError */ } from '../data/account-api';
import { KaneImport } from './kane-import';

import type { AccountInfo } from '../data/account-api';
import { Brand, SideDrawer, ThemeButton } from '../components/ui';
// Uso privado: flujos legales suspendidos hasta revisar la publicación.
// import { LegalDocumentDialog, type LegalKind } from './legal-page';

function errorMessage(error: unknown) {
  if (error instanceof DOMException) return 'No se pudo completar la operación en el navegador. Intenta nuevamente.';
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
        {children}
        {/* <div className="legal-links"><Link to="/terminos">Términos de uso</Link><span>·</span><Link to="/privacidad">Privacidad</Link></div> */}
      </div>
      <p className="login-footer"><LockKeyhole size={14}/> Tus registros se guardan en tu cuenta de Minori.</p>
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
  const { user, signIn, loading, sessionError } = useSession(); const navigate = useNavigate();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  // const [renew, setRenew] = useState(false);
  // const [terms, setTerms] = useState(false); const [privacy, setPrivacy] = useState(false);
  // const [legalDocument, setLegalDocument] = useState<LegalKind | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  if (loading) return <main className="legal-page" role="status">Comprobando sesión...</main>;
  if (user) return <Navigate to="/resumen" replace/>;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return; setBusy(true); setError('');
    try {
      // if (!await signIn(email, password, renew ? { terms, privacy, legalVersion: LEGAL_VERSION } : undefined)) { setError('Correo o contraseña incorrectos.'); return; }
      if (!await signIn(email, password)) { setError('Correo o contraseña incorrectos.'); return; }
      navigate('/resumen', { replace: true });
    } catch (err) { /* if (err instanceof ApiError && err.status === 428) setRenew(true); */ setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return <AuthLayout title="Bienvenido a Minori" description="Ingresa a tu cuenta.">
    <form className="form-stack" onSubmit={submit}>
      <label>Correo electrónico<input autoComplete="username" type="email" maxLength={254} required value={email} onChange={e => setEmail(e.target.value)} placeholder="usuario@example.com"/></label>
      <PasswordField label="Contraseña" value={password} onChange={setPassword} autoComplete="current-password"/>
      {/* {renew && <><LegalConsent kind="terms" checked={terms} onChange={setTerms} onOpen={() => setLegalDocument("terms")}/><LegalConsent kind="privacy" checked={privacy} onChange={setPrivacy} onOpen={() => setLegalDocument("privacy")}/></>} */}
      {(error || sessionError) && <p className="form-error" role="alert">{error || sessionError}</p>}
      <button className="button primary login-submit" disabled={busy /* || (renew && (!terms || !privacy)) */}>{busy ? 'Ingresando…' : 'Iniciar sesión'} <ArrowRight size={18}/></button>
    </form>
    {/* {legalDocument && <LegalDocumentDialog key={legalDocument} kind={legalDocument} onClose={() => setLegalDocument(null)}/>} */}
    <p className="auth-switch">¿No tienes una cuenta? <Link className="text-link" to="/registro">Crear cuenta</Link></p>
  </AuthLayout>;
}
/* Uso privado: conservar el componente para su futura reactivación.
function LegalConsent({ kind, checked, onChange, onOpen }: { kind: LegalKind; checked: boolean; onChange: (value: boolean) => void; onOpen: () => void }) {
  const id = useId();
  const terms = kind === 'terms';
  return <div className="checkbox-label legal-consent">
    <input id={id} type="checkbox" required checked={checked} aria-labelledby={id + '-text'} onChange={event => onChange(event.target.checked)}/>
    <span id={id + '-text'}>
      <label htmlFor={id}>He leído {terms ? 'los ' : 'la '}</label>
      <button type="button" className="text-link legal-consent-link" aria-haspopup="dialog" onClick={onOpen}>{terms ? 'términos y condiciones' : 'política de privacidad'}</button>
      <label htmlFor={id}>{terms ? ' y acepto sus condiciones.' : ' y autorizo el tratamiento de mis datos de cuenta y registros financieros para prestar el servicio descrito.'}</label>
    </span>
  </div>;
}
*/
export function Register() {
  const { user, register, loading, sessionError } = useSession(); const navigate = useNavigate();
  // const [adult, setAdult] = useState(false);
  const [alias, setAlias] = useState(''); const [email, setEmail] = useState('');
  const [password, setPassword] = useState(''); const [confirmation, setConfirmation] = useState('');
  // const [terms, setTerms] = useState(false); const [privacy, setPrivacy] = useState(false);
  // const [legalDocument, setLegalDocument] = useState<LegalKind | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  if (loading) return <main className="legal-page" role="status">Comprobando sesión...</main>;
  if (user) return <Navigate to="/resumen" replace/>;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return; setBusy(true); setError('');
    try {
      // await register({ email, alias, password, confirmation, adult, terms, privacy, legalVersion: LEGAL_VERSION });
      await register({ email, alias, password, confirmation });
      navigate('/resumen', { replace: true });
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return <AuthLayout title="Crea tu cuenta" description="Empieza con tus finanzas en blanco. No necesitas indicar tu nombre real.">
    <form className="form-stack" onSubmit={submit}>
      {/* <label className="checkbox-label"><input type="checkbox" required checked={adult} disabled={busy} onChange={e => setAdult(e.target.checked)}/> Declaro que tengo 18 años o más.</label> */}
      {/* {adult && <> */}
        <label>Alias<input required maxLength={40} autoComplete="off" value={alias} onChange={e => setAlias(e.target.value)} placeholder="Cómo quieres que te llamemos"/></label>
        <label>Correo electrónico<input autoComplete="username" type="email" maxLength={254} required value={email} onChange={e => setEmail(e.target.value)} placeholder="usuario@example.com"/></label>
        <PasswordField label="Contraseña" value={password} onChange={setPassword} autoComplete="new-password" registration/>
        <span className="form-help">Mínimo 12 caracteres. Usa una contraseña exclusiva y consérvala: no hay recuperación automática por correo.</span>
        <PasswordField label="Confirmar contraseña" value={confirmation} onChange={setConfirmation} autoComplete="new-password" registration/>
        {/* <LegalConsent kind="terms" checked={terms} onChange={setTerms} onOpen={() => setLegalDocument('terms')}/> */}
        {/* <LegalConsent kind="privacy" checked={privacy} onChange={setPrivacy} onOpen={() => setLegalDocument('privacy')}/> */}
      {/* </>} */}
      {(error || sessionError) && <p className="form-error" role="alert">{error || sessionError}</p>}
      <button className="button primary login-submit" disabled={busy /* || !adult || !terms || !privacy */}>{busy ? 'Creando cuenta…' : 'Crear cuenta'} <ArrowRight size={18}/></button>
    </form>
    <p className="auth-switch">¿Ya tienes una cuenta? <Link className="text-link" to="/login">Iniciar sesión</Link></p>
    {/* {legalDocument && <LegalDocumentDialog key={legalDocument} kind={legalDocument} onClose={() => setLegalDocument(null)}/> } */}
  </AuthLayout>;
}

export function Settings() {
  const { user, changeAlias, signOut } = useSession(); const { theme, toggle } = useTheme(); const { reset } = useData(); const navigate = useNavigate();
  const [info, setInfo] = useState<AccountInfo | null>(null);
  const [alias, setAlias] = useState(user!.name);
  const [confirm, setConfirm] = useState<'reset' | 'delete' | null>(null); const [deletePassword, setDeletePassword] = useState(''); const [notice, setNotice] = useState(''); const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!user) return;
    let active = true;
    accountApi.info(user.id).then(value => { if (active) setInfo(value); })
      .catch(err => { if (active) setError(errorMessage(err)); });
    return () => { active = false; };
  }, [user?.id]);
  const action = async (fn: () => void | Promise<void>) => {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try { await fn(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  if (!info) return <section className="panel settings-panel"><h1>Configuración</h1><p role={error ? 'alert' : 'status'}>{error || 'Cargando perfil...'}</p></section>;
  const exportData = () => action(async () => {
    const [current, financial] = await Promise.all([accountApi.info(user!.id), financeApi.load(user!.id)]);
    const file = new Blob([JSON.stringify({ ...current, data: financial.data }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(file); const a = document.createElement('a'); a.href = url; a.download = 'minori-datos.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 3000); setNotice('Se preparó la descarga de tus datos, sin hash ni contraseña.');
  });
  // const date = (value: string) => new Date(value).toLocaleString('es-CL');
  return <><div className="page-heading"><div><h1>Configuración<span className="accent-dot">.</span></h1><p>Personaliza tu experiencia y administra los datos de tu cuenta.</p></div></div>
    <div className="settings-grid">
      <section className="panel settings-panel"><div className="settings-title"><UserRound size={23}/><h2>Perfil</h2></div><div className="profile-info"><span className="avatar large">{user?.initials}</span><div><strong>{user?.name}</strong><p>{user?.email}</p></div></div><span className="badge">Correo no verificado</span>
        <form className="form-stack" onSubmit={e => { e.preventDefault(); action(async () => { await changeAlias(alias); setNotice('Alias actualizado.'); }); }}><label>Alias<input required maxLength={40} value={alias} onChange={e => setAlias(e.target.value)}/></label><button className="button secondary" disabled={busy}>Guardar alias</button></form>
      </section>
      <section className="panel settings-panel"><div className="settings-title">{theme === 'dark' ? <Moon size={23}/> : <Sun size={23}/>}<h2>Apariencia</h2></div><div className="setting-row"><div><strong>Modo oscuro</strong><p>Adapta colores y contraste de la interfaz.</p></div><button className={`toggle ${theme === 'dark' ? 'on' : ''}`} role="switch" aria-checked={theme === 'dark'} aria-label="Modo oscuro" onClick={event => toggle(event.currentTarget)}><span/></button></div></section>
      <section className="panel settings-panel privacy-settings"><div className="settings-title"><ShieldCheck size={23}/>{/* <h2>Privacidad y datos</h2> */}<h2>Datos de la cuenta</h2></div><p>Tu cuenta y registros financieros se guardan en el servidor. Puedes acceder a ellos al iniciar sesión. No ingreses claves bancarias, números completos de tarjeta ni códigos de seguridad.</p>
        {/* <div className="settings-links"><Link to="/privacidad">Política de privacidad <ArrowRight size={17}/></Link><Link to="/terminos">Términos y condiciones <ArrowRight size={17}/></Link></div> */}
        {/* <div className="setting-row"><div><strong>Declaración de mayoría de edad</strong><p>Autodeclaración, no verificación · {date(info.evidence.adult.recordedAt)}</p><p>Términos y privacidad v{info.evidence.terms.version} aceptados · {date(info.evidence.terms.recordedAt)}</p></div></div> */}
        <div className="setting-row"><div><strong>Exportar datos</strong><p>Descarga un archivo JSON de tu perfil.</p></div><button className="button secondary" onClick={exportData}><Download size={17}/> Exportar</button></div>
        <KaneImport/>
        <div className="setting-row"><div><strong>Vaciar registros financieros</strong><p>Conserva la cuenta y restablece solo el efectivo base de $0.</p></div><button className="button danger-outline" onClick={() => setConfirm('reset')}>Restablecer</button></div>
        <div className="setting-row"><div><strong>Eliminar cuenta</strong><p>Elimina esta cuenta, sus sesiones y registros financieros del servidor.</p></div><button className="button danger-outline" onClick={() => { setDeletePassword(''); setConfirm('delete'); }}>Eliminar</button></div>
        {notice && <p className="success-message" role="status"><CheckCircle2 size={17}/>{notice}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </section>
    </div>
    {confirm && <SideDrawer title={confirm==='reset' ? 'Vaciar registros financieros' : 'Eliminar cuenta'} onClose={() => setConfirm(null)}>{close=><div className="detail-block"><p>{confirm==='reset' ? 'Se eliminarán todos los registros financieros de esta cuenta. Tu alias y correo permanecerán.' : 'Se eliminarán la cuenta, sesiones y registros financieros del servidor. No afectará a las otras cuentas ni eliminará archivos ya exportados.'}</p>{confirm === "delete" && <PasswordField label="Confirma tu contraseña" value={deletePassword} onChange={setDeletePassword} autoComplete="current-password"/>}<div className="drawer-actions"><button className="button secondary" onClick={()=>close()}>Cancelar</button><button className="button danger" disabled={busy || (confirm === "delete" && !deletePassword)} onClick={() => action(async () => {
      if (confirm === 'reset') { await reset(); close(()=>{setConfirm(null);setNotice('Registros financieros vaciados.');}); }
      else { await accountApi.remove(user!.id, deletePassword); await signOut(); close(()=>navigate('/login', {replace:true})); }
    })}>{confirm==='reset' ? 'Restablecer' : 'Eliminar cuenta'}</button></div>{error && <p className="form-error" role="alert">{error}</p>}</div>}</SideDrawer>}
  </>;
}
