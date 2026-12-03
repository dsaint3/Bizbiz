import type { FocusEvent } from 'react';

/**
 * Smoothly scrolls a target element into the center of the viewport / scroll container
 * so newly added items or focused inputs stay unobstructed by keyboards and fixed action bars.
 */
export function scrollElementIntoCenter(
  el: HTMLElement | null | undefined,
  delayMs = 80
): void {
  if (!el || typeof window === 'undefined') return;
  const run = () => {
    try {
      el.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
        inline: 'nearest',
      });
    } catch {
      // Fallback for older browsers without smooth options object support
      try {
        el.scrollIntoView(false);
      } catch {
        // Ignore in non-DOM test environments
      }
    }
  };

  window.setTimeout(() => {
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(run);
    } else {
      run();
    }
  }, delayMs);
}

/**
 * React `onFocusCapture` handler for forms and modal bodies that automatically centers
 * focused text, numeric, date, and select inputs for comfortable mobile & desktop editing.
 */
export function handleFocusCenterScroll(e: FocusEvent<HTMLElement>): void {
  const target = e.target as HTMLElement | null;
  if (!target) return;

  const tag = target.tagName;
  if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') return;

  if (tag === 'INPUT') {
    const type = (target as HTMLInputElement).type;
    if (type === 'checkbox' || type === 'radio' || type === 'button' || type === 'submit' || type === 'hidden') {
      return;
    }
  }

  scrollElementIntoCenter(target, 120);
}
