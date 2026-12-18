import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Download, X } from 'lucide-react';
import { useSession } from '../app/providers';
import { Brand, ThemeButton } from '../components/ui';
import { readDraft } from '../legal/draft-parser';
import privacySource from '../legal/privacy-policy.md?raw';
import termsSource from '../legal/terms-of-use.md?raw';
import privacyUrl from '../legal/privacy-policy.md?url';
import termsUrl from '../legal/terms-of-use.md?url';

const documents = {
  privacy: { ...readDraft(privacySource), url: privacyUrl, filename: 'politica-privacidad-minori-v0.3.md' },
  terms: { ...readDraft(termsSource), url: termsUrl, filename: 'terminos-condiciones-minori-v0.3.md' },
};

function LegalBlock({ text }: { text: string }) {
  const lines = text.split('\n');
  if (lines.every(line => line.startsWith('- '))) {
    return <ul className="legal-list">{lines.map((line, index) => <li key={index}>{line.slice(2)}</li>)}</ul>;
  }
  return <p>{text}</p>;
}

export type LegalKind = keyof typeof documents;

function LegalDocumentBody({ kind, modal = false, otherDocument }: { kind: LegalKind; modal?: boolean; otherDocument?: ReactNode }) {
  const document = documents[kind];
  const sectionId = (index: number) => `${modal ? 'modal-' : ''}${kind}-seccion-${index + 1}`;
  const Heading = modal ? 'h3' : 'h2';
  const location = useLocation();

  return <>
    <p className="legal-lead">{document.lead[0]}</p>
    {document.lead.slice(1).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
    <div className="legal-document-actions">
      <a className="button secondary" href={document.url} download={document.filename}><Download size={17}/> Descargar borrador</a>
      {otherDocument}
    </div>
    <nav className="legal-index" aria-label="Contenido del documento">
      <Heading>Contenido</Heading>
      <ul>{document.sections.map(({ heading }, index) => <li key={heading}>{modal
        ? <a href={`#${sectionId(index)}`} onClick={event => {
          event.preventDefault();
          const section = event.currentTarget.closest('dialog')?.querySelector<HTMLElement>(`#${sectionId(index)}`);
          section?.scrollIntoView({ block: 'start', behavior: 'instant' });
          section?.focus({ preventScroll: true });
        }}>{heading}</a>
        : <Link to={`#${sectionId(index)}`} state={location.state}>{heading}</Link>}</li>)}</ul>
    </nav>
    {document.sections.map(({ heading, blocks }, index) => <section className="legal-section" id={sectionId(index)} key={heading} tabIndex={modal ? -1 : undefined}>
      <Heading>{heading}</Heading>
      {blocks.map((block, blockIndex) => <LegalBlock key={blockIndex} text={block}/>)}
    </section>)}
  </>;
}

export function LegalPage({ kind }: { kind: LegalKind }) {
  const { user } = useSession();
  const location = useLocation();
  const back = location.state?.from === 'landing' ? '/' : user ? '/configuracion' : '/login';
  return <main className="legal-page">
    <header className="legal-header">
      <Link to="/" className="landing-brand-link" aria-label="Minori, inicio"><Brand/></Link>
      <div><Link className="button secondary" to={back}>Volver</Link><ThemeButton/></div>
    </header>
    <article className="legal-article panel legal-draft" aria-labelledby="legal-title">
      <h1 id="legal-title">{documents[kind].title}</h1>
      <LegalDocumentBody kind={kind} otherDocument={<Link className="text-link" to={kind === 'privacy' ? '/terminos' : '/privacidad'} state={location.state}>
        {kind === 'privacy' ? 'Términos y condiciones' : 'Política de privacidad'}
      </Link>}/>
    </article>
  </main>;
}

/** Read the same versioned legal draft without leaving the registration form. */
export function LegalDocumentDialog({ kind, onClose }: { kind: LegalKind; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null;
    const previousOverflow = window.document.body.style.overflow;
    window.document.body.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();
    titleRef.current?.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
      window.document.body.style.overflow = previousOverflow;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return <dialog ref={ref} className="legal-dialog" aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="legal-dialog-header">
      <h2 ref={titleRef} id={titleId} tabIndex={-1}>{documents[kind].title}</h2>
      <button type="button" className="icon-button" aria-label="Cerrar documento" onClick={onClose}><X size={22}/></button>
    </header>
    <article className="legal-article legal-draft legal-dialog-body" aria-labelledby={titleId}>
      <LegalDocumentBody kind={kind} modal/>
    </article>
    <footer className="legal-dialog-footer"><button type="button" className="button secondary" onClick={onClose}>Volver al registro</button></footer>
  </dialog>;
}
