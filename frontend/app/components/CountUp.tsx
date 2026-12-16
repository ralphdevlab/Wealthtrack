import { useEffect, useRef, useState } from "react";

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Animates a displayed number toward `target` whenever it changes, so the
 * total visibly moves when a holding is added or removed. Jumps straight to
 * the value for users who prefer reduced motion.
 */
export function useCountUp(target: number, durationMs = 600): number {
  const [value, setValue] = useState(target);
  const valueRef = useRef(target);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    const from = valueRef.current;
    const delta = target - from;
    if (delta === 0) return;

    const reduce = prefersReducedMotion();
    const start = performance.now();

    const tick = (now: number) => {
      const t = reduce ? 1 : Math.min((now - start) / durationMs, 1);
      const next = from + delta * easeOutCubic(t);
      valueRef.current = next;
      setValue(next);
      if (t < 1) frameRef.current = requestAnimationFrame(tick);
    };

    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, [target, durationMs]);

  return value;
}
