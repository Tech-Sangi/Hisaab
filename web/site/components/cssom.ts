/*
 * Inline styles that survive the strict Content-Security-Policy (style-src 'self', no 'unsafe-inline').
 *
 * The public pages are prerendered, so a React `style={...}` prop becomes a style="" attribute in the HTML, and the
 * browser refuses every one of them under that policy. React doesn't re-apply them on hydration, so they never take
 * effect: the scroll scene's still frames, the bar lengths and the animation delays were all lost in production.
 * Styles set through the CSSOM (element.style) are not covered by style-src, so `css(...)` returns a ref callback that
 * applies them that way once the element exists. Like React, it only writes what changed since it last wrote, so
 * anything another script sets afterwards (GSAP's tweens in the scroll scene) is left alone.
 */
import type { CSSProperties, Ref, RefCallback } from 'react';

type Style = CSSProperties | Record<`--${string}`, string | number>;

// React's own list of properties that take plain numbers, trimmed to the ones these pages could use.
const UNITLESS = new Set([
  'opacity',
  'zIndex',
  'flex',
  'flexGrow',
  'flexShrink',
  'fontWeight',
  'lineHeight',
  'order',
  'scale',
  'strokeDashoffset',
  'strokeOpacity',
  'fillOpacity',
]);
const written = new WeakMap<Element, Record<string, string>>();

const cssName = (key: string) => (key.startsWith('--') ? key : key.replace(/[A-Z]/g, c => '-' + c.toLowerCase()));
const cssValue = (key: string, value: unknown) =>
  typeof value === 'number' && !key.startsWith('--') && !UNITLESS.has(key) && !key.startsWith('grid')
    ? `${value}px`
    : String(value);

export function applyStyle(el: HTMLElement | SVGElement, style: Style) {
  const before = written.get(el) ?? {};
  const after: Record<string, string> = {};
  for (const [key, value] of Object.entries(style)) {
    if (value === undefined || value === null || value === false) continue;
    const name = cssName(key);
    after[name] = cssValue(key, value);
    if (before[name] !== after[name]) el.style.setProperty(name, after[name]);
  }
  for (const name of Object.keys(before)) if (!(name in after)) el.style.removeProperty(name);
  written.set(el, after);
}

/** `<div ref={css({ opacity: 0 })}>`, or `ref={css(style, otherRef)}` to keep a ref the element already has. */
export function css<T extends HTMLElement | SVGElement>(style: Style, ...refs: (Ref<T> | undefined)[]): RefCallback<T> {
  return el => {
    if (el) applyStyle(el, style);
    for (const ref of refs) {
      if (typeof ref === 'function') ref(el);
      else if (ref) (ref as { current: T | null }).current = el;
    }
  };
}
