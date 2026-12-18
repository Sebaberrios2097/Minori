/** Wait for the real exit animation; a fallback handles disabled/interrupted CSS animations. */
export function waitForModalExit(dialog: EventTarget, onFinish: () => void, fallbackMs = 320): () => void {
  let pending = true;
  const cancel = () => {
    pending = false;
    clearTimeout(timer);
    dialog.removeEventListener('animationend', onEnd);
  };
  const finish = () => {
    if (!pending) return;
    cancel();
    onFinish();
  };
  const onEnd = (event: Event) => {
    const name = (event as AnimationEvent).animationName;
    if (event.target === dialog && (name === 'side-drawer-exit' || name === 'modal-exit')) finish();
  };
  const timer = setTimeout(finish, fallbackMs);
  dialog.addEventListener('animationend', onEnd);
  return cancel;
}
