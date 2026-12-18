import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readDraft } from '../src/legal/draft-parser.ts';

test('los borradores legales conservan títulos, párrafos y listas en CRLF', () => {
  const example = '# Documento de prueba\r\n\r\nBorrador ficticio.\r\n\r\n## 1. Encabezado\r\n\r\nUna frase.\r\n\r\n- Uno\r\n- Dos';
  const parsed = readDraft(example);
  assert.equal(parsed.title, 'Documento de prueba');
  assert.deepEqual(parsed.lead, ['Borrador ficticio.']);
  assert.deepEqual(parsed.sections, [{ heading: '1. Encabezado', blocks: ['Una frase.', '- Uno\n- Dos'] }]);
});

test('ambos documentos publicados tienen secciones ordenadas y versión 1.0', () => {
  for (const name of ['privacy-policy.md', 'terms-of-use.md']) {
    const draft = readDraft(readFileSync(new URL(`../src/legal/${name}`, import.meta.url), 'utf8'));
    assert.ok(draft.sections.length >= 12);
    assert.match(draft.lead[0], /Versión 1\.0/);
    assert.doesNotMatch(draft.lead.join(' '), /borrador|no vigente|prueba privada/i);
    draft.sections.forEach(({ heading, blocks }, index) => {
      assert.ok(heading.startsWith(`${index + 1}. `));
      assert.ok(blocks.length > 0 && blocks.every(block => block.trim().length > 0));
    });
  }
});
