import { useEffect, useRef, type RefObject } from "react";

const THRESHOLD = 5;
const FRICTION_MS = 325;
const EDGE_STIFFNESS = 16;
// Px/s: below it a glide ends, and a press on it counts as a click.
const SLOW = 40;

const softened = (over: number) => Math.sign(over) * 32 * (1 - 1 / (Math.abs(over) / 80 + 1));

// Mouse dragging for a sideways scroller, with momentum and soft ends. Touch keeps its native scrolling.
// Returns a stop function for anything else that is about to scroll it.
export function useDragScroll(ref: RefObject<HTMLElement | null>): () => void {
  const stopRef = useRef(() => {});

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let position = 0;
    let velocity = 0;
    let frame = 0;
    let press: { id: number; x: number; from: number } | null = null;
    let dragging = false;
    let swallowClick = false;
    let trail: { x: number; at: number }[] = [];

    const limit = () => el.scrollWidth - el.clientWidth;
    const overBy = () => position - Math.min(limit(), Math.max(0, position));
    const place = () => {
      const over = overBy();
      el.scrollLeft = position - over;
      el.style.transform = over ? `translateX(${-softened(over)}px)` : "";
    };
    const take = () => {
      el.style.scrollBehavior = "auto";
      el.toggleAttribute("data-dragging", true);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      velocity = 0;
      dragging = false;
      el.style.scrollBehavior = "";
      el.style.transform = "";
      el.toggleAttribute("data-dragging", false);
    };
    const glide = () => {
      el.toggleAttribute("data-dragging", false);
      let last = performance.now();
      const tick = (now: number) => {
        const dt = Math.min(0.032, Math.max(0, now - last) / 1000);
        last = now;
        const over = overBy();
        if (over) velocity += (-EDGE_STIFFNESS * EDGE_STIFFNESS * over - 2 * EDGE_STIFFNESS * velocity) * dt;
        else velocity *= Math.exp((-dt * 1000) / FRICTION_MS);
        position += velocity * dt;
        if (Math.abs(velocity) < SLOW && Math.abs(overBy()) < 0.5) return stop();
        place();
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };

    const onDown = (event: PointerEvent) => {
      swallowClick = false;
      if (event.pointerType !== "mouse" || event.button !== 0 || limit() <= 0) return stop();
      swallowClick = Math.abs(velocity) > SLOW;
      const from = position;
      const caught = frame !== 0;
      stop();
      press = { id: event.pointerId, x: event.clientX, from: caught ? from : el.scrollLeft };
      trail = [{ x: event.clientX, at: event.timeStamp }];
    };
    const onMove = (event: PointerEvent) => {
      if (!press || event.pointerId !== press.id) return;
      if (!dragging) {
        if (Math.abs(event.clientX - press.x) < THRESHOLD) return;
        dragging = true;
        swallowClick = true;
        press.x = event.clientX;
        el.setPointerCapture(event.pointerId);
        take();
      }
      position = press.from - (event.clientX - press.x);
      trail = [...trail.filter((t) => event.timeStamp - t.at < 80), { x: event.clientX, at: event.timeStamp }];
      place();
    };
    const onUp = (event: PointerEvent) => {
      if (!press || event.pointerId !== press.id) return;
      press = null;
      if (!dragging) return;
      dragging = false;
      const recent = trail.filter((t) => event.timeStamp - t.at < 80);
      const span = recent.length > 1 ? event.timeStamp - recent[0].at : 0;
      velocity = span > 0 ? (-(event.clientX - recent[0].x) / span) * 1000 : 0;
      glide();
    };
    const onClick = (event: MouseEvent) => {
      if (!swallowClick) return;
      swallowClick = false;
      event.preventDefault();
      event.stopPropagation();
    };

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("click", onClick, true);
    el.addEventListener("wheel", stop, { passive: true });
    el.addEventListener("keydown", stop);
    // A press that leaves before it becomes a drag must not start one on the way back.
    const forget = () => {
      if (!dragging) press = null;
    };
    window.addEventListener("pointerup", forget);
    stopRef.current = stop;
    return () => {
      stop();
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("click", onClick, true);
      el.removeEventListener("wheel", stop);
      el.removeEventListener("keydown", stop);
      window.removeEventListener("pointerup", forget);
    };
  }, [ref]);

  return () => stopRef.current();
}

export const GRAB = "cursor-grab select-none data-dragging:cursor-grabbing [&_button]:cursor-[inherit]";
