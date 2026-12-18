import test from 'node:test';
import assert from 'node:assert/strict';
import { getThemeReveal } from '../src/app/theme-transition.ts';

function assertCoverage(reveal, width, height) {
  for (const [x, y] of [[0, 0], [width, 0], [0, height], [width, height]]) {
    assert.ok(reveal.radius >= Math.hypot(x - reveal.x, y - reveal.y));
  }
}

test('el círculo se origina en el centro del botón de escritorio y cubre toda la ventana', () => {
  const reveal = getThemeReveal({ left: 1390, top: 16, width: 36, height: 36 }, 1440, 900);
  assert.equal(reveal.x, 1408);
  assert.equal(reveal.y, 34);
  assertCoverage(reveal, 1440, 900);
});

test('el círculo cubre los extremos de una pantalla móvil', () => {
  const reveal = getThemeReveal({ left: 20, top: 710, width: 48, height: 48 }, 390, 844);
  assert.equal(reveal.x, 44);
  assert.equal(reveal.y, 734);
  assertCoverage(reveal, 390, 844);
});

test('sin control visible se utiliza el centro y se limita el origen al viewport', () => {
  const centered = getThemeReveal(null, 800, 600);
  assert.deepEqual(centered, { x: 400, y: 300, radius: 501 });
  const clipped = getThemeReveal({ left: -100, top: 700, width: 10, height: 10 }, 800, 600);
  assert.equal(clipped.x, 0);
  assert.equal(clipped.y, 600);
  assertCoverage(clipped, 800, 600);
});
