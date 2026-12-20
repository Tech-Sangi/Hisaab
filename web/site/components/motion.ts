/*
 * Motion tokens for the public pages. The CSS custom properties of the same names live in web/landing.css;
 * keep the two in step. Durations follow the plan in docs/landing-v2-plan.md.
 */
import { useEffect, useRef, useState } from 'react';

export const MOTION = {
  press: 180,
  micro: 260,
  enter: 520,
  product: 760,
  easeOut: 'cubic-bezier(.2,.7,.2,1)',
  easeInOut: 'cubic-bezier(.65,0,.35,1)',
} as const;

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * True once the element has been at least `threshold` visible (and stays true: every landing animation plays
 * once). `visible` tracks the current state, for pausing work that should stop off-screen.
 */
export function useInView<T extends Element>(threshold = 0.35) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!('IntersectionObserver' in window)) {
      setSeen(true);
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        setVisible(entry.isIntersecting);
        if (entry.isIntersecting) setSeen(true);
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return { ref, seen, visible };
}

/** Counts from the previous value to `value` over `ms` (ease-out cubic); instant under reduced motion. */
export function useCountUp(value: number, ms: number = MOTION.product) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value || prefersReducedMotion()) {
      from.current = value;
      setShown(value);
      return;
    }
    const t0 = performance.now();
    let frame = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const v = start + (value - start) * (1 - (1 - k) ** 3);
      setShown(k === 1 ? value : Math.round(v));
      if (k < 1) frame = requestAnimationFrame(step);
      else from.current = value;
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      from.current = value;
    };
  }, [value, ms]);
  return shown;
}
