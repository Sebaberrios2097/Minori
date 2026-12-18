import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const blocks = [...css.matchAll(/\{([^}]+)\}/g)].map(m => Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*(#[a-f\d]{6});/gi)].map(v => [v[1], v[2]])));
const light = blocks[0], dark = { ...light, ...blocks[1] };
const luminance = hex => {
  const channels = hex.slice(1).match(/../g).map(x => parseInt(x, 16) / 255).map(x => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055)**2.4);
  return channels[0]*0.2126 + channels[1]*0.7152 + channels[2]*0.0722;
};
const ratio = (a,b) => { const [min,max] = [luminance(a),luminance(b)].sort((x,y)=>x-y); return (max+0.05)/(min+0.05); };
for (const [name, theme] of [['claro', light], ['oscuro', dark]]) test(`contraste de textos principales: ${name}`, () => {
  const pairs = [['text','background'],['text','surface'],['muted','background'],['muted','surface'],['brand-text','brand-tint'],['income-text','income-tint'],['expense-text','expense-tint'],['alert-text','alert-tint'],['income-text','surface'],['expense-text','surface'],['brand-on-orange','brand-orange']];
  for (const [fg,bg] of pairs) assert.ok(ratio(theme[fg],theme[bg]) >= 4.5, `${fg}/${bg}: ${ratio(theme[fg],theme[bg]).toFixed(2)}`);
});

for (const [name, theme] of [['claro', light], ['oscuro', dark]]) test(`contraste de opciones segmentadas en paneles: ${name}`, () => {
  assert.ok(ratio(theme['segment-on-active'], theme.brand) >= 4.5);
  assert.ok(ratio(theme['segment-on-active'], theme['brand-dark']) >= 4.5);
  assert.ok(ratio(theme.text, theme.surface) >= 4.5);
  assert.ok(ratio(theme.text, theme['surface-subtle']) >= 4.5);
  assert.ok(ratio(theme['segment-border'], theme.surface) >= 3);
  assert.ok(ratio(theme['segment-border'], theme['surface-subtle']) >= 3);
  assert.ok(ratio(theme['segment-border'], theme.background) >= 3);
  assert.ok(ratio(theme['brand-text'], theme.background) >= 3);
});
