import test from 'node:test';
import assert from 'node:assert/strict';
import { getMobileNavIndex, MOBILE_NAV_PATHS } from '../src/app/mobile-navigation.ts';
import { getPaintBlobPath, getPaintFrame, restingPaint } from '../src/app/mobile-navigation-motion.ts';

test('movimientos es el acceso central de los cinco destinos móviles', () => {
  assert.deepEqual(MOBILE_NAV_PATHS, ['/resumen', '/cuentas', '/movimientos', '/proyeccion', '/compromisos']);
  for (const [index, path] of MOBILE_NAV_PATHS.entries()) assert.equal(getMobileNavIndex(path), index);
});

test('el detalle de cualquier producto conserva el resaltado de cuentas', () => {
  assert.equal(getMobileNavIndex('/cuentas/credit'), 1);
  assert.equal(getMobileNavIndex('/cuentas/cash/'), 1);
  assert.equal(getMobileNavIndex('/cuentas-otra'), -1);
});

test('categorías y otros módulos del menú no resaltan un acceso incorrecto', () => {
  for (const path of ['/', '/categorias', '/tarjetas', '/beneficios', '/configuracion', '/login']) assert.equal(getMobileNavIndex(path), -1);
  assert.equal(getMobileNavIndex('/proyecciones'), 3);
  assert.equal(getMobileNavIndex('/proximamente'), 3);
});

test('el resaltado reposa como círculo y se estira con la cabeza por delante', () => {
  const from = restingPaint({ x: 32, y: 70, radius: 24 });
  const target = { x: 280, y: 70, radius: 24 };
  const mid = getPaintFrame(from, target, .35);
  assert.ok(mid.head.x > mid.tail.x);
  assert.ok(mid.tail.radius < mid.head.radius);
  assert.ok(Math.hypot(mid.head.x - mid.tail.x, mid.head.y - mid.tail.y) <= 85.00001);
  assert.match(getPaintBlobPath(mid), /^M .*C .*Z$/);
  assert.match(getPaintBlobPath(from), / A /);
  assert.deepEqual(getPaintFrame(from, target, 1), restingPaint(target));
});

test('la deformación sigue saltos hacia el centro elevado y admite inversión de dirección', () => {
  const from = restingPaint({ x: 280, y: 70, radius: 24 });
  const center = { x: 160, y: 46, radius: 38 };
  const mid = getPaintFrame(from, center, .45);
  assert.ok(mid.head.x < mid.tail.x);
  assert.ok(mid.head.y < mid.tail.y);
  const back = getPaintFrame(mid, { x: 32, y: 70, radius: 24 }, .15);
  const path = getPaintBlobPath(back);
  assert.ok(!/NaN|Infinity/.test(path));
  assert.ok(back.head.radius > 0 && back.tail.radius > 0);
  assert.equal(getPaintFrame(mid, center, 0), mid);
});
