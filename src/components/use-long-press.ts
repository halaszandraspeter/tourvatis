"use client";

import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";

/**
 * Press and hold (about half a second) on a card: a short buzz when it's held long enough, then
 * `onLong` on release. Moving the finger (scrolling, dragging) cancels it; the click that follows
 * a long press is swallowed. Enter / Space does the same from the keyboard.
 * Spread the returned props on the element (it also needs `select-none`).
 */
export function useLongPress(onLong: () => void, ms = 450) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const held = useRef(false);
  const swallow = useRef(false);
  const cancel = () => {
    clearTimeout(timer.current);
    start.current = null;
  };
  return {
    "data-long-press": true,
    onPointerDown: (e: PointerEvent) => {
      if (e.button !== 0) return;
      // Not when the press starts on a control inside (a button, the drag handle…).
      const inner = (e.target as HTMLElement).closest("button, a, input, select, textarea, [aria-roledescription], [data-no-long-press]");
      if (inner && inner !== e.currentTarget) return;
      held.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        held.current = true;
        navigator.vibrate?.(15);
      }, ms);
    },
    onPointerMove: (e: PointerEvent) => {
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8) cancel();
    },
    onPointerUp: () => {
      const was = held.current;
      cancel();
      held.current = false;
      if (was) {
        swallow.current = true;
        onLong();
      }
    },
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onClickCapture: (e: MouseEvent) => {
      if (!swallow.current) return;
      swallow.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
    onContextMenu: (e: MouseEvent) => e.preventDefault(),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      onLong();
    },
  };
}
