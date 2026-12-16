"use client";

import { useCallback, useEffect, useRef } from "react";

/*
 * Popups and the history: each open popup owns one history entry, so the phone's back button
 * (or back swipe) closes the top popup instead of leaving the page. We keep our own stack of
 * open popups rather than marking history.state, because Next.js rewrites the current entry's
 * state after server actions.
 */
type Entry = { closeSilently: () => void };
const stack: Entry[] = [];
/** Callbacks waiting for the popstate caused by our own history.back()/go(). */
const pending: (() => void)[] = [];
let listening = false;

function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("popstate", () => {
    const fn = pending.shift();
    if (fn) return fn();
    stack.pop()?.closeSilently();
  });
}

/** How many popups are open. */
export const openPopups = () => stack.length;

/** Close every open popup, then run `then` once the history is back on the page itself. */
export function closeAllPopups(then: () => void) {
  const n = stack.length;
  if (!n) return then();
  for (const e of stack.splice(0)) e.closeSilently();
  pending.push(then);
  window.history.go(-n);
}

/**
 * Shared behaviour for popups (native <dialog>): history entry per popup (back closes it),
 * swipe down to close on touch screens, and `close(then)` that runs `then` once the history
 * entry is gone (e.g. before navigating away).
 */
export function useDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  const entry = useRef<Entry | null>(null);
  const silent = useRef(false);
  const afterClose = useRef<(() => void) | null>(null);

  useEffect(() => {
    listen();
    const d = ref.current;
    if (!d) return;
    const onClose = () => {
      const then = afterClose.current;
      afterClose.current = null;
      if (silent.current) {
        // Closed by back / closeAllPopups: the history entry is already gone.
        silent.current = false;
        then?.();
        return;
      }
      // Closed by X / Esc / save: take our entry off the history first.
      const e = entry.current;
      entry.current = null;
      const i = e ? stack.indexOf(e) : -1;
      if (i >= 0) {
        stack.splice(i, 1);
        pending.push(() => then?.());
        window.history.back();
      } else then?.();
    };
    d.addEventListener("close", onClose);
    return () => d.removeEventListener("close", onClose);
  }, []);

  const open = useCallback(() => {
    const d = ref.current;
    if (!d || d.open) return;
    d.showModal();
    const e: Entry = {
      closeSilently: () => {
        entry.current = null;
        if (d.open) {
          silent.current = true;
          d.close();
        }
      },
    };
    entry.current = e;
    stack.push(e);
    window.history.pushState({ tvPopup: stack.length }, "");
  }, []);

  const close = useCallback((then?: () => void) => {
    afterClose.current = then ?? null;
    ref.current?.close();
  }, []);

  // Swipe down to close, while the content is scrolled to the top.
  const startY = useRef<number | null>(null);
  const onTouchStart = useCallback((e: React.TouchEvent<HTMLDialogElement>) => {
    const scroller = (e.target as HTMLElement).closest("[data-scroll]");
    startY.current = !scroller || scroller.scrollTop <= 0 ? e.touches[0].clientY : null;
  }, []);
  const onTouchMove = useCallback((e: React.TouchEvent<HTMLDialogElement>) => {
    if (startY.current == null || !ref.current) return;
    const dy = e.touches[0].clientY - startY.current;
    ref.current.style.transform = dy > 0 ? `translateY(${dy}px)` : "";
  }, []);
  const onTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDialogElement>) => {
      const d = ref.current;
      if (startY.current == null || !d) return;
      const dy = e.changedTouches[0].clientY - startY.current;
      startY.current = null;
      d.style.transform = "";
      if (dy > 90) close();
    },
    [close],
  );

  /** Callback ref for the <dialog>. */
  const attach = useCallback((el: HTMLDialogElement | null) => {
    ref.current = el;
  }, []);
  /** The <dialog> element (in effects and event handlers only). */
  const element = useCallback(() => ref.current, []);

  return { attach, element, open, close, onTouchStart, onTouchMove, onTouchEnd };
}

/** Popup frame classes: a bottom sheet on phones, a centred card on bigger screens. */
export const DIALOG_CLASS =
  "m-auto w-[min(32rem,calc(100vw-1.5rem))] rounded-2xl border bg-card p-0 text-card-foreground shadow-xl backdrop:bg-black/60 transition-transform max-sm:mb-0 max-sm:w-full max-sm:max-w-full max-sm:rounded-b-none";
