import test from 'node:test';
import assert from 'node:assert/strict';
import { observeLandingReveals } from '../src/features/landing-motion.ts';

test('la landing permanece visible sin IntersectionObserver', () => {
  const root = { querySelectorAll() { throw new Error('No debe preparar animaciones'); } };
  assert.doesNotThrow(() => observeLandingReveals(root)());
});

test('entradas de la landing: revelar una vez, foco, movimiento reducido y limpieza', () => {
  const originals = { IntersectionObserver: globalThis.IntersectionObserver, matchMedia: globalThis.matchMedia, Element: globalThis.Element };
  const listeners = new Map();
  let observer;
  let mediaListener;
  class MockElement {
    dataset = {};
    closest() { return this; }
  }
  const elements = [new MockElement(), new MockElement(), new MockElement()];
  const root = {
    querySelectorAll: () => elements,
    addEventListener: (event, listener) => listeners.set(event, listener),
    removeEventListener: (event) => listeners.delete(event),
  };
  const media = {
    matches: false,
    addEventListener: (_event, listener) => { mediaListener = listener; },
    removeEventListener: () => { mediaListener = undefined; },
  };
  globalThis.Element = MockElement;
  globalThis.matchMedia = () => media;
  globalThis.IntersectionObserver = class {
    observed = new Set();
    constructor(callback) { this.callback = callback; observer = this; }
    observe(element) { this.observed.add(element); }
    unobserve(element) { this.observed.delete(element); }
    disconnect() { this.observed.clear(); }
  };
  try {
    const cleanup = observeLandingReveals(root);
    assert.equal(elements[0].dataset.landingRevealState, 'waiting');
    observer.callback([{ target: elements[0], isIntersecting: false }]);
    assert.equal(elements[0].dataset.landingRevealState, 'waiting');
    observer.callback([{ target: elements[0], isIntersecting: true }]);
    assert.equal(elements[0].dataset.landingRevealState, 'shown');
    assert.equal(observer.observed.has(elements[0]), false);
    listeners.get('focusin')({ target: elements[1] });
    assert.equal(elements[1].dataset.landingRevealState, 'immediate');
    media.matches = true;
    mediaListener();
    assert.ok(elements.every(element => element.dataset.landingRevealState === 'immediate'));
    assert.equal(observer.observed.size, 0);
    cleanup();
    assert.ok(elements.every(element => !('landingRevealState' in element.dataset)));
    assert.equal(listeners.size, 0);
    assert.equal(mediaListener, undefined);
    // When reduced motion is already enabled, no target is hidden.
    observeLandingReveals(root)();
    assert.ok(elements.every(element => !('landingRevealState' in element.dataset)));
  } finally {
    for (const [key, value] of Object.entries(originals)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
});
