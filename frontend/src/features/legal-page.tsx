import { Link, useLocation } from 'react-router-dom';
import { Download } from 'lucide-react';
import { useSession } from '../app/providers';
import { Brand, ThemeButton } from '../components/ui';
import { readDraft } from '../legal/draft-parser';
import privacySource from '../legal/privacy-policy.md?raw';
import termsSource from '../legal/terms-of-use.md?raw';
import privacyUrl from '../legal/privacy-policy.md?url';
import termsUrl from '../legal/terms-of-use.md?url';

const documents = {
  privacy: { ...readDraft(privacySource), url: privacyUrl, filename: 'politica-privacidad-minori-v0.2.md' },
  terms: { ...readDraft(termsSource), url: termsUrl, filename: 'terminos-condiciones-minori-v0.2.md' },
};

function LegalBlock({ text }: { text: string }) {
  const lines = text.split('\n');
  if (lines.every(line => line.startsWith('- '))) {
    return <ul className="legal-list">{lines.map((line, index) => <li key={index}>{line.slice(2)}</li>)}</ul>;
  }
  return <p>{text}</p>;
}

export function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  const { user } = useSession();
  const location = useLocation();
  const back = location.state?.from === 'landing' ? '/' : user ? '/configuracion' : '/login';
  const document = documents[kind];
  const sectionId = (index: number) => `${kind}-seccion-${index + 1}`;

  return <main className="legal-page">
    <header className="legal-header">
      <Link to="/" className="landing-brand-link" aria-label="Minori, inicio"><Brand/></Link>
      <div><Link className="button secondary" to={back}>Volver</Link><ThemeButton/></div>
    </header>
    <article className="legal-article panel legal-draft" aria-labelledby="legal-title">
      <h1 id="legal-title">{document.title}</h1>
      <p className="legal-lead">{document.lead[0]}</p>
      {document.lead.slice(1).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
      <div className="legal-document-actions">
        <a className="button secondary" href={document.url} download={document.filename}><Download size={17}/> Descargar borrador</a>
        <Link className="text-link" to={kind === 'privacy' ? '/terminos' : '/privacidad'} state={location.state}>
          {kind === 'privacy' ? 'Términos y condiciones' : 'Política de privacidad'}
        </Link>
      </div>
      <nav className="legal-index" aria-label="Contenido del documento">
        <h2>Contenido</h2>
        <ul>{document.sections.map(({ heading }, index) => <li key={heading}><Link to={`#${sectionId(index)}`} state={location.state}>{heading}</Link></li>)}</ul>
      </nav>
      {document.sections.map(({ heading, blocks }, index) => <section className="legal-section" id={sectionId(index)} key={heading}>
        <h2>{heading}</h2>
        {blocks.map((block, blockIndex) => <LegalBlock key={blockIndex} text={block}/>)}
      </section>)}
    </article>
  </main>;
}
