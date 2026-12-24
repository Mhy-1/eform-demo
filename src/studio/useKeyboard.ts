import { useEffect } from 'react';

/**
 * iOS lays its keyboard over the page without telling the layout, so anything fixed to the foot of the screen would be
 * under it. `--keys` is how much is covered; the copies ride on top of it, where the letters can be seen arriving.
 */
export function useKeyboard() {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const root = document.documentElement;
    const measure = () => {
      const covered = view.scale > 1.01 ? 0 : Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop));
      root.style.setProperty('--keys', `${covered}px`);
      root.toggleAttribute('data-typing', covered > 120);
    };
    measure();
    view.addEventListener('resize', measure);
    view.addEventListener('scroll', measure);
    return () => {
      view.removeEventListener('resize', measure);
      view.removeEventListener('scroll', measure);
    };
  }, []);
}
