import { isAppleTouch } from './focusZoom.js';

const EDITABLE_SELECTOR = [
  'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="range"])',
  'textarea',
  'select',
  '[contenteditable="true"]',
].join(',');

function isEditable(element) {
  return element instanceof Element && element.matches(EDITABLE_SELECTOR) && !element.hasAttribute('disabled');
}

/** How much height the keyboard takes. Only the height counts: how far the page is scrolled must never change the answer. */
export const keyboardHeight = (fullHeight, visibleHeight) => { const gap = Math.max(0, fullHeight - visibleHeight); return gap > 100 ? gap : 0; };

/** Whether a field is hidden above or below the part of the page that can be seen. */
export const isHidden = (rect, { offsetTop = 0, height }) => rect.top < offsetTop + 16 || rect.bottom > offsetTop + height - 20;

/**
 * Keeps the field being typed in visible above the phone's keyboard.
 *
 * The phone already scrolls to a field by itself. So this waits until the keyboard has stopped moving, and helps
 * once per tap, only if the field is still hidden. It must never answer to scrolling: a scroll that starts another
 * scroll makes the page creep up and down on its own.
 */
export function installMobileKeyboardHandling() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};

  const coarsePointer = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  if (!coarsePointer && !(navigator.maxTouchPoints > 0)) return () => {};

  const root = document.documentElement;
  const viewport = window.visualViewport;
  const visibleHeight = () => viewport?.height || window.innerHeight;
  const settle = isAppleTouch() ? 450 : 250;
  let fullHeight = visibleHeight();
  let helpTimer;
  let blurTimer;
  let waiting = null;

  const update = () => {
    const height = visibleHeight(), typing = isEditable(document.activeElement);
    if (!typing) fullHeight = Math.max(fullHeight, height);
    const keyboard = typing ? keyboardHeight(fullHeight, height) : 0;
    root.style.setProperty('--app-visible-viewport-height', `${Math.round(height)}px`);
    root.style.setProperty('--app-keyboard-inset', `${Math.round(keyboard)}px`);
    root.classList.toggle('mobile-keyboard-open', keyboard > 0);
  };

  const helpSoon = () => {
    window.clearTimeout(helpTimer);
    if (!waiting) return;
    helpTimer = window.setTimeout(() => {
      const field = waiting;
      waiting = null;
      update();
      if (field !== document.activeElement) return;
      if (isHidden(field.getBoundingClientRect(), { offsetTop: viewport?.offsetTop || 0, height: visibleHeight() })) {
        field.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'auto' });
      }
    }, settle);
  };

  const onFocusIn = (event) => {
    if (!isEditable(event.target)) return;
    window.clearTimeout(blurTimer);
    // The keyboard isn't up yet, so this is the full height, even if the app started before the phone knew its own size.
    fullHeight = Math.max(fullHeight, visibleHeight());
    waiting = event.target;
    helpSoon();
  };

  const onFocusOut = () => {
    window.clearTimeout(blurTimer);
    blurTimer = window.setTimeout(update, 180);
  };

  const onResize = () => { update(); helpSoon(); };

  // Someone scrolling by hand has taken over.
  const onTouchMove = () => { waiting = null; window.clearTimeout(helpTimer); };

  const onOrientationChange = () => {
    window.setTimeout(() => { if (!isEditable(document.activeElement)) fullHeight = visibleHeight(); update(); }, 250);
  };

  document.addEventListener('focusin', onFocusIn);
  document.addEventListener('focusout', onFocusOut);
  document.addEventListener('touchmove', onTouchMove, { passive: true });
  viewport?.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onOrientationChange);
  window.addEventListener('resize', onResize);
  update();

  return () => {
    window.clearTimeout(helpTimer);
    window.clearTimeout(blurTimer);
    document.removeEventListener('focusin', onFocusIn);
    document.removeEventListener('focusout', onFocusOut);
    document.removeEventListener('touchmove', onTouchMove);
    viewport?.removeEventListener('resize', onResize);
    window.removeEventListener('orientationchange', onOrientationChange);
    window.removeEventListener('resize', onResize);
    root.classList.remove('mobile-keyboard-open');
    root.style.removeProperty('--app-keyboard-inset');
    root.style.removeProperty('--app-visible-viewport-height');
  };
}
