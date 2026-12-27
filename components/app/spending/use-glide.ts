import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "motion/react";

export const mix = (from: number, to: number, t: number) => from + (to - from) * t;

export const GLIDE = { duration: 0.35, ease: [0.32, 0.72, 0, 1] as const };

// Follows `target` smoothly, from wherever it is now.
export function useGlide(target: number[], duration: number = GLIDE.duration): number[] {
  const still = useReducedMotion();
  const [shown, setShown] = useState(target);
  const latest = useRef(target);
  const goal = target.join();

  useEffect(() => {
    const to = goal === "" ? [] : goal.split(",").map(Number);
    const from = latest.current;
    if (still || from.length !== to.length) {
      latest.current = to;
      return;
    }
    const run = animate(0, 1, {
      ...GLIDE,
      duration,
      onUpdate: (t) => {
        latest.current = from.map((value, i) => mix(value, to[i], t));
        setShown(latest.current);
      },
    });
    return () => run.stop();
  }, [goal, still, duration]);

  return still || shown.length !== target.length ? target : shown;
}
