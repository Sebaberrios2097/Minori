/**
 * Enhance the public landing with one-time entrance animations.
 * Without IntersectionObserver, content remains visible in its natural position.
 */
export function observeLandingReveals(root: HTMLElement): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  const targets = [...root.querySelectorAll<HTMLElement>('[data-landing-reveal]')];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  if (reducedMotion.matches) return () => {};

  const show = (target: HTMLElement, animate: boolean) => {
    target.dataset.landingRevealState = animate ? 'shown' : 'immediate';
    observer.unobserve(target);
  };
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const target = entry.target as HTMLElement;
      if (entry.isIntersecting && target.dataset.landingRevealState === 'waiting') show(target, true);
    }
  }, { threshold: 0, rootMargin: '0px 0px -12px 0px' });

  for (const target of targets) {
    target.dataset.landingRevealState = 'waiting';
    observer.observe(target);
  }

  // Keyboard navigation and a change to reduced motion must not leave content hidden.
  const onFocus = (event: FocusEvent) => {
    if (!(event.target instanceof Element)) return;
    const target = event.target.closest<HTMLElement>('[data-landing-reveal]');
    if (target && target.dataset.landingRevealState !== 'immediate') show(target, false);
  };
  const onMotionChange = () => {
    if (reducedMotion.matches) {
      for (const target of targets) show(target, false);
    }
  };
  root.addEventListener('focusin', onFocus);
  reducedMotion.addEventListener('change', onMotionChange);

  return () => {
    observer.disconnect();
    root.removeEventListener('focusin', onFocus);
    reducedMotion.removeEventListener('change', onMotionChange);
    for (const target of targets) delete target.dataset.landingRevealState;
  };
}
