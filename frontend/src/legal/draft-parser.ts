/** Read the restricted Markdown used by versioned legal documents: one H1,
 * introductory paragraphs, H2 sections, plain paragraphs and unordered lists. */
export function readDraft(source: string) {
  const [intro, ...sections] = source.trim().replace(/\r\n/g, '\n').split(/\n## /);
  const [title, ...lead] = intro.trim().split(/\n\s*\n/);
  return {
    title: title.replace(/^# /, ''),
    lead,
    sections: sections.map(section => {
      const [heading, ...body] = section.split('\n');
      return { heading, blocks: body.join('\n').trim().split(/\n\s*\n/) };
    }),
  };
}
