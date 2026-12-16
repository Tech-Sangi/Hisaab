import { useEffect } from 'react';

/**
 * Marks <html> with `keyboard-open` while a phone's on-screen keyboard covers the page, so the bottom bar
 * and the sale save bar can step aside and leave room for the field being typed in. The keyboard shrinks
 * the visual viewport; when it falls below three quarters of the window, the keyboard is taken to be open.
 */
export function useKeyboardOpen() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    const update = () => root.classList.toggle('keyboard-open', viewport.height < window.innerHeight * 0.75);
    viewport.addEventListener('resize', update);
    update();
    return () => {
      viewport.removeEventListener('resize', update);
      root.classList.remove('keyboard-open');
    };
  }, []);
}
