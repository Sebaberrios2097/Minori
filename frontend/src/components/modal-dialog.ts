import { useEffect, useRef, type RefObject, type SyntheticEvent, type PointerEvent, type MouseEvent } from 'react';
import { waitForModalExit } from './modal-exit';

export type CloseDialog = (afterClose?: () => void) => void;

/** Keep the native modal in the top layer until its exit animation has finished. */
export function useModalDialog(onClose: () => void, initialFocus?: RefObject<HTMLElement | null>) {
  const ref = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);
  const outside = useRef(false);
  const cancelPending = useRef<(() => void) | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    closing.current = false;
    delete dialog.dataset.closing;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();
    initialFocus?.current?.focus({ preventScroll: true });
    return () => {
      cancelPending.current?.();
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [initialFocus]);

  const close: CloseDialog = (afterClose = onClose) => {
    const dialog = ref.current;
    if (closing.current || !dialog?.open) return;
    closing.current = true;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      afterClose();
      return;
    }
    dialog.dataset.closing = 'true';
    cancelPending.current = waitForModalExit(dialog, () => {
      cancelPending.current = null;
      afterClose();
    });
  };
  const guard = (event: SyntheticEvent) => {
    if (closing.current) { event.preventDefault(); event.stopPropagation(); }
  };
  const onPointerDown = (event: PointerEvent<HTMLDialogElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    outside.current = event.target === event.currentTarget && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom);
  };
  const onClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (outside.current && event.target === event.currentTarget) close();
    outside.current = false;
  };
  return {
    close,
    dialogProps: {
      ref,
      onCancel: (event: SyntheticEvent<HTMLDialogElement>) => { event.preventDefault(); close(); },
      onPointerDown, onClick,
      onClickCapture: guard, onSubmitCapture: guard, onKeyDownCapture: guard,
    },
  };
}
