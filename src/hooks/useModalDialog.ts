import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** Pilha de diálogos abertos: só o do topo responde a Escape/Tab. */
const dialogStack: symbol[] = [];

export function nextFocusIndex(
  currentIndex: number,
  total: number,
  backwards: boolean,
): number {
  if (total <= 0) return -1;
  if (currentIndex < 0) return backwards ? total - 1 : 0;
  return (currentIndex + (backwards ? -1 : 1) + total) % total;
}

function focusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      !element.hasAttribute('disabled') &&
      element.getAttribute('aria-hidden') !== 'true' &&
      element.offsetParent !== null,
  );
}

/**
 * Comportamento consistente de diálogo modal:
 * - move o foco para dentro ao abrir (preferindo `[data-autofocus]`);
 * - Escape fecha somente o diálogo do topo;
 * - Tab/Shift+Tab circulam dentro do diálogo;
 * - ao fechar, devolve o foco para quem abriu, quando ainda existir.
 */
export function useModalDialog<T extends HTMLElement>(
  onClose: () => void,
  enabled = true,
) {
  const containerRef = useRef<T | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!enabled) return;
    const id = Symbol('flowboard-dialog');
    dialogStack.push(id);
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const container = containerRef.current;

    if (container) {
      const preferred = container.querySelector<HTMLElement>('[data-autofocus]');
      const first = preferred ?? focusableElements(container)[0] ?? container;
      first.focus({ preventScroll: true });
    }

    function onKeyDown(event: KeyboardEvent) {
      if (dialogStack[dialogStack.length - 1] !== id) return;
      const currentContainer = containerRef.current;
      if (!currentContainer) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
        return;
      }

      if (event.key !== 'Tab') return;
      const focusable = focusableElements(currentContainer);
      if (focusable.length === 0) {
        event.preventDefault();
        currentContainer.focus({ preventScroll: true });
        return;
      }
      const currentIndex = focusable.indexOf(document.activeElement as HTMLElement);
      const nextIndex = nextFocusIndex(currentIndex, focusable.length, event.shiftKey);
      event.preventDefault();
      focusable[nextIndex]?.focus({ preventScroll: true });
    }

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      const index = dialogStack.indexOf(id);
      if (index >= 0) dialogStack.splice(index, 1);
      if (previouslyFocused?.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [enabled]);

  return containerRef;
}
